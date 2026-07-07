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

describe('YoucomSearchProvider', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.stubEnv('YDC_API_KEY', 'test-ydc-key');
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	});

	it('maps You.com search results into the SearchResult shape', async () => {
		const fetch = vi.fn(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				json_response({
					results: [
						{
							title: 'Example Domain',
							url: 'https://example.com',
							snippet: 'IANA manages the example domain.',
						},
						{
							title: 'Second Result',
							url: 'https://second.example.com',
							snippet: 'Second snippet.',
						},
					],
					images: [],
				}),
		);
		vi.stubGlobal('fetch', fetch);

		const { YoucomSearchProvider } = await import('./index.js');

		await expect(
			new YoucomSearchProvider().search({
				query: 'example domain',
				limit: 2,
			}),
		).resolves.toEqual([
			{
				title: 'Example Domain',
				url: 'https://example.com',
				snippet: 'IANA manages the example domain.',
				score: 0,
				source_provider: 'youcom',
			},
			{
				title: 'Second Result',
				url: 'https://second.example.com',
				snippet: 'Second snippet.',
				score: 0,
				source_provider: 'youcom',
			},
		]);
	});

	it('posts to the You.com agents search endpoint with X-API-Key', async () => {
		const fetch = vi.fn(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				json_response({ results: [] }),
		);
		vi.stubGlobal('fetch', fetch);

		const { YoucomSearchProvider } = await import('./index.js');

		await new YoucomSearchProvider().search({
			query: 'rust async runtime',
			limit: 5,
		});

		expect(fetch).toHaveBeenCalledTimes(1);
		const [url, init] = fetch.mock.calls[0]!;
		expect(String(url)).toBe('https://api.you.com/v1/agents/search');
		expect(init?.method).toBe('POST');
		expect(init?.headers).toMatchObject({
			'X-API-Key': 'test-ydc-key',
			'Content-Type': 'application/json',
		});
		expect(init?.signal).toBeInstanceOf(AbortSignal);
		expect(JSON.parse(init?.body as string)).toMatchObject({
			query: 'rust async runtime',
			max_results: 5,
		});
	});

	it('forwards include/exclude domains to the You.com request body', async () => {
		const fetch = vi.fn(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				json_response({ results: [] }),
		);
		vi.stubGlobal('fetch', fetch);

		const { YoucomSearchProvider } = await import('./index.js');

		await new YoucomSearchProvider().search({
			query: 'open source search',
			limit: 3,
			include_domains: ['docs.you.com'],
			exclude_domains: ['spam.example.com'],
		});

		const init = fetch.mock.calls[0]?.[1];
		expect(JSON.parse(init?.body as string)).toMatchObject({
			include_domains: ['docs.you.com'],
			exclude_domains: ['spam.example.com'],
		});
	});
});
