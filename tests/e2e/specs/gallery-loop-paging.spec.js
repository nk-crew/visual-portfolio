/**
 * Gallery Loop: what the front end does between pages.
 *
 * Infinite scroll, the end of the list, Back after a Load More, the layout of
 * a swapped page, a click with a modifier and the loading state. All of it is
 * the work of the loop store, so those assertions run on the published page.
 *
 * The editor tests also check how a gallery gains its first paging control.
 */

import { getFixturePath } from '../utils/fixture-path';
import { getLoopParam } from '../utils/loop-query-params';
import { expect, test } from '../utils/media-test';
import { openPublishedPage } from '../utils/open-published-page';
import { getPluginSlug } from '../utils/plugin-slug';

const LOOP = '.vp-block-loop';
const LIST = 'ul.wp-block-visual-portfolio-item-template';
const ITEM = '.wp-block-visual-portfolio-item-template__item';
const TITLE = '.wp-block-visual-portfolio-item-title';
const TRIGGER = '.vp-block-loop-pagination-trigger';
const END = '.vp-block-loop-pagination-end';
const NUMBERS = '.vp-block-loop-pagination-numbers';
const LIVE_REGION = '.wp-block-visual-portfolio-item-template__live-region';

const IMAGES_COUNT = 12;

// Pushes the loop well past the first screen and the 300px an infinite trigger
// looks ahead by, so nothing can load before the visitor scrolls.
const SPACER =
	'<!-- wp:spacer {"height":"3000px"} --><div style="height:3000px" aria-hidden="true" class="wp-block-spacer"></div><!-- /wp:spacer -->';

const END_OF_LIST =
	'<!-- wp:visual-portfolio/loop-pagination-end --><!-- wp:paragraph --><p>That is all.</p><!-- /wp:paragraph --><!-- /wp:visual-portfolio/loop-pagination-end -->';

/**
 * Serialized markup of one block.
 *
 * @param {string} name         - block name without the namespace.
 * @param {Object} [attributes] - block attributes.
 * @return {string} serialized block.
 */
function getBlock(name, attributes) {
	return attributes
		? `<!-- wp:visual-portfolio/${name} ${JSON.stringify(attributes)} /-->`
		: `<!-- wp:visual-portfolio/${name} /-->`;
}

/**
 * Serialized markup of one loop of images.
 *
 * @param {Object}   options              - loop options.
 * @param {string}   options.blockId      - id the router finds the loop by.
 * @param {Array}    options.images       - images of the source.
 * @param {number}   options.perPage      - items per page.
 * @param {Object}   [options.layout]     - item template attributes.
 * @param {boolean}  [options.withImage]  - show the picture of every item.
 * @param {string[]} [options.before]     - serialized blocks above the items.
 * @param {string[]} [options.pagination] - serialized blocks of the pagination.
 * @return {string} serialized blocks.
 */
function getLoopMarkup({
	blockId,
	images,
	perPage,
	layout = {},
	withImage = false,
	before = [],
	pagination = [],
}) {
	const loop = {
		block_id: blockId,
		queryId: 1,
		queryType: 'images',
		baseQuery: { perPage, maxPages: 0 },
		imagesQuery: { images, orderBy: 'default' },
	};

	return [
		`<!-- wp:visual-portfolio/loop ${JSON.stringify(loop)} -->`,
		'<div class="wp-block-visual-portfolio-loop vp-block-loop">',
		before.join(''),
		`<!-- wp:visual-portfolio/item-template ${JSON.stringify(layout)} -->`,
		withImage ? getBlock('item-image', { clickAction: 'none' }) : '',
		getBlock('item-title'),
		'<!-- /wp:visual-portfolio/item-template -->',
		pagination.length
			? `<!-- wp:visual-portfolio/loop-pagination -->${pagination.join('')}<!-- /wp:visual-portfolio/loop-pagination -->`
			: '',
		'</div>',
		'<!-- /wp:visual-portfolio/loop -->',
	].join('');
}

/**
 * Titles currently rendered by the loop.
 *
 * @param {import('@playwright/test').Page} page - page under test.
 * @return {Promise<string[]>} item titles.
 */
function getTitles(page) {
	return page.locator(`${ITEM} ${TITLE}`).allInnerTexts();
}

/**
 * Bring the trigger to the bottom of the screen, if it is still there.
 *
 * @param {import('@playwright/test').Page} page - page under test.
 */
function scrollToTrigger(page) {
	return page.evaluate((selector) => {
		document.querySelector(selector)?.scrollIntoView({ block: 'end' });
	}, TRIGGER);
}

/**
 * Geometry of the items of the list, relative to it.
 *
 * @param {import('@playwright/test').Page} page - page under test.
 * @return {Promise<Object>} `{ width, height, items }`, each item as
 *                           `{ x, y, width, height, position, ratio }`, the
 *                           ratio being the one of the image it holds.
 */
function getLayout(page) {
	return page.locator(LIST).evaluate((list, itemSelector) => {
		const box = list.getBoundingClientRect();
		const style = window.getComputedStyle(list);

		return {
			width:
				list.clientWidth -
				parseFloat(style.paddingLeft) -
				parseFloat(style.paddingRight),
			height: box.height,
			rowGap: parseFloat(style.rowGap) || 0,
			items: Array.from(list.querySelectorAll(itemSelector)).map(
				(item) => {
					const rect = item.getBoundingClientRect();
					const image = item.querySelector('img');

					return {
						x: rect.x - box.x,
						y: rect.y - box.y,
						width: rect.width,
						height: rect.height,
						ratio: image
							? image.getAttribute('width') /
								image.getAttribute('height')
							: null,
					};
				}
			),
		};
	}, ITEM);
}

/**
 * Whether two boxes share more than a pixel of area.
 *
 * @param {Object} a - box.
 * @param {Object} b - box.
 * @return {boolean} overlap.
 */
function overlaps(a, b) {
	return (
		Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
		Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1
	);
}

