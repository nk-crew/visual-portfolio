/**
 * Gallery Loop: what happens when the enhancement is not there.
 *
 * The contract of the family is that every control is a real link or a real
 * form resolved by the server, and the script module only replaces the page
 * load with a region swap. This spec breaks the module's half of the deal on
 * purpose - the network drops, or JavaScript is off entirely - and asserts the
 * visitor still gets where they were going. A control that does nothing is the
 * one failure mode that must never happen.
 */

import { getFixturePath } from '../utils/fixture-path';
import { getLoopParam } from '../utils/loop-query-params';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const LOOP = '.vp-block-loop';
const ITEM = '.wp-block-visual-portfolio-item-template__item';
const TITLE = '.wp-block-visual-portfolio-item-title';
const SORT = '.vp-block-loop-sort';
const SORT_SUBMIT = '.vp-block-loop-sort__submit';
const FILTER = '.vp-block-loop-filter';
const FILTER_SUBMIT = '.vp-block-loop-filter__submit';
const DROPDOWN_FILTER =
	'<!-- wp:visual-portfolio/loop-filter {"displayAsDropdown":true} /-->';
const NEXT = '.vp-block-loop-pagination-next';
const LOAD_MORE = '.vp-block-loop-pagination-trigger';

const PER_PAGE = 2;
const IMAGES_COUNT = 6;

/**
 * Serialized markup of one loop.
 *
 * @param {Object} options            - loop options.
 * @param {number} options.queryId    - id the URL parameters are named after.
 * @param {Array}  options.images     - images of the source.
 * @param {Array}  [options.controls] - control blocks around the item template.
 * @param {number} [options.perPage]  - items per page.
 * @return {string} serialized blocks.
 */
function getLoopMarkup({ queryId, images, controls = [], perPage = PER_PAGE }) {
	const loop = {
		block_id: `e2e-resilience-${queryId}`,
		queryId,
		queryType: 'images',
		baseQuery: { perPage, maxPages: 0 },
		imagesQuery: { images, orderBy: 'default' },
	};

	return [
		`<!-- wp:visual-portfolio/loop ${JSON.stringify(loop)} -->`,
		'<div class="wp-block-visual-portfolio-loop vp-block-loop">',
		controls.join(''),
		'<!-- wp:visual-portfolio/item-template -->',
		'<!-- wp:visual-portfolio/item-title /-->',
		'<!-- /wp:visual-portfolio/item-template -->',
		'</div>',
		'<!-- /wp:visual-portfolio/loop -->',
	].join('');
}

/**
 * A pagination block holding the given controls.
 *
 * @param {string[]} names - block names without the namespace.
 * @return {string} serialized blocks.
 */
function getPagination(names) {
	return `<!-- wp:visual-portfolio/loop-pagination -->${names
		.map((name) => `<!-- wp:visual-portfolio/${name} /-->`)
		.join('')}<!-- /wp:visual-portfolio/loop-pagination -->`;
}

/**
 * Titles currently rendered by a loop.
 *
 * @param {Object} scope - Playwright locator of the loop.
 * @return {Promise<string[]>} item titles.
 */
function getTitles(scope) {
	return scope.locator(`${ITEM} ${TITLE}`).allInnerTexts();
}

