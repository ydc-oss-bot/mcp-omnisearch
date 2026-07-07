import * as v from 'valibot';
import { handle_provider_error } from '../../../common/errors.js';
import { http_json } from '../../../common/http.js';
import { parse_provider_response } from '../../../common/provider-response.js';
import { retry_with_backoff } from '../../../common/retry.js';
import {
	ErrorType,
	ProcessingProvider,
	ProcessingResult,
	ProviderError,
} from '../../../common/types.js';
import {
	validate_api_key,
	validate_processing_urls,
} from '../../../common/validation.js';
import { config } from '../../../config/env.js';

const youcom_contents_response_schema = v.array(
	v.object({
		url: v.string(),
		title: v.optional(v.string()),
		markdown: v.optional(v.string()),
		html: v.optional(v.string()),
	}),
);

export class YoucomContentsProvider implements ProcessingProvider {
	name = 'youcom_contents';
	description =
		'Extract web page content from one or more URLs using the You.com Contents API. Returns clean Markdown for each page along with combined content for downstream consumption. Best for content analysis and data collection.';

	async process_content(
		url: string | string[],
		_extract_depth?: 'basic' | 'advanced',
	): Promise<ProcessingResult> {
		const urls = validate_processing_urls(url, this.name);

		const extract_request = async () => {
			const api_key = validate_api_key(
				config.processing.youcom_contents.api_key,
				this.name,
			);

			try {
				const raw_data = await http_json(
					this.name,
					config.processing.youcom_contents.base_url,
					{
						method: 'POST',
						headers: {
							'X-API-Key': api_key,
							'Content-Type': 'application/json',
						},
						body: JSON.stringify({
							urls,
							formats: ['markdown'],
						}),
						signal: AbortSignal.timeout(
							config.processing.youcom_contents.timeout,
						),
					},
				);
				const data = parse_provider_response(
					this.name,
					youcom_contents_response_schema,
					raw_data,
				);

				if (data.length === 0) {
					throw new ProviderError(
						ErrorType.PROVIDER_ERROR,
						'No content extracted from URL',
						this.name,
					);
				}

				const raw_contents = data
					.map((result) => ({
						url: result.url,
						content: result.markdown ?? result.html ?? '',
					}))
					.filter((entry) => entry.content.length > 0);

				const combined_content = raw_contents
					.map((entry) => entry.content)
					.join('\n\n');

				const word_count = combined_content
					.split(/\s+/)
					.filter(Boolean).length;

				const failed_urls = urls.filter(
					(processed) =>
						!raw_contents.some((entry) => entry.url === processed),
				);

				return {
					content: combined_content,
					raw_contents,
					metadata: {
						word_count,
						urls_processed: urls.length,
						successful_extractions: raw_contents.length,
						failed_urls:
							failed_urls.length > 0 ? failed_urls : undefined,
					},
					source_provider: this.name,
				};
			} catch (error) {
				handle_provider_error(error, this.name, 'extract content');
			}
		};

		return retry_with_backoff(extract_request);
	}
}