/**
 * Whether masonry has packed every item: apart from each other, inside the
 * list, and each one right under the one above it in its column - a row gap
 * away, where a plain grid would leave the gap of a taller neighbour.
 *
 * @param {Object} layout - see `getLayout()`.
 * @return {boolean} placed.
 */
function isMasonryPlaced(layout) {
	const { items, height, rowGap } = layout;
	const columns = new Map();

	items.forEach((item) => {
		const x = Math.round(item.x);
		columns.set(x, [...(columns.get(x) || []), item]);
	});

	const packed = [...columns.values()].every((column) =>
		column
			.sort((a, b) => a.y - b.y)
			.every(
				(item, index) =>
					(0 === index && Math.abs(item.y) < 2) ||
					(index > 0 &&
						Math.abs(
							item.y -
								(column[index - 1].y +
									column[index - 1].height +
									rowGap)
						) < 2)
			)
	);

	return (
		items.length > 1 &&
		columns.size > 1 &&
		packed &&
		items.every((item, index) =>
			items.slice(index + 1).every((other) => !overlaps(item, other))
		) &&
		items.every((item) => item.y + item.height <= height + 1)
	);
}

/**
 * Whether justified has laid the items into rows that each fill the width of
 * the list, the last one aside, with one height per row, and every item as
 * wide as its own image asks for at that height.
 *
 * @param {Object} layout - see `getLayout()`.
 * @return {boolean} laid out.
 */
function isJustifiedPlaced(layout) {
	const { items, width } = layout;
	const rows = [];

	items.forEach((item) => {
		const row = rows.find((current) => Math.abs(current.y - item.y) < 2);

		if (row) {
			row.items.push(item);
		} else {
			rows.push({ y: item.y, items: [item] });
		}
	});

	if (rows.length < 2) {
		return false;
	}

	// The title under a picture adds the same height to every item of a row,
	// so width over the ratio of the image is the height of the picture, one
	// per row.
	const isProportional = ({ items: rowItems }) =>
		rowItems.every(
			(item) =>
				Math.abs(
					item.width / item.ratio -
						rowItems[0].width / rowItems[0].ratio
				) < 3
		);

	if (!rows.every(isProportional)) {
		return false;
	}

	return rows.slice(0, -1).every(({ items: rowItems }) => {
		const left = Math.min(...rowItems.map((item) => item.x));
		const right = Math.max(...rowItems.map((item) => item.x + item.width));

		return (
			rowItems.length > 1 &&
			Math.abs(left) < 2 &&
			Math.abs(right - width) < 3 &&
			rowItems.every(
				(item) => Math.abs(item.height - rowItems[0].height) < 2
			)
		);
	});
}

