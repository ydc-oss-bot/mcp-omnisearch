import * as v from 'valibot';
import {
	handle_provider_error,
	sanitize_query,
} from '../../../common/errors.js';
import { http_json } from '../../../common/http.js';
import { parse_provider_response } from '../../../common/provider-response.js';
import { retry_with_backoff } from '../../../common/retry.js';
import {
	BaseSearchParams,
	SearchProvider,
	SearchResult,
} from '../../../common/types.js';
import { validate_api_key } from '../../../common/validation.js';
import { config } from '../../../config/env.js';

interface YoucomSearchRequest {
	query: string;
	max_results: number;
	include_domains?: string[];
	exclude_domains?: string[];
}

const youcom_search_response_schema = v.object({
	results: v.array(
		v.object({
			title: v.string(),
			url: v.string(),
			snippet: v.optional(v.string()),
		}),
	),
	images: v.optional(v.array(v.unknown())),
});

export class YoucomSearchProvider implements SearchProvider {
	name = 'youcom';
	description =
		'Search the web using the You.com Search API. Returns LLM-ready web and news results with snippets. Supports domain filtering through include/exclude parameters. Free tier offers 100 searches/day.';

	async search(params: BaseSearchParams): Promise<SearchResult[]> {
		const api_key = validate_api_key(
			config.search.youcom.api_key,
			this.name,
		);

		const search_request = async () => {
			try {
				const request_body: YoucomSearchRequest = {
					query: sanitize_query(params.query),
					max_results: params.limit ?? 5,
				};

				if (
					params.include_domains &&
					params.include_domains.length > 0
				) {
					request_body.include_domains = params.include_domains;
				}
				if (
					params.exclude_domains &&
					params.exclude_domains.length > 0
				) {
					request_body.exclude_domains = params.exclude_domains;
				}

				const raw_data = await http_json(
					this.name,
					`${config.search.youcom.base_url}/search`,
					{
						method: 'POST',
						headers: {
							'X-API-Key': api_key,
							'Content-Type': 'application/json',
						},
						body: JSON.stringify(request_body),
						signal: AbortSignal.timeout(config.search.youcom.timeout),
					},
				);
				const data = parse_provider_response(
					this.name,
					youcom_search_response_schema,
					raw_data,
				);

				return data.results.map((result) => ({
					title: result.title,
					url: result.url,
					snippet: result.snippet ?? '',
					score: 0,
					source_provider: this.name,
				}));
			} catch (error) {
				handle_provider_error(
					error,
					this.name,
					'fetch search results',
				);
			}
		};

		return retry_with_backoff(search_request);
	}
}