test.describe('Gallery Loop resilience', () => {
	let images = [];
	let pageIds = [];

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());

		const media = await requestUtils.rest({
			path: '/wp/v2/media',
			params: {
				per_page: IMAGES_COUNT,
				media_type: 'image',
				orderby: 'id',
				order: 'desc',
			},
		});

		images = media.map((item) => ({ id: item.id }));

		while (images.length < IMAGES_COUNT) {
			const uploaded = await requestUtils.uploadMedia(
				getFixturePath('image-800x600.png')
			);

			images.push({ id: uploaded.id });
		}

		// Titles the sort can actually order, and that a test can read back.
		images = images.map((image, index) => ({
			...image,
			title: `Resilience ${String.fromCharCode(65 + index)}`,
		}));
	});

	test.afterAll(async ({ requestUtils }) => {
		await Promise.all(
			pageIds.map((id) =>
				requestUtils.rest({
					path: `/wp/v2/pages/${id}`,
					method: 'DELETE',
					params: { force: true },
				})
			)
		);

		pageIds = [];
	});

	/**
	 * Publish a page and open it.
	 *
	 * @param {Object} requestUtils - REST utils.
	 * @param {Object} page         - Playwright page.
	 * @param {string} title        - page title.
	 * @param {string} content      - serialized blocks.
	 * @return {Promise<string>} URL of the page.
	 */
	async function publish(requestUtils, page, title, content) {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: { title, status: 'publish', content },
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil: 'domcontentloaded' });

		return created.link;
	}

	/**
	 * Drop every request the page makes for itself, and leave navigations be.
	 *
	 * This is the failure the store has to survive: the module is running, the
	 * fetch it makes never lands, and the browser has to be handed the link.
	 *
	 * @param {Object} page - Playwright page.
	 */
	async function breakFetch(page) {
		await page.route('**/*', (route) => {
			const type = route.request().resourceType();

			return 'fetch' === type || 'xhr' === type
				? route.abort('failed')
				: route.continue();
		});
	}

	/**
	 * The images of the source, every other one in the same category.
	 *
	 * @return {Array} images with a category each.
	 */
	function getCategorizedImages() {
		return images.map((image, index) => ({
			...image,
			categories: [index % 2 ? 'Odd' : 'Even'],
		}));
	}

	/**
	 * Mark the document, so a full page load can be told from a region swap.
	 *
	 * @param {Object} page - Playwright page.
	 */
	function markDocument(page) {
		return page.evaluate(() => {
			window.__vpSameDocument = true;
		});
	}

	test('a sort with no JavaScript submits its form and lands on the sorted page', async ({
		browser,
		requestUtils,
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();

		await publish(
			requestUtils,
			page,
			'Resilience - sort without JavaScript',
			getLoopMarkup({
				queryId: 1,
				images,
				perPage: IMAGES_COUNT,
				controls: ['<!-- wp:visual-portfolio/loop-sort /-->'],
			})
		);

		const loop = page.locator(LOOP);

		expect(await getTitles(loop)).toEqual([
			'Resilience A',
			'Resilience B',
			'Resilience C',
			'Resilience D',
			'Resilience E',
			'Resilience F',
		]);

		// The button only exists for this case, and this is the only case in
		// which it is visible.
		await expect(page.locator(SORT_SUBMIT)).toBeVisible();

		await page.locator(`${SORT} select`).selectOption('title_desc');
		await page.locator(SORT_SUBMIT).click();
		await page.waitForLoadState('domcontentloaded');

		expect(getLoopParam(page.url(), 'sort')).toBe('title_desc');
		expect(await getTitles(page.locator(LOOP))).toEqual([
			'Resilience F',
			'Resilience E',
			'Resilience D',
			'Resilience C',
			'Resilience B',
			'Resilience A',
		]);

		await context.close();
	});

	test('sorting one loop leaves the page of the loop beside it alone', async ({
		browser,
		requestUtils,
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();

		const url = await publish(
			requestUtils,
			page,
			'Resilience - sort beside a paged loop',
			getLoopMarkup({
				queryId: 1,
				images,
				perPage: IMAGES_COUNT,
				controls: ['<!-- wp:visual-portfolio/loop-sort /-->'],
			}) +
				getLoopMarkup({
					queryId: 2,
					images,
					controls: [getPagination(['loop-pagination-numbers'])],
				})
		);

		// Put the second loop on its second page, then sort the first one.
		// Built through `URL`, because a site on plain permalinks addresses its
		// pages with a query string of their own.
		const paged = new URL(url);

		paged.searchParams.set('vp-2-page', '2');

		await page.goto(paged.href, { waitUntil: 'domcontentloaded' });

		await page.locator(`${SORT} select`).selectOption('title_desc');
		await page.locator(SORT_SUBMIT).click();
		await page.waitForLoadState('domcontentloaded');

		const params = new URL(page.url()).searchParams;

		expect(params.get('vp-1-sort')).toBe('title_desc');
		// The hidden inputs of the form carried it through the submit.
		expect(params.get('vp-2-page')).toBe('2');

		expect(await getTitles(page.locator(LOOP).nth(1))).toEqual([
			'Resilience C',
			'Resilience D',
		]);

		await context.close();
	});

	test('images still loading when the module starts are shown after a filter is cleared', async ({
		page,
		requestUtils,
	}) => {
		let release;
		const released = new Promise((resolve) => {
			release = resolve;
		});

		await page.route(/\/uploads\//, async (route) => {
			await released;
			await route.continue();
		});
		await page.route(/\/blocks\/loop\/view\.js/, async (route) => {
			await page
				.locator('img.vp-lazyloading')
				.first()
				.waitFor({ state: 'attached' });
			await route.continue();
		});

		await publish(
			requestUtils,
			page,
			'Resilience - filter while the images load',
			getLoopMarkup({
				queryId: 1,
				images: getCategorizedImages(),
				perPage: IMAGES_COUNT,
				controls: [DROPDOWN_FILTER],
			}).replace(
				'<!-- wp:visual-portfolio/item-title /-->',
				'<!-- wp:visual-portfolio/item-image /--><!-- wp:visual-portfolio/item-title /-->'
			)
		);

		const loop = page.locator(LOOP);
		const filter = page.locator(`${FILTER} select`);
		const unloaded = loop.locator('img:is(.vp-lazyload, .vp-lazyloading)');

		await expect(unloaded).not.toHaveCount(0);
		await expect(page.locator(FILTER_SUBMIT)).toBeHidden();
		release();
		await expect(unloaded).toHaveCount(0);

		await markDocument(page);
		await filter.selectOption('odd');
		await expect(loop.locator(ITEM)).toHaveCount(IMAGES_COUNT / 2);
		await filter.selectOption({ index: 0 });
		await expect(loop.locator(ITEM)).toHaveCount(IMAGES_COUNT);

		await expect(unloaded).toHaveCount(0);
		expect(await page.evaluate(() => window.__vpSameDocument)).toBe(true);
	});

	test('the submit button of a sort is taken away once the module runs', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Resilience - sort with JavaScript',
			getLoopMarkup({
				queryId: 1,
				images,
				perPage: IMAGES_COUNT,
				controls: ['<!-- wp:visual-portfolio/loop-sort /-->'],
			})
		);

		await expect(page.locator(SORT_SUBMIT)).toBeHidden();

		await markDocument(page);
		await page.locator(`${SORT} select`).selectOption('title_desc');

		await expect
			.poll(() => getLoopParam(page.url(), 'sort'))
			.toBe('title_desc');

		expect(await getTitles(page.locator(LOOP))).toEqual([
			'Resilience F',
			'Resilience E',
			'Resilience D',
			'Resilience C',
			'Resilience B',
			'Resilience A',
		]);

		// A region swap, not a page load.
		expect(await page.evaluate(() => window.__vpSameDocument)).toBe(true);
	});

	test('a filter shown as a dropdown with no JavaScript submits its form', async ({
		browser,
		requestUtils,
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();

		await publish(
			requestUtils,
			page,
			'Resilience - dropdown filter without JavaScript',
			getLoopMarkup({
				queryId: 1,
				images: getCategorizedImages(),
				perPage: IMAGES_COUNT,
				controls: [DROPDOWN_FILTER],
			})
		);

		await expect(page.locator(FILTER_SUBMIT)).toBeVisible();

		await page.locator(`${FILTER} select`).selectOption('odd');
		await page.locator(FILTER_SUBMIT).click();
		await page.waitForLoadState('domcontentloaded');

		expect(getLoopParam(page.url(), 'filter')).toBe('odd');
		expect(await getTitles(page.locator(LOOP))).toEqual([
			'Resilience B',
			'Resilience D',
			'Resilience F',
		]);

		// "All" submits an empty filter, which shows every item again.
		await page.locator(`${FILTER} select`).selectOption('');
		await page.locator(FILTER_SUBMIT).click();
		await page.waitForLoadState('domcontentloaded');

		expect(await getTitles(page.locator(LOOP))).toHaveLength(IMAGES_COUNT);

		await context.close();
	});

	test('a filter shown as a dropdown swaps the loop and keeps the focus', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Resilience - dropdown filter with JavaScript',
			getLoopMarkup({
				queryId: 1,
				images: getCategorizedImages(),
				perPage: IMAGES_COUNT,
				controls: [DROPDOWN_FILTER],
			})
		);

		await expect(page.locator(FILTER_SUBMIT)).toBeHidden();

		await markDocument(page);

		const select = page.locator(`${FILTER} select`);

		await select.focus();
		await select.selectOption('even');

		await expect
			.poll(() => getLoopParam(page.url(), 'filter'))
			.toBe('even');

		expect(await getTitles(page.locator(LOOP))).toEqual([
			'Resilience A',
			'Resilience C',
			'Resilience E',
		]);
		await expect(select).toBeFocused();
		expect(await page.evaluate(() => window.__vpSameDocument)).toBe(true);
	});

	test('a sort shown as links swaps the loop', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Resilience - sort as links',
			getLoopMarkup({
				queryId: 1,
				images,
				perPage: IMAGES_COUNT,
				controls: [
					'<!-- wp:visual-portfolio/loop-sort {"displayAsDropdown":false} /-->',
				],
			})
		);

		await markDocument(page);
		await page
			.locator(`${SORT} a`, { hasText: 'Sort by title (Z-A)' })
			.click();

		await expect
			.poll(() => getLoopParam(page.url(), 'sort'))
			.toBe('title_desc');

		expect(await getTitles(page.locator(LOOP))).toEqual([
			'Resilience F',
			'Resilience E',
			'Resilience D',
			'Resilience C',
			'Resilience B',
			'Resilience A',
		]);
		await expect(page.locator(`${SORT} [aria-current]`)).toHaveText(
			'Sort by title (Z-A)'
		);
		expect(await page.evaluate(() => window.__vpSameDocument)).toBe(true);
	});

	test('a pagination link that cannot be fetched is followed by the browser', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Resilience - broken fetch on navigate',
			getLoopMarkup({
				queryId: 1,
				images,
				controls: [getPagination(['loop-pagination-next'])],
			})
		);

		await breakFetch(page);
		await markDocument(page);

		await page.locator(NEXT).click();
		await page.waitForURL(
			(url) => '2' === url.searchParams.get('vp-1-page')
		);
		await page.waitForLoadState('domcontentloaded');

		expect(await getTitles(page.locator(LOOP))).toEqual([
			'Resilience C',
			'Resilience D',
		]);

		// The mark is gone, so the document was replaced - the navigation was
		// handed back to the browser rather than left half done.
		expect(
			await page.evaluate(() => window.__vpSameDocument)
		).toBeUndefined();
	});

	test('a load more that cannot be fetched is followed by the browser', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Resilience - broken fetch on load more',
			getLoopMarkup({
				queryId: 1,
				images,
				controls: [getPagination(['loop-pagination-trigger'])],
			})
		);

		await breakFetch(page);
		await markDocument(page);

		await page.locator(LOAD_MORE).click();
		await page.waitForURL(
			(url) => '2' === url.searchParams.get('vp-1-page')
		);
		await page.waitForLoadState('domcontentloaded');

		// A full load of page two, rather than the two pages appended: the
		// browser was given the href the trigger already carried.
		expect(await getTitles(page.locator(LOOP))).toEqual([
			'Resilience C',
			'Resilience D',
		]);
		expect(
			await page.evaluate(() => window.__vpSameDocument)
		).toBeUndefined();
	});

	test('a load more that leads to another site is followed by the browser', async ({
		page,
		requestUtils,
	}) => {
		const other = 'https://example.com/more';
		const requests = [];

		await publish(
			requestUtils,
			page,
			'Resilience - load more to another site',
			getLoopMarkup({
				queryId: 1,
				images,
				perPage: 2,
				controls: [getPagination(['loop-pagination-trigger'])],
			})
		);
		await page.route(other, (route) => {
			requests.push(route.request().resourceType());

			return route.fulfill({
				contentType: 'text/html',
				headers: { 'access-control-allow-origin': '*' },
				body: '<p>Another site</p>',
			});
		});
		await page.locator(LOAD_MORE).evaluate((link, href) => {
			link.href = href;
		}, other);
		await page.locator(LOAD_MORE).click();

		await expect(page.getByText('Another site')).toBeVisible();
		expect(requests).toEqual(['document']);
	});

	test('a sort option that leads to another site opens it', async ({
		page,
		requestUtils,
	}) => {
		const other = 'https://example.com/sorted';

		await publish(
			requestUtils,
			page,
			'Resilience - sort on another site',
			getLoopMarkup({
				queryId: 1,
				images,
				controls: ['<!-- wp:visual-portfolio/loop-sort /-->'],
			})
		);
		await page.route(other, (route) =>
			route.fulfill({
				contentType: 'text/html',
				body: '<p>Another site</p>',
			})
		);

		const select = page.locator(`${SORT} select`);
		const last = (await select.locator('option').count()) - 1;

		await select.evaluate((element, href) => {
			const options = Array.from(element.options);

			options.at(-1).dataset.vpUrl = href;
			// An option without an address does nothing.
			options.at(-2).dataset.vpUrl = '';
		}, other);
		await markDocument(page);
		await select.selectOption({ index: last - 1 });
		await page.waitForTimeout(500);
		expect(await page.evaluate(() => window.__vpSameDocument)).toBe(true);

		await select.selectOption({ index: last });
		await expect(page).toHaveURL(other);
	});
});