test.describe('Gallery Loop paging', () => {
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

		// Titles a test can read back, and a category for every other image.
		images = images.map((image, index) => ({
			...image,
			title: `Paging ${String.fromCharCode(65 + index)}`,
			categories: [index % 2 ? 'Odd' : 'Even'],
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
	 * @param {string} [waitUntil]  - navigation milestone.
	 * @return {Promise<string>} URL of the page.
	 */
	async function publish(
		requestUtils,
		page,
		title,
		content,
		waitUntil = 'load'
	) {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: { title, status: 'publish', content },
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil });

		return created.link;
	}

	/**
	 * Write the data attributes an extension gives an infinite trigger into
	 * the page as it is served, before the store reads them.
	 *
	 * Free prints none of them; Pro does, from its own settings.
	 *
	 * @param {Object} page  - Playwright page.
	 * @param {Object} attrs - attributes, name => value.
	 */
	async function setInfiniteData(page, attrs) {
		const extra = Object.entries(attrs)
			.map(([name, value]) => `${name}="${value}"`)
			.join(' ');

		await page.route('**/*', async (route) => {
			if ('document' !== route.request().resourceType()) {
				return route.fallback();
			}

			const response = await route.fetch();
			const body = (await response.text()).replaceAll(
				'data-wp-init="callbacks.observeInfinite"',
				`data-wp-init="callbacks.observeInfinite" ${extra}`
			);

			return route.fulfill({ response, body });
		});
	}

	/**
	 * A loop of pictures two to a row, so every page pushes the trigger a
	 * screen further down.
	 *
	 * @param {string}   blockId    - id of the loop.
	 * @param {string[]} pagination - serialized blocks of the pagination.
	 * @return {string} serialized blocks.
	 */
	function getInfiniteLoop(blockId, pagination) {
		return getLoopMarkup({
			blockId,
			images,
			perPage: 2,
			withImage: true,
			layout: {
				layoutType: 'grid',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			pagination,
		});
	}

	test.describe('Items per page', () => {
		const noticeText =
			'Only the first 4 items show. Visitors cannot reach the rest without pagination.';
		const loopSelector = '[data-type="visual-portfolio/loop"]';
		const wrapperSelector =
			'[data-type="visual-portfolio/loop-pagination"]';
		const triggerSelector =
			'[data-type="visual-portfolio/loop-pagination-trigger"]';

		function getNotice(page) {
			return page
				.getByRole('tabpanel', { name: 'Settings' })
				.getByText(noticeText, { exact: true });
		}

		async function openGallery(
			{ admin, editor, page },
			imageCount,
			pagination = []
		) {
			await admin.createNewPost({
				postType: 'page',
				title: 'Gallery Loop - add Load More',
				showWelcomeGuide: false,
				legacyCanvas: true,
			});
			await editor.setContent(
				getLoopMarkup({
					blockId: 'e2e-paging-notice',
					images: images.slice(0, imageCount),
					perPage: -1,
					pagination,
				})
			);
			await editor.selectBlocks(editor.canvas.locator(loopSelector));
			await editor.openDocumentSettingsSidebar();
			await page
				.getByRole('checkbox', { name: 'Display all items' })
				.click();

			const perPage = page.getByRole('spinbutton', {
				name: 'Items per page',
			});

			await perPage.fill('4');
			await perPage.press('Tab');
			await expect(perPage).toHaveValue('4');
		}

		test('offers Load More so visitors can reach all eight images', async ({
			admin,
			editor,
			page,
		}) => {
			await openGallery({ admin, editor, page }, 8);

			const notice = getNotice(page);
			const loop = editor.canvas.locator(loopSelector);

			await expect(loop.locator(wrapperSelector)).toHaveCount(0);
			await expect(notice).toBeVisible();
			await page
				.getByRole('button', { name: 'Add Load More', exact: true })
				.click();
			const [gallery] = await editor.getBlocks();

			expect(gallery.innerBlocks).toMatchObject([
				{ name: 'visual-portfolio/item-template' },
				{
					name: 'visual-portfolio/loop-pagination',
					innerBlocks: [
						{ name: 'visual-portfolio/loop-pagination-trigger' },
					],
				},
			]);
			await expect(loop).toHaveClass(/\bis-selected\b/);
			await expect(notice).toHaveCount(0);

			pageIds.push(await editor.publishPost());
			const frontend = await openPublishedPage(page);

			await expect(frontend.locator(ITEM)).toHaveCount(4);
			await frontend.getByRole('link', { name: 'Load More' }).click();
			await expect(frontend.locator(ITEM)).toHaveCount(8);
			expect(await getTitles(frontend)).toEqual(
				images.slice(0, 8).map(({ title }) => title)
			);
		});

		test('restores a deleted Load More inside the same pagination wrapper', async ({
			admin,
			editor,
			page,
		}) => {
			await openGallery({ admin, editor, page }, 8, [
				getBlock('loop-pagination-trigger'),
			]);

			const notice = getNotice(page);
			const wrapper = editor.canvas.locator(wrapperSelector);
			const trigger = wrapper.locator(triggerSelector);
			const wrapperId = await wrapper.getAttribute('data-block');

			// Since 7.2 WordPress deletes a wrapper without settings together with its last block.
			await page.evaluate(
				(clientId) =>
					window.wp.data
						.dispatch('core/block-editor')
						.updateBlockAttributes(clientId, { align: 'wide' }),
				wrapperId
			);
			await expect(notice).toHaveCount(0);
			await editor.selectBlocks(trigger);
			await editor.clickBlockOptionsMenuItem('Delete');
			await expect(trigger).toHaveCount(0);
			await editor.selectBlocks(editor.canvas.locator(loopSelector));
			await expect(notice).toBeVisible();

			await page
				.getByRole('button', { name: 'Add Load More', exact: true })
				.click();
			await expect(wrapper).toHaveCount(1);
			await expect(wrapper).toHaveAttribute('data-block', wrapperId);
			await expect(trigger).toHaveCount(1);
			await expect(notice).toHaveCount(0);
		});

		test('offers no pagination when three images fit on one page', async ({
			admin,
			editor,
			page,
		}) => {
			await openGallery({ admin, editor, page }, 3);

			await expect(getNotice(page)).toHaveCount(0);
			await expect(
				page.getByRole('button', { name: 'Add Load More', exact: true })
			).toHaveCount(0);
		});
	});

	test.describe('infinite scroll', () => {
		const INFINITE = getBlock('loop-pagination-trigger', {
			triggerType: 'infinite',
		});

		test('loads the next pages as the trigger comes into view', async ({
			page,
			requestUtils,
		}) => {
			await publish(
				requestUtils,
				page,
				'Paging - infinite',
				SPACER + getInfiniteLoop('e2e-paging-infinite', [INFINITE])
			);

			const items = page.locator(ITEM);

			// Out of sight, nothing is fetched.
			await page.waitForTimeout(1500);
			await expect(items).toHaveCount(2);

			await expect
				.poll(
					async () => {
						await scrollToTrigger(page);

						return items.count();
					},
					{ timeout: 30000 }
				)
				.toBe(IMAGES_COUNT);

			await expect(page.locator(TRIGGER)).toHaveCount(0);
		});

		test('a trigger back in view keeps the load already running', async ({
			page,
			requestUtils,
		}) => {
			await publish(
				requestUtils,
				page,
				'Paging - infinite back in view',
				SPACER + getInfiniteLoop('e2e-paging-infinite-back', [INFINITE])
			);

			const next = await page
				.locator(TRIGGER)
				.evaluate((trigger) => trigger.href);
			let requests = 0;

			await page.route(next, async (route) => {
				requests += 1;
				await new Promise((resolve) => setTimeout(resolve, 1500));
				await route.continue().catch(() => {});
			});

			// Past the trigger and back while its page is still on the way, which
			// is what a fast scroll does on any site slower than a few frames.
			for (let i = 0; i < 3; i += 1) {
				await scrollToTrigger(page);
				await page.waitForTimeout(100);
				await page.evaluate(() => window.scrollTo(0, 0));
				await page.waitForTimeout(100);
			}

			await scrollToTrigger(page);

			await expect
				.poll(() => page.locator(ITEM).count(), { timeout: 10000 })
				.toBeGreaterThan(2);
			expect(requests).toBe(1);
		});

		/**
		 * Hold every page a loop fetches, long enough for what the visitor does
		 * meanwhile to matter.
		 *
		 * @param {Object} page  - Playwright page.
		 * @param {number} delay - how long, in milliseconds.
		 */
		async function holdPages(page, delay) {
			await page.route('**/*', async (route) => {
				if ('fetch' !== route.request().resourceType()) {
					return route.fallback();
				}

				await new Promise((resolve) => setTimeout(resolve, delay));

				return route.fallback().catch(() => {});
			});
		}

		test('a Load More beside the trigger shows every item once', async ({
			page,
			requestUtils,
		}) => {
			// Every page stays in range, so only a rearm can load the next one.
			await setInfiniteData(page, {
				'data-vp-infinite-threshold': 4000,
			});
			await holdPages(page, 800);
			await publish(
				requestUtils,
				page,
				'Paging - infinite beside a Load More',
				getInfiniteLoop('e2e-paging-infinite-beside', [
					INFINITE,
					getBlock('loop-pagination-trigger'),
				])
			);

			// The Load More takes over the page the infinite trigger asked for.
			await page
				.locator(TRIGGER)
				.last()
				.evaluate((trigger) => trigger.click());

			await expect
				.poll(() => page.locator(ITEM).count(), { timeout: 30000 })
				.toBeGreaterThanOrEqual(IMAGES_COUNT);

			const titles = await getTitles(page);

			expect(titles).toHaveLength(IMAGES_COUNT);
			expect(new Set(titles).size).toBe(IMAGES_COUNT);
		});

		test('a trigger further down loads on after the first one', async ({
			page,
			requestUtils,
		}) => {
			const pagination = `<!-- wp:visual-portfolio/loop-pagination -->${INFINITE}<!-- /wp:visual-portfolio/loop-pagination -->`;

			await publish(
				requestUtils,
				page,
				'Paging - infinite above and below',
				SPACER +
					getLoopMarkup({
						blockId: 'e2e-paging-infinite-above-below',
						images,
						perPage: 2,
						withImage: true,
						layout: {
							layoutType: 'grid',
							layoutColumnsMode: 'manual',
							layoutColumnCount: 2,
						},
						before: [pagination],
						pagination: [INFINITE],
					}) +
					SPACER
			);
			await holdPages(page, 1500);

			const first = await page
				.locator(TRIGGER)
				.first()
				.evaluate((trigger) => {
					const { top, bottom } = trigger.getBoundingClientRect();

					return {
						top: top + window.scrollY,
						bottom: bottom + window.scrollY,
					};
				});

			// The first trigger comes into its 300px look-ahead alone, and the
			// visitor goes on past it while its page is on the way.
			const loading = page.waitForRequest(
				(request) => request.resourceType() === 'fetch'
			);
			await page.evaluate((y) => window.scrollTo(0, y), first.top - 1000);
			await loading;
			await page.evaluate(
				(y) => window.scrollTo(0, y),
				first.bottom + 310
			);

			await expect
				.poll(() => page.locator(ITEM).count(), { timeout: 15000 })
				.toBeGreaterThan(4);
		});

		test('an extension can hold an automatic load', async ({
			page,
			requestUtils,
		}) => {
			await page.addInitScript(() => {
				window.__hold = true;
				window.__infiniteLoads = 0;

				document.addEventListener('vp-infinite-load', (event) => {
					window.__infiniteLoads += 1;

					if (window.__hold) {
						event.preventDefault();
					}
				});
			});
			// The trigger has to stay near after a click appends a page, or
			// there is nothing for the rearm to report. How far a page pushes
			// it down depends on the images and fonts, and 300px was not
			// always enough; 4000px keeps every page of this loop in range.
			await setInfiniteData(page, {
				'data-vp-infinite-threshold': 4000,
			});
			await publish(
				requestUtils,
				page,
				'Paging - infinite held',
				getInfiniteLoop('e2e-paging-infinite-held', [INFINITE])
			);

			const items = page.locator(ITEM);
			const loads = () => page.evaluate(() => window.__infiniteLoads);

			// In view, the trigger asks, is told no, and loads nothing.
			await scrollToTrigger(page);
			await expect(page.locator(TRIGGER)).toBeInViewport();
			await expect.poll(loads).toBeGreaterThanOrEqual(1);
			await page.waitForTimeout(1500);
			await expect(items).toHaveCount(2);

			// A click loads its page without asking; the rearm after it asks
			// again, and the hold turns that down too.
			const before = await loads();

			await page.locator(TRIGGER).click();
			await expect(items).toHaveCount(4);
			await expect.poll(loads).toBeGreaterThan(before);
			await page.waitForTimeout(1500);
			await expect(items).toHaveCount(4);

			// Released, the rearm after the next click is let through and the
			// trigger scrolls on.
			await page.evaluate(() => {
				window.__hold = false;
			});
			await page.locator(TRIGGER).click();

			await expect
				.poll(
					async () => {
						await scrollToTrigger(page);

						return items.count();
					},
					{ timeout: 30000 }
				)
				.toBe(IMAGES_COUNT);
		});

		test('a click alone sends no load event', async ({
			page,
			requestUtils,
		}) => {
			await page.addInitScript(() => {
				window.__infiniteLoads = 0;

				document.addEventListener('vp-infinite-load', () => {
					window.__infiniteLoads += 1;
				});
			});
			await publish(
				requestUtils,
				page,
				'Paging - infinite click only',
				SPACER +
					getInfiniteLoop('e2e-paging-infinite-click', [INFINITE])
			);

			const items = page.locator(ITEM);

			// Far below the fold: a scripted click loads a page, and the
			// trigger it leaves out of view is never asked about.
			await page.locator(TRIGGER).evaluate((trigger) => trigger.click());
			await expect(items).toHaveCount(4);
			await page.waitForTimeout(1000);

			expect(await page.evaluate(() => window.__infiniteLoads)).toBe(0);
		});

		test('the threshold attribute sets how far ahead it looks', async ({
			page,
			requestUtils,
		}) => {
			await setInfiniteData(page, {
				'data-vp-infinite-threshold': 4000,
			});
			await publish(
				requestUtils,
				page,
				'Paging - infinite threshold',
				SPACER +
					getInfiniteLoop('e2e-paging-infinite-threshold', [INFINITE])
			);

			// The trigger sits 3000px down, inside the 4000px it looks ahead,
			// so pages load without a scroll.
			await expect
				.poll(() => page.locator(ITEM).count(), { timeout: 20000 })
				.toBeGreaterThan(2);
			expect(await page.evaluate(() => window.scrollY)).toBe(0);
		});
	});

	test('the end of the list shows once Load More reaches the last page', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Paging - end of list',
			getLoopMarkup({
				blockId: 'e2e-paging-end',
				images,
				perPage: 4,
				pagination: [getBlock('loop-pagination-trigger'), END_OF_LIST],
			})
		);

		const items = page.locator(ITEM);
		const end = page.locator(END);

		await expect(end).toHaveCount(1);
		await expect(end).toBeHidden();

		await page.locator(TRIGGER).click();
		await expect(items).toHaveCount(8);
		await expect(end).toBeHidden();

		await page.locator(TRIGGER).click();
		await expect(items).toHaveCount(IMAGES_COUNT);
		await expect(end).toBeVisible();
		await expect(end).toHaveText('That is all.');
		await expect(page.locator(TRIGGER)).toHaveCount(0);
	});

	test('Load More keeps a masonry reader where they are on the page', async ({
		page,
		requestUtils,
	}) => {
		// No spacer above, so a gallery that shrinks for a moment leaves the
		// page shorter than the screen and the browser scrolls it to the top.
		await publish(
			requestUtils,
			page,
			'Paging - masonry Load More scroll',
			getLoopMarkup({
				blockId: 'e2e-paging-masonry-scroll',
				images,
				perPage: 5,
				withImage: true,
				layout: {
					layoutType: 'masonry',
					layoutColumnsMode: 'manual',
					layoutColumnCount: 2,
				},
				pagination: [getBlock('loop-pagination-trigger')],
			})
		);

		await expect
			.poll(async () => isMasonryPlaced(await getLayout(page)), {
				timeout: 20000,
			})
			.toBe(true);

		// Every page, the last one too, where the button goes away and its
		// focus moves on to the first photo that arrived.
		for (const count of [10, IMAGES_COUNT]) {
			await page
				.locator(TRIGGER)
				.evaluate((trigger) =>
					trigger.scrollIntoView({ block: 'center' })
				);

			const before = await page.evaluate(() => {
				window.vpLowestScroll = window.scrollY;
				window.addEventListener('scroll', () => {
					window.vpLowestScroll = Math.min(
						window.vpLowestScroll,
						window.scrollY
					);
				});

				return window.scrollY;
			});

			expect(before).toBeGreaterThan(100);

			await page.locator(TRIGGER).click();
			await expect(page.locator(ITEM)).toHaveCount(count);
			await expect
				.poll(async () => isMasonryPlaced(await getLayout(page)), {
					timeout: 20000,
				})
				.toBe(true);

			const after = await page.evaluate(() => ({
				lowest: window.vpLowestScroll,
				scrollY: window.scrollY,
			}));

			expect(after.lowest).toBeGreaterThanOrEqual(before - 2);
			expect(after.scrollY).toBeGreaterThanOrEqual(before - 2);
			expect(after.scrollY).toBeLessThanOrEqual(before + 2);
		}
	});

	test.describe('Load More keeps a justified reader where they are', () => {
		// Laid out as one list, these shapes break into other rows than the
		// first twelve of them do on their own.
		const SHAPES = [
			'image-3840x2560.jpeg',
			'image-1920x1080.jpeg',
			'image-600x600.png',
			'image-800x600.png',
			'image-600x900.png',
		];
		const PATTERN = [0, 0, 1, 2, 3, 4];

		let shapes = [];

		/**
		 * Whether every item is in a row and none moved over two frames.
		 *
		 * @param {import('@playwright/test').Page} page - page under test.
		 * @return {Promise<boolean>} laid out and still.
		 */
		function isSteady(page) {
			return page.locator(LIST).evaluate(async (list) => {
				const read = () =>
					Array.from(list.children)
						.map((item) => {
							const { top, left, width } =
								item.getBoundingClientRect();

							return `${top},${left},${width}`;
						})
						.join(' ');
				const frame = () =>
					new Promise((resolve) =>
						window.requestAnimationFrame(resolve)
					);
				const first = read();

				await frame();
				await frame();

				return (
					first === read() &&
					Array.from(list.children).every((item) =>
						item.style.getPropertyValue('--re-justified-share')
					)
				);
			});
		}

		test.beforeAll(async ({ requestUtils }) => {
			shapes = await Promise.all(
				SHAPES.map((name) =>
					requestUtils.uploadMedia(getFixturePath(name))
				)
			);
		});

		test.afterAll(async ({ requestUtils }) => {
			await Promise.all(
				shapes.map(({ id }) =>
					requestUtils.rest({
						path: `/wp/v2/media/${id}`,
						method: 'DELETE',
						params: { force: true },
					})
				)
			);
		});

		for (const viewport of [
			{ width: 1440, height: 900 },
			{ width: 390, height: 844 },
		]) {
			test(`at ${viewport.width}px`, async ({ page, requestUtils }) => {
				await page.setViewportSize(viewport);
				await publish(
					requestUtils,
					page,
					`Paging - justified Load More ${viewport.width}`,
					getLoopMarkup({
						blockId: `e2e-paging-justified-scroll-${viewport.width}`,
						images: Array.from({ length: 40 }, (_, index) => ({
							id: shapes[PATTERN[index % PATTERN.length]].id,
							title: `Shape ${index + 1}`,
						})),
						perPage: 12,
						withImage: true,
						layout: { layoutType: 'justified' },
						pagination: [getBlock('loop-pagination-trigger')],
					})
				);

				await expect.poll(() => isSteady(page)).toBe(true);

				for (const count of [24, 36, 40]) {
					await page
						.locator(TRIGGER)
						.evaluate((trigger) =>
							trigger.scrollIntoView({ block: 'end' })
						);

					// Where every picture on the screen is. The last row is laid
					// out anew with the pictures that join it, so of that row
					// only its first picture keeps its place.
					const before = await page
						.locator(ITEM)
						.evaluateAll((items) => {
							const tops = items.map(
								(item) => item.getBoundingClientRect().top
							);
							const lastTop = tops[tops.length - 1];
							const lastRow = tops.findIndex(
								(top) => Math.abs(top - lastTop) < 1
							);

							return items
								.map((item, index) => {
									const { top, bottom } =
										item.getBoundingClientRect();

									return { index, top, bottom };
								})
								.filter(
									({ index, top, bottom }) =>
										index <= lastRow &&
										bottom > 0 &&
										top < window.innerHeight
								);
						});

					expect(before.length).toBeGreaterThan(1);

					await page.locator(TRIGGER).click();
					await expect(page.locator(ITEM)).toHaveCount(count);
					await expect.poll(() => isSteady(page)).toBe(true);

					const after = await page.locator(ITEM).evaluateAll(
						(items, indexes) =>
							indexes.map(
								(index) =>
									items[index].getBoundingClientRect().top
							),
						before.map(({ index }) => index)
					);

					const moved = before
						.map(({ index, top }, at) => ({
							index,
							by: Math.round(after[at] - top),
						}))
						.filter(({ by }) => Math.abs(by) > 2);

					expect(moved).toEqual([]);
				}
			});
		}
	});

	test('a failed eager image clears its loading backdrop', async ({
		page,
		requestUtils,
	}) => {
		let releaseImages;
		const held = new Promise((resolve) => {
			releaseImages = resolve;
		});
		await page.route('**/wp-content/uploads/**', async (route) => {
			await held;
			await route.abort();
		});

		const image = page.locator(`${ITEM} img[fetchpriority="high"]`);
		try {
			await publish(
				requestUtils,
				page,
				'Paging - failed eager image',
				getLoopMarkup({
					blockId: 'e2e-paging-failed-image',
					images,
					perPage: 1,
					withImage: true,
				}),
				'domcontentloaded'
			);
			await expect(image).toHaveAttribute('loading', 'eager');
			await expect(image).toHaveCSS(
				'background-color',
				'rgba(128, 128, 128, 0.14)'
			);
		} finally {
			releaseImages();
		}

		await expect(image).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
		await expect
			.poll(() =>
				image.evaluate((img) => img.complete && !img.naturalWidth)
			)
			.toBe(true);
	});

	test('a load more shows pending lazy images and drops their noscript copies', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Paging - no noscript copies',
			getLoopMarkup({
				blockId: 'e2e-paging-noscript',
				images,
				perPage: 4,
				// One column, so the items past the first row load lazily.
				layout: { layoutColumnsMode: 'manual', layoutColumnCount: 1 },
				withImage: true,
				pagination: [getBlock('loop-pagination-trigger')],
			})
		);

		// The page as served holds no-JavaScript copies of its lazy images.
		expect(await page.locator(`${LOOP} noscript`).count()).toBeGreaterThan(
			0
		);

		let releaseImages;
		const held = new Promise((resolve) => {
			releaseImages = resolve;
		});
		await page.route('**/wp-content/uploads/**', async (route) => {
			await held;
			await route.continue();
		});

		const picture = page.locator(ITEM).nth(5).locator('figure');
		const backdrop = () =>
			picture.evaluate(
				(node) =>
					window.getComputedStyle(node, '::before').backgroundColor
			);

		try {
			await page.locator(TRIGGER).click();
			await expect(page.locator(ITEM)).toHaveCount(8);
			await expect(page.locator(`${LOOP} noscript img`)).toHaveCount(0);
			await expect.poll(backdrop).toBe('rgba(128, 128, 128, 0.14)');
			await picture.scrollIntoViewIfNeeded();
		} finally {
			releaseImages();
		}

		await expect.poll(backdrop).toBe('rgba(0, 0, 0, 0)');
		await expect(picture.locator('img')).toHaveCSS('opacity', '1');
	});

	test.describe('Back after a Load More', () => {
		/**
		 * Publish a loop of two to a page, with a filter above it and a Load
		 * More under it, and read what its first page shows.
		 *
		 * @param {Object} requestUtils - REST utils.
		 * @param {Object} page         - Playwright page.
		 * @param {string} title        - page title.
		 * @param {string[]} pagination - serialized blocks of the pagination.
		 * @return {Promise<Object>} `{ titles, href }` of the first page.
		 */
		async function publishFiltered(
			requestUtils,
			page,
			title,
			pagination = [getBlock('loop-pagination-trigger')]
		) {
			await publish(
				requestUtils,
				page,
				title,
				getLoopMarkup({
					blockId: 'e2e-paging-back',
					images,
					perPage: 2,
					before: [getBlock('loop-filter')],
					pagination,
				})
			);

			await expect(page.locator(ITEM)).toHaveCount(2);

			return {
				titles: await getTitles(page),
				href: await page.locator(TRIGGER).first().getAttribute('href'),
			};
		}

		/**
		 * The loop shows exactly its first page again.
		 *
		 * @param {Object} page  - Playwright page.
		 * @param {Object} first - see `publishFiltered()`.
		 */
		async function expectFirstPage(page, first) {
			await expect
				.poll(() => getLoopParam(page.url(), 'filter'))
				.toBe(null);
			await expect(page.locator(ITEM)).toHaveCount(2);
			expect(await getTitles(page)).toEqual(first.titles);
			await expect(page.locator(TRIGGER)).toHaveCount(1);
			await expect(page.locator(TRIGGER)).toHaveAttribute(
				'href',
				first.href
			);
		}

		test('Load More, then a filter, then Back', async ({
			page,
			requestUtils,
		}) => {
			const first = await publishFiltered(
				requestUtils,
				page,
				'Paging - back after load more then filter'
			);

			await page.locator(TRIGGER).click();
			await expect(page.locator(ITEM)).toHaveCount(4);

			await page
				.locator('a.vp-block-loop-filter-item', { hasText: 'Odd' })
				.click();
			await expect
				.poll(() => getLoopParam(page.url(), 'filter'))
				.not.toBe(null);
			await expect(page.locator(ITEM)).toHaveCount(2);

			await page.goBack();

			await expectFirstPage(page, first);
		});

		test('two Load More to the last page, a filter, then Back', async ({
			page,
			requestUtils,
		}) => {
			const errors = [];

			page.on('pageerror', (error) => errors.push(error.message));

			const first = await publishFiltered(
				requestUtils,
				page,
				'Paging - back after the last page with two triggers',
				[
					getBlock('loop-pagination-trigger'),
					getBlock('loop-pagination-trigger'),
				]
			);

			for (let shown = 4; shown <= IMAGES_COUNT; shown += 2) {
				await page.locator(TRIGGER).first().click();
				await expect(page.locator(ITEM)).toHaveCount(shown);
			}

			await expect(page.locator(TRIGGER)).toHaveCount(0);

			await page
				.locator('a.vp-block-loop-filter-item', { hasText: 'Odd' })
				.click();
			await expect
				.poll(() => getLoopParam(page.url(), 'filter'))
				.not.toBe(null);

			await page.goBack();

			await expect
				.poll(() => getLoopParam(page.url(), 'filter'))
				.toBe(null);
			await expect(page.locator(ITEM)).toHaveCount(2);
			expect(await getTitles(page)).toEqual(first.titles);
			await expect(page.locator(TRIGGER)).toHaveCount(2);
			await expect(page.locator(TRIGGER).last()).toHaveAttribute(
				'href',
				first.href
			);
			expect(errors).toEqual([]);
		});

		test('a filter, then Load More, then Back', async ({
			page,
			requestUtils,
		}) => {
			const first = await publishFiltered(
				requestUtils,
				page,
				'Paging - back after filter then load more'
			);

			await page
				.locator('a.vp-block-loop-filter-item', { hasText: 'Odd' })
				.click();
			await expect
				.poll(() => getLoopParam(page.url(), 'filter'))
				.not.toBe(null);
			await expect(page.locator(TRIGGER)).toHaveCount(1);

			await page.locator(TRIGGER).click();
			await expect(page.locator(ITEM)).toHaveCount(4);

			await page.goBack();

			await expectFirstPage(page, first);
		});
	});

	test.describe('layout after a swap', () => {
		// Wide pictures on the first page and tall ones on the second. Boxes
		// left where the first page put them would then no longer fit what
		// they hold, so a layout that did not run again shows.
		const WIDE = ['image-800x600.png', 'image-1920x1080.jpeg'];
		const TALL = ['image-600x1920.jpeg', 'image-800x1200.webp'];

		let wide = [];
		let tall = [];
		let uploadedIds = [];

		test.beforeAll(async ({ requestUtils }) => {
			const upload = (names) =>
				Promise.all(
					names.map((name) =>
						requestUtils.uploadMedia(getFixturePath(name))
					)
				);

			wide = await upload(WIDE);
			tall = await upload(TALL);
			uploadedIds = [...wide, ...tall].map(({ id }) => id);
		});

		test.afterAll(async ({ requestUtils }) => {
			await Promise.all(
				uploadedIds.map((id) =>
					requestUtils.rest({
						path: `/wp/v2/media/${id}`,
						method: 'DELETE',
						params: { force: true },
					})
				)
			);
		});

		/**
		 * A page of wide pictures, then a page of tall ones.
		 *
		 * @param {number} perPage - items per page.
		 * @return {Array} images of the source.
		 */
		function getSwapImages(perPage) {
			return [wide, tall].flatMap((media, page) =>
				Array.from({ length: perPage }, (_, index) => ({
					id: media[index % media.length].id,
					title: `Swap ${page + 1}.${index + 1}`,
				}))
			);
		}

		/**
		 * Go to the second page by its number.
		 *
		 * @param {Object}   page   - Playwright page.
		 * @param {string[]} before - titles of the first page.
		 */
		async function goToSecondPage(page, before) {
			await page
				.locator(`${NUMBERS} a`)
				.filter({ hasText: '2' })
				.first()
				.click();

			await expect.poll(() => getLoopParam(page.url(), 'page')).toBe('2');
			await expect.poll(() => getTitles(page)).not.toEqual(before);
		}

		test('masonry places the items of the new page apart', async ({
			page,
			requestUtils,
		}) => {
			await publish(
				requestUtils,
				page,
				'Paging - masonry swap',
				getLoopMarkup({
					blockId: 'e2e-paging-masonry',
					images: getSwapImages(4),
					perPage: 4,
					withImage: true,
					layout: {
						layoutType: 'masonry',
						layoutColumnsMode: 'manual',
						layoutColumnCount: 2,
					},
					pagination: [getBlock('loop-pagination-numbers')],
				})
			);

			await expect
				.poll(async () => isMasonryPlaced(await getLayout(page)), {
					timeout: 20000,
				})
				.toBe(true);

			await goToSecondPage(page, await getTitles(page));

			await expect
				.poll(async () => isMasonryPlaced(await getLayout(page)), {
					timeout: 20000,
				})
				.toBe(true);
		});

		test('justified fills the rows of the new page', async ({
			page,
			requestUtils,
		}) => {
			await publish(
				requestUtils,
				page,
				'Paging - justified swap',
				getLoopMarkup({
					blockId: 'e2e-paging-justified',
					images: getSwapImages(8),
					perPage: 8,
					withImage: true,
					layout: {
						layoutType: 'justified',
						justifiedRowHeight: 400,
						style: { spacing: { blockGap: '10px' } },
					},
					pagination: [getBlock('loop-pagination-numbers')],
				})
			);

			await expect
				.poll(async () => isJustifiedPlaced(await getLayout(page)), {
					timeout: 20000,
				})
				.toBe(true);

			await goToSecondPage(page, await getTitles(page));

			await expect
				.poll(async () => isJustifiedPlaced(await getLayout(page)), {
					timeout: 20000,
				})
				.toBe(true);
		});
	});

	test.describe('a click with a modifier', () => {
		/**
		 * Publish a loop with page numbers and a Load More.
		 *
		 * @param {Object} requestUtils - REST utils.
		 * @param {Object} page         - Playwright page.
		 * @param {string} title        - page title.
		 * @return {Promise} settles once the page is open.
		 */
		function publishPaged(requestUtils, page, title) {
			return publish(
				requestUtils,
				page,
				title,
				getLoopMarkup({
					blockId: 'e2e-paging-modifier',
					images,
					perPage: 2,
					pagination: [
						getBlock('loop-pagination-numbers'),
						getBlock('loop-pagination-trigger'),
					],
				})
			);
		}

		/**
		 * Click with the platform's new tab modifier and return the tab.
		 *
		 * @param {Object} page    - Playwright page.
		 * @param {Object} control - locator of the control.
		 * @return {Promise<Object>} page that opened.
		 */
		async function clickIntoNewTab(page, control) {
			const opened = page.context().waitForEvent('page');

			await control.click({ modifiers: ['ControlOrMeta'] });

			const tab = await opened;

			// The tab opens blank and is sent to the address after.
			await tab.waitForURL(
				(url) => '2' === getLoopParam(url.href, 'page')
			);

			return tab;
		}

		test('a page link opens in a new tab and leaves the loop alone', async ({
			page,
			requestUtils,
		}) => {
			// A page fetched ahead on hover is allowed, Pro turns that on, so
			// only the loop itself is watched.
			await publishPaged(
				requestUtils,
				page,
				'Paging - modifier on a page link'
			);
			const url = page.url();
			const titles = await getTitles(page);

			const tab = await clickIntoNewTab(
				page,
				page.locator(`${NUMBERS} a`).filter({ hasText: '2' }).first()
			);

			await tab.close();

			expect(page.url()).toBe(url);
			expect(await getTitles(page)).toEqual(titles);
		});

		test('Load More opens its page in a new tab and appends nothing', async ({
			page,
			requestUtils,
		}) => {
			await publishPaged(
				requestUtils,
				page,
				'Paging - modifier on load more'
			);
			const href = await page.locator(TRIGGER).getAttribute('href');

			const tab = await clickIntoNewTab(page, page.locator(TRIGGER));

			await tab.close();

			await expect(page.locator(ITEM)).toHaveCount(2);
			await expect(page.locator(TRIGGER)).toHaveAttribute('href', href);
		});
	});

	test.describe('loading state', () => {
		/**
		 * Hold the requests the page makes for the second page of the loop.
		 *
		 * @param {Object} page - Playwright page.
		 * @return {Promise<Object>} `{ requested, release }`: a promise of the
		 *                           first held request, and the release.
		 */
		async function holdSecondPage(page) {
			let release;
			const held = new Promise((resolve) => {
				release = resolve;
			});
			const requested = page.waitForRequest(
				(request) =>
					'fetch' === request.resourceType() &&
					'2' === getLoopParam(request.url(), 'page')
			);

			await page.route(
				(url) => '2' === getLoopParam(url.href, 'page'),
				async (route) => {
					if ('fetch' !== route.request().resourceType()) {
						return route.fallback();
					}

					await held;

					return route.fallback();
				}
			);

			return { requested, release };
		}

		test('Load More marks the loop busy and announces the items', async ({
			page,
			requestUtils,
		}) => {
			await publish(
				requestUtils,
				page,
				'Paging - loading load more',
				getLoopMarkup({
					blockId: 'e2e-paging-loading-more',
					images,
					perPage: 2,
					pagination: [getBlock('loop-pagination-trigger')],
				})
			);

			const { requested, release } = await holdSecondPage(page);

			await page.locator(TRIGGER).click();
			await requested;

			await expect(page.locator(LOOP)).toHaveClass(/\bvp-is-loading\b/);
			await expect(page.locator(LIST)).toHaveAttribute(
				'aria-busy',
				'true'
			);
			await expect(page.locator(LIVE_REGION)).toHaveText('');

			release();

			await expect(page.locator(ITEM)).toHaveCount(4);
			await expect(page.locator(LOOP)).not.toHaveClass(
				/\bvp-is-loading\b/
			);
			await expect(page.locator(LIST)).not.toHaveAttribute(
				'aria-busy',
				'true'
			);
			await expect(page.locator(LIVE_REGION)).toHaveText(
				'Gallery items updated.'
			);
		});

		test('a page link marks the loop busy until the page is swapped in', async ({
			page,
			requestUtils,
		}) => {
			await publish(
				requestUtils,
				page,
				'Paging - loading page link',
				getLoopMarkup({
					blockId: 'e2e-paging-loading-link',
					images,
					perPage: 2,
					pagination: [getBlock('loop-pagination-numbers')],
				})
			);

			const before = await getTitles(page);
			const { requested, release } = await holdSecondPage(page);

			await page
				.locator(`${NUMBERS} a`)
				.filter({ hasText: '2' })
				.first()
				.click();
			await requested;

			await expect(page.locator(LOOP)).toHaveClass(/\bvp-is-loading\b/);
			await expect(page.locator(LIST)).toHaveAttribute(
				'aria-busy',
				'true'
			);

			release();

			await expect.poll(() => getLoopParam(page.url(), 'page')).toBe('2');
			await expect.poll(() => getTitles(page)).not.toEqual(before);
			await expect(page.locator(LOOP)).not.toHaveClass(
				/\bvp-is-loading\b/
			);
			await expect(page.locator(LIST)).not.toHaveAttribute(
				'aria-busy',
				'true'
			);
		});
	});

	test('a Load More a script pressed stays on the page when its page fails', async ({
		page,
		requestUtils,
	}) => {
		const url = await publish(
			requestUtils,
			page,
			'Paging - scripted load more fails',
			getLoopMarkup({
				blockId: 'e2e-paging-scripted',
				images,
				perPage: 2,
				pagination: [getBlock('loop-pagination-trigger')],
			})
		);
		const first = await getTitles(page);
		const isSecondPage = (address) =>
			'2' === getLoopParam(address.href, 'page');
		const fail = (route) =>
			'fetch' === route.request().resourceType()
				? route.fulfill({ status: 500, body: '' })
				: route.fallback();

		await page.route(isSecondPage, fail);

		const failed = page.waitForResponse(
			(response) =>
				500 === response.status() &&
				'2' === getLoopParam(response.url(), 'page')
		);

		// The way the lightbox of Pro asks for the slides of the next page.
		await page.locator(TRIGGER).evaluate((trigger) => trigger.click());
		await failed;
		await expect(page.locator(LOOP)).not.toHaveClass(/\bvp-is-loading\b/);

		await page.unroute(isSecondPage, fail);

		// Still the page it was, with a trigger that works.
		await page.locator(TRIGGER).click();
		await expect(page.locator(ITEM)).toHaveCount(4);
		expect(page.url()).toBe(url);
		expect((await getTitles(page)).slice(0, 2)).toEqual(first);
	});
});
