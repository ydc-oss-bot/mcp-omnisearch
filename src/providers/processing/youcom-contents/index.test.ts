import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';

const json_response = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'content-type': 'application/json' },
	});

describe('YoucomContentsProvider', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.stubEnv('YDC_API_KEY', 'test-ydc-key');
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	});

	it('combines extracted markdown content from multiple URLs', async () => {
		const fetch = vi.fn(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				json_response([
					{
						url: 'https://ok.test',
						title: 'Page One',
						markdown: 'Extracted markdown content',
					},
					{
						url: 'https://other.test',
						title: 'Page Two',
						markdown: 'Second page content',
					},
				]),
		);
		vi.stubGlobal('fetch', fetch);

		const { YoucomContentsProvider } = await import('./index.js');

		await expect(
			new YoucomContentsProvider().process_content([
				'https://ok.test',
				'https://other.test',
			]),
		).resolves.toMatchObject({
			content: 'Extracted markdown content\n\nSecond page content',
			raw_contents: [
				{
					url: 'https://ok.test',
					content: 'Extracted markdown content',
				},
				{
					url: 'https://other.test',
					content: 'Second page content',
				},
			],
			metadata: {
				urls_processed: 2,
				successful_extractions: 2,
			},
			source_provider: 'youcom_contents',
		});
	});

	it('posts to the You.com Contents API endpoint with X-API-Key and markdown format', async () => {
		const fetch = vi.fn(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				json_response([
					{
						url: 'https://example.com/page',
						title: 'Page',
						markdown: 'Page content',
					},
				]),
		);
		vi.stubGlobal('fetch', fetch);

		const { YoucomContentsProvider } = await import('./index.js');

		await new YoucomContentsProvider().process_content(
			'https://example.com/page',
		);

		expect(fetch).toHaveBeenCalledTimes(1);
		const [url, init] = fetch.mock.calls[0]!;
		expect(String(url)).toBe('https://ydc-index.io/v1/contents');
		expect(init?.method).toBe('POST');
		expect(init?.headers).toMatchObject({
			'X-API-Key': 'test-ydc-key',
			'Content-Type': 'application/json',
		});
		expect(JSON.parse(init?.body as string)).toEqual({
			urls: ['https://example.com/page'],
			formats: ['markdown'],
		});
	});

	it('reports failed extractions when API returns empty results', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const fetch = vi.fn(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				json_response([]),
		);
		vi.stubGlobal('fetch', fetch);

		const { YoucomContentsProvider } = await import('./index.js');

		await expect(
			new YoucomContentsProvider().process_content(
				'https://broken.test',
			),
		).rejects.toThrowError(/No content extracted from URL/);
	});
});