test.describe('Classic gallery resilience', () => {
	const GALLERY = '.vp-portfolio';
	const CLASSIC_ITEM = '.vp-portfolio__items .vp-portfolio__item-wrap';
	const CLASSIC_LOAD_MORE = 'a.vp-pagination__load-more';

	let classicImages = [];
	let classicPageIds = [];

	test.beforeAll(async ({ requestUtils }) => {
		classicImages = [];

		for (let index = 0; index < 3; index += 1) {
			const { id } = await requestUtils.uploadMedia(
				getFixturePath('image-800x600.png')
			);

			classicImages.push({ id });
		}
	});

	test.afterAll(async ({ requestUtils }) => {
		await Promise.all(
			classicPageIds.map((id) =>
				requestUtils.rest({
					path: `/wp/v2/pages/${id}`,
					method: 'DELETE',
					params: { force: true },
				})
			)
		);

		classicPageIds = [];
	});

	/**
	 * Publish a classic gallery of one image to a page.
	 *
	 * @param {Object} requestUtils - REST utils.
	 * @param {string} pagination   - pagination type.
	 * @return {Promise<string>} address of the page.
	 */
	async function publishClassic(requestUtils, pagination) {
		const attributes = {
			block_id: `e2e-resilience-classic-${pagination}`,
			setup_wizard: 'false',
			content_source: 'images',
			images: classicImages,
			items_count: 1,
			pagination,
			layout_elements: {
				top: { elements: [], align: 'center' },
				items: { elements: ['items'] },
				bottom: { elements: ['pagination'], align: 'center' },
			},
		};
		const { id, link } = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: `Classic gallery resilience ${pagination}`,
				status: 'publish',
				content: `<!-- wp:visual-portfolio/block ${JSON.stringify(attributes)} /-->`,
			},
		});

		classicPageIds.push(id);

		return link;
	}

	/**
	 * Fail every request a gallery sends for its second page, and leave a
	 * browser that follows a link to that page alone.
	 *
	 * @param {Object} page - Playwright page.
	 */
	function failSecondPage(page) {
		return page.route(/vp_page=2/, (route) =>
			'POST' === route.request().method()
				? route.abort()
				: route.fallback()
		);
	}

	test('a load more the server turns down is followed by the browser', async ({
		page,
		requestUtils,
	}) => {
		const link = await publishClassic(requestUtils, 'load-more');

		await page.route(/vp_page=2/, (route) =>
			'POST' === route.request().method()
				? route.fulfill({ status: 403, body: 'Not this way' })
				: route.fallback()
		);
		await page.goto(link, { waitUntil: 'load' });
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);
		await page.evaluate(() => {
			window.__vpSameDocument = true;
		});

		await page.locator(CLASSIC_LOAD_MORE).click();
		await page.waitForURL((url) => '2' === url.searchParams.get('vp_page'));
		await page.waitForLoadState('domcontentloaded');

		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);
		expect(
			await page.evaluate(() => window.__vpSameDocument)
		).toBeUndefined();
	});

	// WebKit fails the requests of a page it is leaving this way, and following
	// the link then would replace where the visitor was going.
	test('a load more nobody answered stays on the page @webkit', async ({
		page,
		requestUtils,
	}) => {
		const link = await publishClassic(requestUtils, 'load-more');

		await failSecondPage(page);
		await page.goto(link, { waitUntil: 'load' });
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);

		const failed = page.waitForEvent('requestfailed');

		await page.locator(CLASSIC_LOAD_MORE).click();
		await failed;

		await expect(page.locator(GALLERY)).not.toHaveClass(
			/vp-portfolio__loading/
		);
		await page.waitForTimeout(1000);

		expect(page.url()).toBe(link);
	});

	test('a request that failed leaves the gallery able to ask again', async ({
		page,
		requestUtils,
	}) => {
		const link = await publishClassic(requestUtils, 'load-more');

		await failSecondPage(page);
		await page.goto(link, { waitUntil: 'load' });
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);

		const failed = page.waitForEvent('requestfailed');

		await page.evaluate(() => {
			const { vpf } = document.querySelector('.vp-portfolio');

			vpf.loadNewItems(vpf.options.nextPageUrl, false);
		});
		await failed;

		await expect(page.locator(GALLERY)).not.toHaveClass(
			/vp-portfolio__loading/
		);

		// A search builds its address from this one.
		expect(
			await page.evaluate(
				() => document.querySelector('.vp-portfolio').vpf.href
			)
		).toBe(link);

		await page.unroute(/vp_page=2/);
		await page.evaluate(() => {
			const { vpf } = document.querySelector('.vp-portfolio');

			vpf.loadNewItems(vpf.options.nextPageUrl, false);
		});

		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(2);
	});

	test('a request a newer one aborts keeps the address of the items on show', async ({
		page,
		requestUtils,
	}) => {
		const link = await publishClassic(requestUtils, 'load-more');

		await page.route(/vp_page=2/, async (route) => {
			await new Promise((resolve) => {
				setTimeout(resolve, 1000);
			});
			await route.continue().catch(() => {});
		});
		await page.goto(link, { waitUntil: 'load' });
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);

		// Each request aborts the one before it, as a search does while the
		// visitor types.
		const href = await page.evaluate(() => {
			const { vpf } = document.querySelector('.vp-portfolio');
			const next = vpf.options.nextPageUrl;

			vpf.loadNewItems(`${next}&first=1`, true);
			vpf.loadNewItems(`${next}&second=1`, true);

			return vpf.href;
		});

		expect(href).toBe(link);
	});

	test('an infinite scroll leaves alone a request that starts as a page lands', async ({
		page,
		requestUtils,
	}) => {
		const link = await publishClassic(requestUtils, 'infinite');
		const filterUrl = new URL(link);

		filterUrl.searchParams.set('filter', '1');

		// The whole gallery in view, so the scroll wants its next page at once.
		await page.setViewportSize({ width: 1280, height: 6000 });

		await page.route(/vp_page=2|filter=1/, async (route) => {
			await new Promise((resolve) => {
				setTimeout(resolve, 1000);
			});
			await route.continue().catch(() => {});
		});

		// What a filter clicked right after a page of the scroll lands does. Set
		// up in the page, as the test is not let in while that page is on its way.
		await page.addInitScript((url) => {
			const timer = setInterval(() => {
				const vpf = document.querySelector('.vp-portfolio')?.vpf;

				if (vpf) {
					clearInterval(timer);
					vpf.$item.one('endLoadingNewItems.vpf', () => {
						setTimeout(() => {
							vpf.loadNewItems(url, true);
						}, 50);
					});
				}
			}, 10);
		}, filterUrl.href);

		await page.goto(link, { waitUntil: 'commit' });

		// A request the scroll started would have aborted it, and it never lands.
		await expect
			.poll(
				() =>
					page.evaluate(
						() => document.querySelector('.vp-portfolio')?.vpf?.href
					),
				{ timeout: 15000 }
			)
			.toContain('filter=1');
	});

	test('an infinite scroll goes on after its link brings a failed page', async ({
		page,
		requestUtils,
	}) => {
		const link = await publishClassic(requestUtils, 'infinite');

		await failSecondPage(page);

		const failed = page.waitForEvent('requestfailed');

		await page.goto(link, { waitUntil: 'load' });
		await failed;
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);

		await page.unroute(/vp_page=2/);
		await page.locator(CLASSIC_LOAD_MORE).click();

		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(3);
	});

	test('a custom style is written as text', async ({
		page,
		requestUtils,
	}) => {
		const value = '10px<style></style><i id="vp-parsed"></i>';

		await page.goto(await publishClassic(requestUtils, 'load-more'), {
			waitUntil: 'load',
		});
		await page.evaluate((height) => {
			const { vpf } = document.querySelector('.vp-portfolio');

			vpf.addStyle('.vp-portfolio__item', { 'min-height': height });
			vpf.addStyle('.vp-portfolio__items', { opacity: '0.5' });
			vpf.renderStyle();
		}, value);

		await expect(page.locator('#vp-parsed')).toHaveCount(0);
		await expect(page.locator('.vp-portfolio__items')).toHaveCSS(
			'opacity',
			'0.5'
		);
	});

	test('a control that leads to another site is followed by the browser', async ({
		page,
		requestUtils,
	}) => {
		const other = 'https://example.com/more';
		const requests = [];

		await page.route(`${other}**`, (route) => {
			requests.push(route.request().method());

			return route.fulfill({
				contentType: 'text/html',
				headers: { 'access-control-allow-origin': '*' },
				body: '<p>Another site</p>',
			});
		});
		await page.goto(await publishClassic(requestUtils, 'load-more'), {
			waitUntil: 'load',
		});
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);
		await page.locator(CLASSIC_LOAD_MORE).evaluate((link, href) => {
			link.href = href;
		}, other);
		await page.locator(CLASSIC_LOAD_MORE).click();

		await expect(page.getByText('Another site')).toBeVisible();
		expect(page.url()).toBe(other);
		expect(requests).toEqual(['GET']);
	});

	test('a load more answered with no page is followed by the browser', async ({
		page,
		requestUtils,
	}) => {
		await page.goto(await publishClassic(requestUtils, 'load-more'), {
			waitUntil: 'load',
		});
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(1);

		const next = await page
			.locator(CLASSIC_LOAD_MORE)
			.evaluate((link) => link.href);

		// A server can name the type of a page twice.
		await page.route(next, async (route) => {
			const response = await route.fetch();

			await route.fulfill({
				response,
				headers: {
					...response.headers(),
					'content-type': 'text/html, text/html; charset=UTF-8',
				},
			});
		});
		await page.locator(CLASSIC_LOAD_MORE).click();
		await expect(page.locator(CLASSIC_ITEM)).toHaveCount(2);

		await page.reload({ waitUntil: 'load' });
		await page.unroute(next);
		await page.route(next, (route) =>
			'POST' === route.request().method()
				? route.fulfill({
						contentType: 'text/plain; name="page.html"',
						body: 'Busy',
					})
				: route.fallback()
		);
		await page.locator(CLASSIC_LOAD_MORE).click();

		await expect(page).toHaveURL(next);
	});
});
