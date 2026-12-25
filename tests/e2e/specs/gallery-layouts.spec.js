/**
 * Gallery Item Template: the layouts that are more than a grid.
 *
 * Tiles, justified and carousel are asserted against the rendered page, and
 * mostly against geometry - a layout is what the boxes ended up doing, and no
 * attribute or class proves that on its own.
 *
 * Pages are published straight through REST rather than built in the editor:
 * every test here is about the front end, and one of them runs with JavaScript
 * switched off, where the editor could not have built anything.
 */

import { getEditorCanvas } from '../utils/editor-canvas';
import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { openPublishedPage } from '../utils/open-published-page';
import { getPluginSlug } from '../utils/plugin-slug';

const LIST = 'ul.wp-block-visual-portfolio-item-template';
const ITEM = '.wp-block-visual-portfolio-item-template__item';
// What a carousel is steered with is a set of blocks beside the gallery rather
// than markup inside it, so the loop is the box everything about a running
// carousel is published on - and the box a control is looked for in.
const CAROUSEL = '.vp-block-loop';
const NAV = '.vp-block-loop-carousel-nav';
const FRAME = '.wp-block-visual-portfolio-item-template__carousel-frame';
const DOT = '.vp-block-loop-carousel-dot';
const PREV_ARROW = '.vp-block-loop-carousel-previous';
const NEXT_ARROW = '.vp-block-loop-carousel-next';
const LOAD_MORE = '.vp-block-loop-pagination-trigger';

const IMAGES_COUNT = 6;

// Two columns, then a tile twice as wide and twice as tall, then two more - the
// shape that proves spans, packing and the repeat of the pattern at once.
const TILES = '3|1,1|2,1|1,1|2,0.5|1,1|';

/**
 * Block markup of a loop around an item template.
 *
 * @param {Object} options            - loop options.
 * @param {string} options.blockId    - id the loop resolves its query with.
 * @param {Array}  options.images     - images of the source.
 * @param {Object} options.layout     - item template attributes.
 * @param {number} [options.perPage]  - items per page.
 * @param {Array}  [options.controls] - inner blocks of the pagination block.
 * @param {Array}  [options.carousel] - carousel controls, `name` or `[name, attributes]`.
 * @param {string} [options.loopBlocks] - additional blocks next to the item template.
 * @param {boolean} [options.carouselOverlay] - put the controls inside the item template, over the slides.
 * @param {number} [options.queryId]  - id the URL parameters of the loop are named after.
 * @return {string} serialized blocks.
 */
function getLoopMarkup({
	blockId,
	images,
	layout,
	perPage = IMAGES_COUNT,
	controls = [],
	carousel = [],
	loopBlocks = '',
	carouselOverlay = false,
	queryId = 1,
	itemBlocks = '',
}) {
	const loop = {
		block_id: blockId,
		queryId,
		queryType: 'images',
		baseQuery: { perPage, maxPages: 0 },
		imagesQuery: { images },
	};

	const pagination = controls.length
		? `<!-- wp:visual-portfolio/loop-pagination -->${controls
				.map((name) => `<!-- wp:visual-portfolio/${name} /-->`)
				.join('')}<!-- /wp:visual-portfolio/loop-pagination -->`
		: '';

	// The controls of a carousel are blocks of their own, and this row is only
	// the usual place to keep them: beside the item template they sit below
	// the gallery, and inside it they are laid over the slides.
	const carouselNav = carousel.length
		? `<!-- wp:visual-portfolio/loop-carousel-nav -->${carousel
				.map((control) => {
					const [name, attributes] = Array.isArray(control)
						? control
						: [control, null];

					return attributes
						? `<!-- wp:visual-portfolio/${name} ${JSON.stringify(attributes)} /-->`
						: `<!-- wp:visual-portfolio/${name} /-->`;
				})
				.join('')}<!-- /wp:visual-portfolio/loop-carousel-nav -->`
		: '';

	return [
		`<!-- wp:visual-portfolio/loop ${JSON.stringify(loop)} -->`,
		'<div class="wp-block-visual-portfolio-loop vp-block-loop">',
		`<!-- wp:visual-portfolio/item-template ${JSON.stringify(layout)} -->`,
		// No aspect ratio on the image: justified measures the proportions of
		// the file, and an image forced into a square would be laid out to one
		// shape and drawn in another.
		'<!-- wp:visual-portfolio/item-image {"clickAction":"url"} /-->',
		itemBlocks,
		carouselOverlay ? carouselNav : '',
		'<!-- /wp:visual-portfolio/item-template -->',
		carouselOverlay ? '' : carouselNav,
		loopBlocks,
		pagination,
		'</div>',
		'<!-- /wp:visual-portfolio/loop -->',
	].join('');
}

/**
 * Geometry of the items of a list.
 *
 * @param {import('@playwright/test').Page} page - page under test.
 * @return {Promise<Array>} `{ x, y, width, height, position }` per item.
 */
function getItemBoxes(page) {
	return page.locator(`${LIST} > ${ITEM}`).evaluateAll((nodes) =>
		nodes.map((node) => {
			const rect = node.getBoundingClientRect();
			const list = node.parentElement.getBoundingClientRect();

			return {
				x: Math.round(rect.x - list.x),
				y: Math.round(rect.y - list.y),
				width: Math.round(rect.width),
				height: Math.round(rect.height),
				position: window.getComputedStyle(node).position,

				// The box the layout gave the item, before any transform an
				// effect paints it with.
				layoutWidth: node.offsetWidth,
			};
		})
	);
}

/**
 * Read the slide drawn nearest the leading edge, including across the seam.
 *
 * @param {import('@playwright/test').Locator} list The carousel.
 * @return {Promise<number>} Index of the slide.
 */
function getRestingSlide(list) {
	return list
		.locator(':scope > .wp-block-visual-portfolio-item-template__item')
		.evaluateAll((items) => {
			const start = items[0].parentElement.getBoundingClientRect().left;
			const distances = items.map((item) =>
				Math.abs(item.getBoundingClientRect().left - start)
			);

			return distances.indexOf(Math.min(...distances));
		});
}

/**
 * Wait until a carousel has come to rest.
 *
 * A scroll asked for while the browser is running one of its own - the snap it
 * runs after an arrow key, the glide it gives a smooth scroll - leaves the
 * carousel a few pixels short of wherever it was sent, so a test that presses
 * something while one is still settling reads a position nobody asked for.
 *
 * @param {import('@playwright/test').Locator} list - the carousel.
 */
async function settle(list) {
	let before = null;

	await expect
		.poll(
			async () => {
				const now = await list.evaluate((node) =>
					Math.round(node.scrollLeft)
				);
				const still = now === before;

				before = now;

				return still;
			},
			{ timeout: 10000 }
		)
		.toBe(true);
}

test.describe('Gallery Item Template layouts', () => {
	// Among the longest files. No test here needs another, so they can be split.
	test.describe.configure({ mode: 'parallel' });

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

		// Justified reads the proportions of the images, so the layouts need
		// real ones rather than whatever a previous spec left behind.
		while (images.length < IMAGES_COUNT) {
			const uploaded = await requestUtils.uploadMedia(
				getFixturePath('image-800x600.png')
			);

			images.push({ id: uploaded.id });
		}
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

		// The next run takes the newest images as its own, and these would
		// give it slides of four shapes.
		await Promise.all(
			shapedImages.map(({ id }) =>
				requestUtils.rest({
					path: `/wp/v2/media/${id}`,
					method: 'DELETE',
					params: { force: true },
				})
			)
		);

		shapedImages.length = 0;
	});

	/**
	 * Publish a page holding one loop and open it.
	 *
	 * @param {Object} requestUtils - REST utils.
	 * @param {Object} page         - Playwright page.
	 * @param {Object} options      - see `getLoopMarkup()`, plus a title.
	 * @return {Promise<string>} URL of the published page.
	 */
	async function publishLoop(requestUtils, page, options) {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: options.title,
				status: 'publish',
				content: getLoopMarkup(options),
			},
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil: 'domcontentloaded' });

		return created.link;
	}

	/**
	 * Publish a page holding several loops and open it.
	 *
	 * @param {Object} requestUtils - REST utils.
	 * @param {Object} page         - Playwright page.
	 * @param {string} title        - title of the page.
	 * @param {Array}  loops        - one options object per loop, see `getLoopMarkup()`.
	 * @return {Promise<string>} URL of the published page.
	 */
	async function publishLoops(requestUtils, page, title, loops) {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title,
				status: 'publish',
				content: loops.map(getLoopMarkup).join(''),
			},
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil: 'domcontentloaded' });

		return created.link;
	}

	test('the blocks of an item are a block gap apart', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - item block gap',
			blockId: 'e2e-item-block-gap',
			images: images.map((image) => ({ ...image, title: 'Item title' })),
			layout: { layoutType: 'grid' },
			itemBlocks: '<!-- wp:visual-portfolio/item-title /-->',
		});

		const item = page.locator(ITEM).first();
		const [image, title, gap] = await Promise.all([
			item.locator('.wp-block-visual-portfolio-item-image').boundingBox(),
			item.locator('.wp-block-visual-portfolio-item-title').boundingBox(),
			// The theme may write the gap in any unit; a box of that height
			// says what it comes to.
			page.evaluate(() => {
				const probe = document.createElement('div');

				probe.style.height = 'var(--wp--style--block-gap)';
				document.body.append(probe);

				const height = probe.getBoundingClientRect().height;

				probe.remove();

				return height;
			}),
		]);

		expect(gap).toBeGreaterThan(0);
		expect(title.y - (image.y + image.height)).toBeCloseTo(gap, 0);
	});

	test('thumbnails stay in the middle of a centred row', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - centred thumbnails',
			blockId: 'e2e-thumbnails-centred',
			images,
			layout: { layoutType: 'carousel' },
			carousel: ['loop-carousel-thumbnails'],
		});

		const row = page.locator(NAV);
		const strip = page.locator('.vp-block-loop-carousel-thumbnails');

		// The library the strip is handed to is what stretched it to the row.
		await expect(strip).toHaveClass(/\bre-carousel\b/);

		const [rowBox, stripBox] = await Promise.all([
			row.boundingBox(),
			strip.boundingBox(),
		]);

		expect(stripBox.width).toBeLessThan(rowBox.width);
		expect(stripBox.x + stripBox.width / 2).toBeCloseTo(
			rowBox.x + rowBox.width / 2,
			0
		);
	});

	test('tiles places every item the way the notation describes it', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - tiles',
			blockId: 'e2e-tiles',
			images,
			layout: {
				layoutType: 'tiles',
				layoutTiles: TILES,
				style: { spacing: { blockGap: '0px' } },
			},
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-layout-tiles/);
		// The rules are scoped by a class derived from the pattern, so two
		// galleries describing the same tiles share one rule set.
		await expect(list).toHaveClass(/vp-tiles-[0-9a-f]{10}/);

		const boxes = await getItemBoxes(page);
		const unit = boxes[0].width;

		// A zero gap makes every number a whole multiple of a column, so the
		// notation can be read straight off the geometry.
		expect(boxes).toHaveLength(IMAGES_COUNT);
		expect(boxes[0]).toMatchObject({ x: 0, y: 0 });
		expect(boxes[0].height).toBeCloseTo(unit, -1);

		// `2,1` - two columns wide and, being twice as wide, twice as tall.
		expect(boxes[1].width).toBeCloseTo(unit * 2, -1);
		expect(boxes[1].height).toBeCloseTo(unit * 2, -1);
		expect(boxes[1].y).toBe(0);

		// The third tile falls into the hole the first one left rather than
		// starting a row of its own.
		expect(boxes[2].x).toBe(0);
		expect(boxes[2].y).toBeCloseTo(unit, -1);

		// `2,0.5` - two columns wide and half of that tall.
		expect(boxes[3].width).toBeCloseTo(unit * 2, -1);
		expect(boxes[3].height).toBeCloseTo(unit, -1);
	});

	test('tiles collapse to one column on a phone', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - tiles narrow',
			blockId: 'e2e-tiles-narrow',
			images,
			layout: {
				layoutType: 'tiles',
				layoutTiles: TILES,
				style: { spacing: { blockGap: '0px' } },
			},
		});

		await page.setViewportSize({ width: 390, height: 900 });

		const columns = await page
			.locator(LIST)
			.evaluate((node) =>
				window
					.getComputedStyle(node)
					.getPropertyValue('--vp-layout-current-columns')
					.trim()
			);

		// The notation names three columns, and this test used to hold it to
		// three at every width. The legacy gallery stacked its tiles instead,
		// and three columns on a phone is three thumbnails a hundred pixels
		// wide, so the count now follows the screen like every other layout.
		expect(columns).toBe('1');

		const boxes = await getItemBoxes(page);

		// A tile wider than the grid is capped at the grid, so the one that
		// spans two of three columns is no wider than the one that spans one.
		expect(boxes[1].width).toBeCloseTo(boxes[0].width, -1);
	});

	test('justified lays the items into rows, and again after a load more', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - justified',
			blockId: 'e2e-justified',
			images,
			perPage: 3,
			layout: {
				layoutType: 'justified',
				justifiedRowHeight: 200,
				style: { spacing: { blockGap: '10px' } },
			},
			controls: ['loop-pagination-trigger'],
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-layout-justified/);
		// Written by the layout library once its script chose the breaks; the
		// stylesheet alone already draws rows before that.
		await expect(list).toHaveAttribute('data-re-justified', 'start');

		// Every full row ends at the right edge of the list, and its pictures
		// share one height - before and after the script picked the breaks.
		const isFilled = async () => {
			const boxes = await getItemBoxes(page);
			const width = await list.evaluate((node) => node.clientWidth);
			const rows = [];

			boxes.forEach((item) => {
				const row = rows.find((current) => current.y === item.y);

				if (row) {
					row.items.push(item);
				} else {
					rows.push({ y: item.y, items: [item] });
				}
			});

			return (
				rows.length > 0 &&
				rows.slice(0, -1).every(({ items: rowItems }) => {
					const right = Math.max(
						...rowItems.map((item) => item.x + item.width)
					);

					return (
						rowItems.length > 1 &&
						Math.abs(right - width) < 2 &&
						rowItems.every(
							(item) =>
								Math.abs(item.height - rowItems[0].height) < 2
						)
					);
				})
			);
		};

		await expect.poll(isFilled, { timeout: 20000 }).toBe(true);

		const rows = await getItemBoxes(page);

		// Every item of a row shares its height, and the row is near the height
		// that was asked for - never exactly, that is what justifying means.
		const firstRow = rows.filter((item) => item.y === rows[0].y);

		expect(firstRow.length).toBeGreaterThan(1);
		firstRow.forEach((item) => {
			// Row heights are fractional - a pixel of rounding between
			// neighbours is the library being exact, not being wrong.
			expect(Math.abs(item.height - firstRow[0].height)).toBeLessThan(2);
		});
		expect(firstRow[0].height).toBeGreaterThan(100);
		expect(firstRow[0].height).toBeLessThan(400);

		await page.locator(LOAD_MORE).click();
		await expect(page.locator(`${LIST} > ${ITEM}`)).toHaveCount(
			IMAGES_COUNT
		);

		// The appended items are laid out too: the list watches itself, because
		// the append is made by the loop store, which knows nothing about it.
		await expect.poll(isFilled, { timeout: 20000 }).toBe(true);
	});

	test.describe('Justified last row', () => {
		const rowImages = [];

		test.beforeAll(async ({ requestUtils }) => {
			for (const fixture of [
				'image-600x600.png',
				'image-800x600.png',
				'image-800x600.png',
				'image-800x600.png',
				'image-1200x600.png',
				'image-800x600.png',
			]) {
				const { id } = await requestUtils.uploadMedia(
					getFixturePath(fixture)
				);

				rowImages.push({ id });
			}
		});

		test.afterAll(async ({ requestUtils }) => {
			await Promise.all(
				rowImages.splice(0).map(({ id }) =>
					requestUtils.rest({
						path: `/wp/v2/media/${id}`,
						method: 'DELETE',
						params: { force: true },
					})
				)
			);
		});

		// 800px wide, a 10px gap and a 200px row: the first three pictures make a
		// full row, and the two left over fit the target height, so they are the
		// last row, which is not full.
		[
			{ lastRow: 'left', edge: 'left' },
			{ lastRow: 'right', edge: 'right' },
			{ lastRow: 'center', edge: 'center' },
			{ lastRow: 'justify', edge: 'justify' },
			{ lastRow: 'left', edge: 'left', dir: 'rtl' },
			{ lastRow: 'hide', visible: 3 },
			{ lastRow: 'left', maxRows: 1, count: 6, visible: 3 },
		].forEach(({ lastRow, edge, dir, visible, maxRows = 0, count = 5 }) => {
			test(`justified lays the last row out as ${lastRow}${dir ? ` in ${dir}` : ''}${maxRows ? ` with ${maxRows} row` : ''}`, async ({
				page,
				requestUtils,
			}) => {
				const created = await requestUtils.rest({
					path: '/wp/v2/pages',
					method: 'POST',
					data: {
						title: `Layouts - justified last row ${lastRow}`,
						status: 'publish',
						content: `<div dir="${dir || 'ltr'}" style="width:min(800px, calc(100vw - 10px));max-width:none">${getLoopMarkup(
							{
								blockId: `e2e-justified-${lastRow}-${dir || 'ltr'}-${maxRows}`,
								images: rowImages.slice(0, count),
								perPage: count,
								layout: {
									layoutType: 'justified',
									justifiedRowHeight: 200,
									justifiedLastRow: lastRow,
									justifiedMaxRowsCount: maxRows,
									style: { spacing: { blockGap: '10px' } },
								},
							}
						)}</div>`,
					},
				});

				pageIds.push(created.id);
				await page.goto(created.link);

				const list = page.locator(LIST);

				await expect(list).toHaveAttribute('data-re-justified', /.+/);

				if (visible) {
					const shown = (await getItemBoxes(page)).filter(
						(item) => item.width > 0
					);

					expect(shown).toHaveLength(visible);
					expect(new Set(shown.map((item) => item.y)).size).toBe(1);

					return;
				}

				const responsive =
					'justify' === edge || ('left' === edge && !dir);

				for (const width of responsive ? [800, 440] : [800]) {
					if (440 === width) {
						await page.setViewportSize({ width: 450, height: 700 });
					}

					await expect(async () => {
						expect(
							await list.evaluate((node) => node.clientWidth)
						).toBe(width);

						const shown = (await getItemBoxes(page)).filter(
							(item) => item.width > 0
						);
						const rows = [
							...new Set(shown.map((item) => item.y)),
						].map((y) => shown.filter((item) => item.y === y));

						expect(rows.map((row) => row.length)).toEqual(
							800 === width ? [3, 2] : [2, 2, 1]
						);

						for (const [index, row] of rows.entries()) {
							const left = Math.min(...row.map((item) => item.x));
							const right =
								width -
								Math.max(
									...row.map((item) => item.x + item.width)
								);

							if (index < rows.length - 1 || 'justify' === edge) {
								expect(Math.abs(left)).toBeLessThan(2);
								expect(Math.abs(right)).toBeLessThan(2);
							} else {
								expect(left + right).toBeGreaterThan(20);

								if ('left' === edge) {
									expect(left).toBeLessThan(2);
								} else if ('right' === edge) {
									expect(right).toBeLessThan(2);
								} else {
									expect(Math.abs(left - right)).toBeLessThan(
										2
									);
								}
							}
						}
					}).toPass({ timeout: 5000 });
				}
			});
		});
	});

	test('the editor previews and saves the justified last row setting', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({
			title: 'Layouts - editor justified last row',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: { queryType: 'images', imagesQuery: { images } },
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: { layoutType: 'justified' },
					innerBlocks: [{ name: 'visual-portfolio/item-image' }],
				},
			],
		});

		const canvas = getEditorCanvas(page, editor);
		const list = canvas.locator(LIST);

		await editor.selectBlocks(
			canvas.locator('[data-type="visual-portfolio/item-template"]')
		);
		await editor.openDocumentSettingsSidebar();
		await page.getByRole('button', { name: 'Justified options' }).click();
		await page
			.getByRole('menuitemcheckbox', {
				name: /^(Show Last row|Last row, show)$/,
			})
			.click();
		await page.keyboard.press('Escape');

		const lastRow = page.getByRole('combobox', {
			name: 'Last row',
			exact: true,
		});

		await expect(lastRow).toHaveValue('left');
		await expect(list).toHaveAttribute('data-re-justified', 'start');
		await lastRow.selectOption({ label: 'Justify' });
		await expect(list).toHaveAttribute('data-re-justified', 'justify');

		await editor.publishPost();
		const frontend = await openPublishedPage(page);

		await expect(frontend.locator(LIST)).toHaveAttribute(
			'data-re-justified',
			'justify'
		);
	});

	test('a layout with no columns or pattern shows no Settings panel', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({
			title: 'Layouts - no empty Settings panel',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: { queryType: 'images', imagesQuery: { images } },
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: { layoutType: 'grid' },
					innerBlocks: [{ name: 'visual-portfolio/item-image' }],
				},
			],
		});

		const canvas = getEditorCanvas(page, editor);
		const settings = page.locator('.components-tools-panel', {
			has: page.getByRole('heading', { name: 'Settings', exact: true }),
		});

		await editor.selectBlocks(
			canvas.locator('[data-type="visual-portfolio/item-template"]')
		);
		await editor.openDocumentSettingsSidebar();

		await expect(settings).toHaveCount(1);

		await page.evaluate(() => {
			const { getSelectedBlockClientId } =
				window.wp.data.select('core/block-editor');

			window.wp.data
				.dispatch('core/block-editor')
				.updateBlockAttributes(getSelectedBlockClientId(), {
					layoutType: 'justified',
				});
		});

		await expect(
			page.locator('.components-tools-panel', {
				has: page.getByRole('heading', {
					name: 'Justified',
					exact: true,
				}),
			})
		).toBeVisible();
		await expect(settings).toHaveCount(0);
	});

	test('masonry that fills the available space packs its columns', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - masonry auto fit',
			blockId: 'e2e-masonry-auto-fit',
			images,
			layout: {
				layoutType: 'masonry',
				layoutColumnsMode: 'auto',
				layoutMinimumColumnWidth: '12rem',
				layoutColumnCount: 3,
				layoutAutoFit: true,
				style: { spacing: { blockGap: '20px' } },
			},
		});

		const list = page.locator(LIST);

		await expect(
			page.locator('link[href*="/item-template/carousel.css"]')
		).toHaveCount(0);
		await expect(
			page.locator('script[src*="/item-template/view.js"]')
		).toHaveCount(0);

		// Where the engine has no Grid Lanes, the library's script packs them.
		if (
			!(await list.evaluate(() => CSS.supports('display', 'grid-lanes')))
		) {
			await expect(list).toHaveAttribute('data-re-masonry', '');
		}

		// Each item sits a row gap under the one above it in its column. An
		// item measured across the whole width before it was placed would sit
		// hundreds of pixels lower.
		await expect
			.poll(
				() =>
					list.evaluate((node) => {
						const box = node.getBoundingClientRect();
						const gap = parseFloat(getComputedStyle(node).rowGap);
						const columns = new Map();

						Array.from(node.children).forEach((item) => {
							const rect = item.getBoundingClientRect();
							const x = Math.round(rect.x - box.x);

							columns.set(x, [
								...(columns.get(x) || []),
								{ y: rect.y - box.y, height: rect.height },
							]);
						});

						return (
							columns.size > 1 &&
							[...columns.values()].every((column) =>
								column
									.sort((a, b) => a.y - b.y)
									.every((item, index) =>
										0 === index
											? Math.abs(item.y) < 2
											: Math.abs(
													item.y -
														(column[index - 1].y +
															column[index - 1]
																.height +
															gap)
												) < 2
									)
							)
						);
					}),
				{ timeout: 20000 }
			)
			.toBe(true);
	});

	// Pictures of four shapes: rows of one shape would hide a picture box that
	// ignores the proportion it was laid out with.
	const shapedImages = [];

	test('justified paints the settled opening row before its module loads', async ({
		page,
		requestUtils,
	}) => {
		const url = await publishLoop(requestUtils, page, {
			title: 'Layouts - justified first paint',
			blockId: 'e2e-justified-first-paint',
			images: await getShapedImages(requestUtils),
			layout: {
				layoutType: 'justified',
				justifiedRowHeight: 460,
				style: { spacing: { blockGap: '10px' } },
			},
		});

		let loadLayout;
		const pending = new Promise((resolve) => {
			loadLayout = resolve;
		});
		await page.route('**/item-template/layouts-view.js*', async (route) => {
			await pending;
			await route.continue();
		});
		try {
			await page.reload({ waitUntil: 'commit' });
			const list = page.locator(LIST);
			await expect(list).toBeVisible();
			await page.evaluate(() => new Promise(requestAnimationFrame));
			const before = await getItemBoxes(page);
			expect(before[0].y).toBe(before[1].y);

			loadLayout();
			await page.waitForLoadState('domcontentloaded');
			await expect(page).toHaveURL(url);
			const after = await getItemBoxes(page);
			expect(after).toEqual(before);
		} finally {
			loadLayout();
		}
	});

	test('a justified gallery keeps its rows when the gallery beside it changes page', async ({
		page,
		requestUtils,
	}) => {
		await publishLoops(
			requestUtils,
			page,
			'Layouts - justified beside justified',
			[
				{
					blockId: 'e2e-justified-paged',
					queryId: 1,
					images,
					perPage: 3,
					layout: { layoutType: 'justified' },
					controls: ['loop-pagination-numbers'],
				},
				{
					blockId: 'e2e-justified-one-row',
					queryId: 2,
					images,
					layout: {
						layoutType: 'justified',
						justifiedRowHeight: 300,
						justifiedMaxRowsCount: 1,
					},
				},
			]
		);

		const shown = page
			.locator(LIST)
			.nth(1)
			.locator(ITEM)
			.filter({ visible: true });

		await page.waitForLoadState('load');
		const count = await shown.count();
		expect(count).toBeLessThan(IMAGES_COUNT);

		await page
			.locator('.vp-block-loop-pagination-numbers a')
			.filter({ hasText: '2' })
			.first()
			.click();
		await expect(page).toHaveURL(/vp-\d+-page=2/);
		await expect(page.locator(LIST).first()).toHaveAttribute(
			'aria-busy',
			'false'
		);
		await expect(shown).toHaveCount(count);

		await page.goBack();
		await expect(page).not.toHaveURL(/vp-\d+-page=2/);
		await expect(shown).toHaveCount(count);
	});

	test('a justified gallery and a carousel work on the same page', async ({
		page,
		requestUtils,
	}) => {
		await publishLoops(requestUtils, page, 'Layouts - mixed', [
			{
				blockId: 'e2e-mixed-rows',
				images,
				layout: { layoutType: 'justified' },
			},
			{
				blockId: 'e2e-mixed-carousel',
				queryId: 2,
				images,
				layout: {
					layoutType: 'carousel',
					layoutColumnsMode: 'manual',
					layoutColumnCount: 1,
				},
				carousel: ['loop-carousel-next'],
			},
		]);

		const rows = page.locator(`${LIST}.vp-layout-justified`);
		await expect(rows).toHaveAttribute('data-re-justified', /.+/);

		const carousel = page.locator(`${LIST}.vp-layout-carousel`);
		await page.locator(NEXT_ARROW).click();
		await expect.poll(() => getRestingSlide(carousel)).toBe(1);
	});

	async function getShapedImages(requestUtils) {
		if (!shapedImages.length) {
			for (const name of [
				'image-800x600.png',
				'image-600x900.png',
				'image-1200x600.png',
				'image-600x600.png',
				'image-600x900.png',
				'image-1200x600.png',
			]) {
				const uploaded = await requestUtils.uploadMedia(
					getFixturePath(name)
				);

				shapedImages.push({ id: uploaded.id });
			}
		}

		return shapedImages;
	}

	/**
	 * Heights of the pictures of each full row of a justified list - every row
	 * but the last, which may not be full.
	 *
	 * @param {import('@playwright/test').Locator} list    - justified list.
	 * @param {string}                             picture - selector of the picture box.
	 * @return {Promise<number[][]>} picture heights per row.
	 */
	function getRowPictureHeights(list, picture) {
		return list.evaluate((node, selector) => {
			const rows = new Map();

			Array.from(node.children).forEach((item) => {
				const box = item.querySelector(selector);

				if (!box) {
					return;
				}

				const top = Math.round(item.getBoundingClientRect().top);

				rows.set(top, [
					...(rows.get(top) || []),
					box.getBoundingClientRect().height,
				]);
			});

			return [...rows.values()].slice(0, -1);
		}, picture);
	}

	const sameHeights = (rows) =>
		rows.length > 0 &&
		rows.every(
			(heights) =>
				heights.length > 1 &&
				Math.max(...heights) - Math.min(...heights) < 1
		);

	test('justified keeps one picture height per row with a border and margin on the image', async ({
		page,
		requestUtils,
	}) => {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - justified border',
				status: 'publish',
				content: getLoopMarkup({
					blockId: 'e2e-justified-border',
					images: await getShapedImages(requestUtils),
					layout: {
						layoutType: 'justified',
						justifiedRowHeight: 200,
						style: { spacing: { blockGap: '10px' } },
					},
				}).replace(
					'<!-- wp:visual-portfolio/item-image {"clickAction":"url"} /-->',
					'<!-- wp:visual-portfolio/item-image {"clickAction":"url","style":{"border":{"width":"12px","color":"#000000","style":"solid"},"spacing":{"padding":{"top":"6px","right":"6px","bottom":"6px","left":"6px"},"margin":{"left":"16px","right":"16px"}}}} /-->'
				),
			},
		});

		pageIds.push(created.id);
		await page.goto(created.link);

		const list = page.locator(LIST);

		await expect(list).toHaveAttribute('data-re-justified', /.+/);
		await expect
			.poll(async () =>
				sameHeights(
					await getRowPictureHeights(
						list,
						'.wp-block-visual-portfolio-item-image'
					)
				)
			)
			.toBe(true);

		// A margin narrows the picture inside its item, never past the list.
		expect(
			await list.evaluate((node) => {
				const right = node.getBoundingClientRect().right;

				return Math.max(
					...Array.from(
						node.querySelectorAll(
							'.wp-block-visual-portfolio-item-image'
						)
					).map((box) => box.getBoundingClientRect().right - right)
				);
			})
		).toBeLessThan(0.5);
	});

	test('justified sizes an item cover to the row like an image', async ({
		page,
		requestUtils,
	}) => {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - justified cover',
				status: 'publish',
				content: getLoopMarkup({
					blockId: 'e2e-justified-cover',
					images: await getShapedImages(requestUtils),
					layout: {
						layoutType: 'justified',
						justifiedRowHeight: 200,
						style: { spacing: { blockGap: '10px' } },
					},
				}).replace(
					'<!-- wp:visual-portfolio/item-image {"clickAction":"url"} /-->',
					'<!-- wp:visual-portfolio/item-cover /-->'
				),
			},
		});

		pageIds.push(created.id);
		await page.goto(created.link);

		const list = page.locator(LIST);

		await expect(list).toHaveAttribute('data-re-justified', /.+/);
		await expect
			.poll(async () =>
				sameHeights(
					await getRowPictureHeights(
						list,
						'.wp-block-visual-portfolio-item-cover'
					)
				)
			)
			.toBe(true);
	});

	test('justified keeps a cover with a minimum height to its row', async ({
		page,
		requestUtils,
	}) => {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - justified cover min height',
				status: 'publish',
				content: getLoopMarkup({
					blockId: 'e2e-justified-cover-min-height',
					images: await getShapedImages(requestUtils),
					layout: {
						layoutType: 'justified',
						justifiedRowHeight: 200,
						style: { spacing: { blockGap: '10px' } },
					},
				}).replace(
					'<!-- wp:visual-portfolio/item-image {"clickAction":"url"} /-->',
					'<!-- wp:visual-portfolio/item-cover {"minHeight":"600px"} /-->'
				),
			},
		});

		pageIds.push(created.id);
		await page.goto(created.link);

		const list = page.locator(LIST);

		await expect(list).toHaveAttribute('data-re-justified', /.+/);
		await expect
			.poll(async () => {
				const rows = await getRowPictureHeights(
					list,
					'.wp-block-visual-portfolio-item-cover'
				);

				return sameHeights(rows) && Math.max(...rows.flat()) < 400;
			})
			.toBe(true);
	});

	test('a justified gallery inside a grid item keeps its rows', async ({
		page,
		requestUtils,
	}) => {
		const inner = getLoopMarkup({
			blockId: 'e2e-justified-nested',
			queryId: 2,
			images: await getShapedImages(requestUtils),
			layout: {
				layoutType: 'justified',
				justifiedRowHeight: 150,
				style: { spacing: { blockGap: '10px' } },
			},
		}).replace(
			'<!-- wp:visual-portfolio/item-image {"clickAction":"url"} /-->',
			'<!-- wp:visual-portfolio/item-image {"clickAction":"url","aspectRatio":"1"} /-->'
		);
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - justified nested',
				status: 'publish',
				content: getLoopMarkup({
					blockId: 'e2e-grid-outer',
					images: images.slice(0, 1),
					perPage: 1,
					layout: {
						layoutType: 'grid',
						layoutColumnsMode: 'manual',
						layoutColumnCount: 1,
					},
					itemBlocks: inner,
				}),
			},
		});

		pageIds.push(created.id);
		await page.goto(created.link);

		const nested = page.locator(`${LIST}.vp-layout-justified`);

		await expect(nested).toHaveAttribute('data-re-justified', /.+/);
		await expect
			.poll(async () =>
				sameHeights(
					await getRowPictureHeights(
						nested,
						'.wp-block-visual-portfolio-item-image'
					)
				)
			)
			.toBe(true);
	});

	test('carousel scrolls, snaps, takes the keyboard and moves with its controls', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel',
			blockId: 'e2e-carousel',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				style: { spacing: { blockGap: '10px' } },
			},
			carousel: [
				'loop-carousel-previous',
				'loop-carousel-indicator',
				'loop-carousel-next',
			],
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-layout-carousel/);
		await expect(list).toHaveAttribute('tabindex', '0');
		await expect(
			page.locator('head link[href*="/item-template/carousel.css"]')
		).toHaveCount(1);
		await expect(
			page.locator('script[src*="/item-template/layouts-view.js"]')
		).toHaveCount(0);

		const style = await list.evaluate((node) => {
			const computed = window.getComputedStyle(node);
			const item = node.querySelector(
				'.wp-block-visual-portfolio-item-template__item'
			);

			return {
				overflowX: computed.overflowX,
				snap: computed.scrollSnapType,
				itemSnap: window.getComputedStyle(item).scrollSnapAlign,
				overflows: node.scrollWidth > node.clientWidth,
			};
		});

		// The scroll container is the carousel. Everything else is decoration.
		expect(style).toEqual({
			overflowX: 'auto',
			snap: 'x mandatory',
			itemSnap: 'start',
			overflows: true,
		});

		// Focus and the arrow keys are the browser's, and they are what a
		// visitor without a mouse uses. The key is pressed again on every poll:
		// the first one can land while the images are still settling the layout,
		// and a scroll container that has just been resized keeps its offset.
		await expect
			.poll(
				async () => {
					await list.focus();
					await page.keyboard.press('ArrowRight');

					return list.evaluate((node) => node.scrollLeft);
				},
				{ timeout: 10000 }
			)
			.toBeGreaterThan(0);

		// And the carousel is left to come to rest before it is asked to go
		// anywhere else. The poll above stops at the first reading above zero,
		// which is a frame in the middle of the snap the browser runs itself
		// after an arrow key - and a scroll asked for while the browser is
		// running one of its own leaves the carousel a few pixels short of
		// wherever it was sent.
		await settle(list);

		await page.locator(`${NAV} ${DOT}`).first().click();
		await expect
			.poll(async () => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBe(0);

		// The arrows are blocks beside the gallery rather than markup inside
		// it - the frame holds the list and nothing else.
		await expect(page.locator(`${FRAME} ${NEXT_ARROW}`)).toHaveCount(0);

		await page.locator(NEXT_ARROW).click();
		await expect
			.poll(async () => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBeGreaterThan(0);

		// The dot of the slide the carousel came to rest on is the current one.
		await expect
			.poll(async () =>
				page
					.locator(`${NAV} ${DOT}[aria-current="true"]`)
					.first()
					.getAttribute('data-vp-slide')
			)
			.not.toBe('0');
	});

	test('carousel arrows keep focus at either endpoint and leave the tab order on blur', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - arrow focus at endpoints',
			blockId: 'e2e-carousel-arrow-focus',
			images: images.slice(0, 2),
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
			carousel: [
				'loop-carousel-previous',
				'loop-carousel-indicator',
				'loop-carousel-next',
			],
		});

		const prev = page.locator(PREV_ARROW);
		const next = page.locator(NEXT_ARROW);
		await expect(page.locator(LIST)).toHaveClass(/\bre-carousel\b/);
		await next.focus();
		await page.keyboard.press('Enter');
		await expect(next).toHaveAttribute('aria-disabled', 'true');
		await expect(next).toBeFocused();
		await page.keyboard.press('Space');
		await expect(page.locator(DOT).last()).toHaveAttribute(
			'aria-current',
			'true'
		);
		await page.keyboard.press('Shift+Tab');
		await expect(page.locator(DOT).last()).toBeFocused();
		await expect(next).toHaveAttribute('disabled', '');
		await page.keyboard.press('Shift+Tab');
		await expect(prev).toBeFocused();
		await page.keyboard.press('Space');
		await expect(prev).toHaveAttribute('aria-disabled', 'true');
		await expect(prev).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.locator(DOT).first()).toHaveAttribute(
			'aria-current',
			'true'
		);
	});

	test('a swipe focuses the carousel without a ring, and a key draws one', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel swipe focus',
			blockId: 'e2e-carousel-swipe-focus',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);

		// The drag is the library's, and a cold cache takes its time.
		await expect(list).toHaveClass(/\bre-carousel\b/, {
			timeout: 15000,
		});

		const box = await list.boundingBox();
		const rings = () =>
			list.evaluate((node) => ({
				focused: document.activeElement === node,
				list: window.getComputedStyle(node).outlineStyle,
				frame: window.getComputedStyle(node.parentElement).outlineStyle,
			}));

		// A drag to the end, where the library pulls the list aside to say
		// it has run out - which is where a ring drawn on the list, clipped
		// everywhere else by the frame, used to show.
		for (let pass = 0; pass < 3; pass += 1) {
			await page.mouse.move(
				box.x + box.width * 0.8,
				box.y + box.height / 2
			);
			await page.mouse.down();

			for (let part = 1; part <= 10; part += 1) {
				await page.mouse.move(
					box.x + box.width * 0.8 - (box.width * 0.7 * part) / 10,
					box.y + box.height / 2
				);
			}

			await page.mouse.up();
			await settle(list);
		}

		// The list has the focus, so the keyboard can take over - and no ring,
		// on the list or around it: the pointer asked for none.
		expect(await rings()).toEqual({
			focused: true,
			list: 'none',
			frame: 'none',
		});

		// A modifier on its own is not the keyboard asking: Cmd is pressed for
		// a shortcut that goes elsewhere.
		await page.keyboard.press('Meta');
		await page.keyboard.press('Shift');

		expect(await rings()).toEqual({
			focused: true,
			list: 'none',
			frame: 'none',
		});

		// A key is the keyboard asking, and the ring is drawn on the frame,
		// where nothing clips it.
		await page.keyboard.press('ArrowLeft');

		await expect.poll(rings).toEqual({
			focused: true,
			list: 'none',
			frame: 'solid',
		});
	});

	test('a centred carousel rests every slide in the middle, the first and the last included', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel centred',
			blockId: 'e2e-carousel-centred',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselSnapAlign: 'center',
			},
			carousel: [
				'loop-carousel-previous',
				'loop-carousel-indicator',
				'loop-carousel-next',
			],
		});

		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);

		await expect(dots).toHaveCount(IMAGES_COUNT);

		// Padded so that the first slide sits in the middle: the list starts
		// at the first slide's resting place, and every slide after it has one
		// of its own. Without the padding the first slides all rested at the
		// start, and a press on the arrow - or on the second dot - went
		// nowhere.
		const centred = async (index) =>
			list.evaluate((node, slide) => {
				const item = node.children[slide].getBoundingClientRect();
				const box = node.getBoundingClientRect();

				return Math.abs(
					item.left + item.width / 2 - (box.left + box.width / 2)
				);
			}, index);

		expect(await centred(0)).toBeLessThan(2);

		await page.locator(NEXT_ARROW).click();
		await expect.poll(() => centred(1), { timeout: 10000 }).toBeLessThan(2);
		await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');

		// Back to the start, and the second dot is a place of its own.
		await page.locator(PREV_ARROW).click();
		await expect.poll(() => centred(0), { timeout: 10000 }).toBeLessThan(2);

		await dots.nth(1).click();
		await expect.poll(() => centred(1), { timeout: 10000 }).toBeLessThan(2);
	});

	test('a repeating saved carousel stays still while its images load @webkit', async ({
		page,
		requestUtils,
	}) => {
		const title = 'Layouts - repeating saved carousel with slow images';
		const saved = await requestUtils.rest({
			path: '/wp/v2/vp_lists',
			method: 'POST',
			data: {
				title,
				status: 'publish',
				content: getLoopMarkup({
					blockId: 'e2e-carousel-slow-images',
					images: images.slice(0, 5),
					layout: {
						layoutType: 'carousel',
						layoutColumnsMode: 'manual',
						layoutColumnCount: 4,
						carouselSnapAlign: 'center',
						carouselRepeat: true,
						carouselAutoplay: false,
					},
				}),
			},
		});

		try {
			const published = await requestUtils.rest({
				path: '/wp/v2/pages',
				method: 'POST',
				data: {
					title,
					status: 'publish',
					content: `<div style="width:645px">[visual_portfolio id="${saved.id}"]</div>`,
				},
			});
			pageIds.push(published.id);
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.emulateMedia({ reducedMotion: 'no-preference' });
			let delayedImages = 0;
			await page.route(
				(url) => url.pathname.includes('/wp-content/uploads/'),
				async (route) => {
					if (route.request().resourceType() === 'image') {
						delayedImages += 1;
						await new Promise((resolve) =>
							setTimeout(resolve, 1000)
						);
					}
					await route.continue();
				}
			);
			await page.goto(published.link, { waitUntil: 'commit' });
			const list = page.locator(LIST);
			await expect(list.locator(ITEM)).toHaveCount(5);
			const centeredSlides = await list.evaluate(
				(node) =>
					new Promise((resolve) => {
						const until = performance.now() + 2000;
						const items = Array.from(node.children);
						const slides = new Set();
						function sample(now) {
							const viewport = node.getBoundingClientRect();
							const center = viewport.left + viewport.width / 2;
							const distances = items.map((item) => {
								const { left, width } =
									item.getBoundingClientRect();
								return Math.abs(left + width / 2 - center);
							});
							slides.add(
								distances.indexOf(Math.min(...distances))
							);
							if (now < until) requestAnimationFrame(sample);
							else resolve([...slides]);
						}
						requestAnimationFrame(sample);
					})
			);

			await expect(list).toHaveAttribute(
				'data-vp-carousel-repeat',
				'true'
			);
			expect(delayedImages).toBeGreaterThan(0);
			expect(centeredSlides).toHaveLength(1);
			await expect(list).toHaveClass(/\bre-carousel\b/);
		} finally {
			await requestUtils.rest({
				path: `/wp/v2/vp_lists/${saved.id}`,
				method: 'DELETE',
				params: { force: true },
			});
		}
	});

	test('a repeating carousel keeps the gap at its seam', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel repeat',
			blockId: 'e2e-carousel-repeat',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-next'],
		});

		const list = page.locator(LIST);

		// The loop is the library's: as the carousel nears its end it moves
		// the first slides round to the far end, and the seam is where the
		// last slide meets the first one again. Measured in the frame the
		// scroll lands in - the snap pulls the carousel back to a slide right
		// after, and the library lays the loop out again for wherever it
		// rests.
		// The library that carries the loop is fetched by the module, and a
		// cold cache takes its time.
		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true', {
			timeout: 15000,
		});

		for (let index = 1; index < IMAGES_COUNT; index += 1) {
			await page.locator(NEXT_ARROW).click();
		}
		await expect.poll(() => getRestingSlide(list)).toBe(IMAGES_COUNT - 1);
		await settle(list);

		const measured = await list
			.locator(`:scope > ${ITEM}`)
			.evaluateAll((items) => {
				const first = items[0];
				const last = items.at(-1);

				return {
					gap: parseFloat(
						window.getComputedStyle(first.parentElement).gap
					),
					seam:
						first.getBoundingClientRect().left -
						last.getBoundingClientRect().right,
				};
			});

		expect(measured.seam).toBeCloseTo(measured.gap, 0);
	});

	test('slides of their own width repeat and keep the gap at the seam', async ({
		page,
		requestUtils,
	}) => {
		const shaped = await getShapedImages(requestUtils);

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel repeat own width',
			blockId: 'e2e-carousel-repeat-own-width',
			images: shaped,
			layout: {
				layoutType: 'carousel',
				carouselAutoWidth: true,
				carouselSlideHeight: '400px',
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-next'],
		});

		const list = page.locator(LIST);

		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true', {
			timeout: 15000,
		});

		const widths = await list
			.locator(`:scope > ${ITEM}`)
			.evaluateAll((items) => items.map((item) => item.offsetWidth));

		expect(new Set(widths).size).toBeGreaterThan(1);

		for (let index = 1; index < shaped.length; index += 1) {
			await page.locator(NEXT_ARROW).click();
		}
		await expect.poll(() => getRestingSlide(list)).toBe(shaped.length - 1);
		await settle(list);

		const measured = await list
			.locator(`:scope > ${ITEM}`)
			.evaluateAll((items) => ({
				gap: parseFloat(
					window.getComputedStyle(items[0].parentElement).gap
				),
				seam:
					items[0].getBoundingClientRect().left -
					items.at(-1).getBoundingClientRect().right,
			}));

		expect(measured.seam).toBeCloseTo(measured.gap, 0);
	});

	for (const { align, group } of [
		{ align: 'start', group: 1 },
		{ align: 'center', group: 2 },
	]) {
		test(`a drag on the bar of own-width slides that repeat lets go where it showed (${align}, ${group} per press)`, async ({
			page,
			requestUtils,
		}) => {
			const shaped = await getShapedImages(requestUtils);

			await publishLoop(requestUtils, page, {
				title: 'Layouts - carousel repeat own width scrub',
				blockId: `e2e-carousel-repeat-own-width-scrub-${align}`,
				images: shaped,
				layout: {
					layoutType: 'carousel',
					carouselAutoWidth: true,
					carouselSlideHeight: '400px',
					carouselSnapAlign: align,
					carouselSlidesPerGroup: group,
					carouselRepeat: true,
				},
				carousel: [
					['loop-carousel-indicator', { indicator: 'progress' }],
				],
			});

			const list = page.locator(LIST);
			const bar = page.locator(`${NAV} [role="slider"]`);
			// How far a slide is from where it rests.
			const offset = (index) =>
				list.evaluate(
					(node, [item, at, centred]) => {
						const slide = node
							.querySelectorAll(`:scope > ${item}`)
							[at].getBoundingClientRect();
						const frame = node.getBoundingClientRect();

						return centred
							? slide.left +
									slide.width / 2 -
									(frame.left + frame.width / 2)
							: slide.left - frame.left;
					},
					[ITEM, index, 'center' === align]
				);

			await expect(list).toHaveAttribute(
				'data-vp-carousel-repeat',
				'true',
				{
					timeout: 15000,
				}
			);
			await page.addStyleTag({
				content: `html body ${LIST}.vp-layout-carousel.vp-carousel-snap-center { scroll-snap-type: x mandatory; }`,
			});

			// Three fifths of six slides is the fourth one, which starts no page
			// at two per press and is still held where it would rest.
			await bar.scrollIntoViewIfNeeded();
			const box = await bar.boundingBox();
			const y = box.y + box.height / 2;

			await page.mouse.move(box.x + 1, y);
			await page.mouse.down();
			await page.mouse.move(box.x + box.width * 0.6, y);
			await settle(list);

			expect(Math.abs(await offset(3))).toBeLessThan(2);

			// Four fifths is the fifth one, a page start at either step, so it
			// is where the drag lets go.
			await page.mouse.move(box.x + box.width * 0.8, y, { steps: 4 });
			await page.mouse.up();
			await settle(list);

			expect(Math.abs(await offset(4))).toBeLessThan(2);
		});
	}

	test('a repeating carousel steps round its seam and its dots name every slide', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel repeat steps',
			blockId: 'e2e-carousel-repeat-steps',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselRepeat: true,
			},
			carousel: [
				'loop-carousel-previous',
				'loop-carousel-indicator',
				'loop-carousel-next',
			],
		});

		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);

		// The library that carries the loop is fetched by the module, and a
		// cold cache takes its time.
		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true', {
			timeout: 15000,
		});
		await expect(dots).toHaveCount(IMAGES_COUNT);

		const resting = () => getRestingSlide(list);

		// Opened on the first slide, drawn flush with the frame.
		await expect.poll(resting, { timeout: 10000 }).toBe(0);
		await expect
			.poll(
				() =>
					list.evaluate((node) =>
						Math.round(
							node
								.querySelector(
									'.wp-block-visual-portfolio-item-template__item'
								)
								.getBoundingClientRect().left -
								node.parentElement.getBoundingClientRect().left
						)
					),
				{ timeout: 10000 }
			)
			.toBe(0);

		const current = () =>
			dots.evaluateAll((nodes) =>
				nodes.findIndex(
					(dot) => 'true' === dot.getAttribute('aria-current')
				)
			);

		// The last two slides are places of their own - a dot for either of
		// them goes there and stays there.
		for (const index of [IMAGES_COUNT - 2, IMAGES_COUNT - 1]) {
			await dots.nth(index).click();
			await expect.poll(resting, { timeout: 10000 }).toBe(index);
			await expect.poll(current, { timeout: 10000 }).toBe(index);
		}

		// And the arrow steps on past the last slide to the first, across
		// the seam where the library wraps the scroll round.
		await page.locator(NEXT_ARROW).click();
		await expect.poll(resting, { timeout: 10000 }).toBe(0);
		await expect.poll(current, { timeout: 10000 }).toBe(0);

		await page.locator(NEXT_ARROW).click();
		await expect.poll(resting, { timeout: 10000 }).toBe(1);

		// Back across it the other way.
		await page.locator(PREV_ARROW).click();
		await page.locator(PREV_ARROW).click();
		await expect.poll(resting, { timeout: 10000 }).toBe(IMAGES_COUNT - 1);
		await expect.poll(current, { timeout: 10000 }).toBe(IMAGES_COUNT - 1);
	});

	test('a repeating carousel rests on the slide at its seam, and steps on from it', async ({
		page,
		requestUtils,
	}) => {
		// Playwright asks for less motion by default, and a carousel that was
		// asked for less motion never runs on its own.
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		// Four across with no gap exercised the snap at the loop seam.
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel repeat seam slide',
			blockId: 'e2e-carousel-repeat-seam-slide',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 4,
				carouselRepeat: true,
				carouselAutoplay: true,
				carouselAutoplayDelay: 2,
				style: { spacing: { blockGap: '0' } },
			},
			carousel: [
				'loop-carousel-previous',
				'loop-carousel-indicator',
				'loop-carousel-next',
			],
		});

		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);
		const seamSlide = IMAGES_COUNT - 2;

		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true', {
			timeout: 15000,
		});
		await expect(dots).toHaveCount(IMAGES_COUNT);

		// The first slide still opens flush with the frame: the padding was
		// moved from one end to the other, not added.
		await expect
			.poll(
				() =>
					list.evaluate((node) =>
						Math.round(
							node
								.querySelector(
									'.wp-block-visual-portfolio-item-template__item'
								)
								.getBoundingClientRect().left -
								node.parentElement.getBoundingClientRect().left
						)
					),
				{ timeout: 10000 }
			)
			.toBe(0);

		// A dot takes the carousel to the seam slide and it stays there.
		await dots.nth(seamSlide).click();
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(seamSlide);
		await page.waitForTimeout(600);
		expect(await getRestingSlide(list)).toBe(seamSlide);

		// The arrow steps one slide on from it - one step, not a whole turn
		// of the loop to a place one step ahead.
		await list.evaluate((node) => {
			node.dataset.farthest = String(node.scrollLeft);
			node.addEventListener('scroll', () => {
				node.dataset.farthest = String(
					Math.max(parseFloat(node.dataset.farthest), node.scrollLeft)
				);
			});
		});

		const before = await list.evaluate((node) => node.scrollLeft);

		await page.locator(NEXT_ARROW).click();
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(seamSlide + 1);

		const { farthest, step } = await list.evaluate((node) => ({
			farthest: parseFloat(node.dataset.farthest),
			step:
				node.querySelectorAll(
					'.wp-block-visual-portfolio-item-template__item'
				)[1].offsetLeft -
				node.querySelector(
					'.wp-block-visual-portfolio-item-template__item'
				).offsetLeft,
		}));

		expect(farthest - before).toBeLessThan(2 * step);

		// And autoplay walks across the seam slide on its own. The pointer
		// and the focus are taken off the carousel, both of which hold it.
		await dots.nth(seamSlide - 1).click();
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(seamSlide - 1);
		await page.evaluate(() => document.activeElement?.blur());
		await page.mouse.move(0, 0);

		for (const expected of [seamSlide, seamSlide + 1]) {
			await expect
				.poll(() => getRestingSlide(list), { timeout: 10000 })
				.toBe(expected);
		}
	});

	test('only horizontal wheel input interrupts a driven carousel', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel wheel',
			blockId: 'e2e-carousel-wheel',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 4,
				carouselRepeat: true,
			},
		});
		const list = page.locator(LIST);
		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true', {
			timeout: 15000,
		});

		const interruptions = await list.evaluate((element) => {
			let count = 0;
			element.addEventListener('vp-carousel-travel-start', () => count++);
			return [
				{ deltaY: 80 },
				{ deltaX: 80 },
				{ deltaY: -80, shiftKey: true },
			].map((input) => {
				element.dispatchEvent(
					new CustomEvent('vp-carousel-place', {
						detail: { position: element.scrollLeft },
					})
				);
				element.dispatchEvent(new WheelEvent('wheel', input));
				return count;
			});
		});
		expect(interruptions).toEqual([0, 1, 2]);
	});

	test('a driven carousel goes where it is told after a resize', async ({
		page,
		requestUtils,
	}) => {
		// A visitor who asked for less motion has no carousel driven for them.
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await publishLoop(requestUtils, page, {
			title: 'Layouts - driven carousel resize',
			blockId: 'e2e-carousel-driven-resize',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselRepeat: true,
			},
		});
		const list = page.locator(LIST);
		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true', {
			timeout: 15000,
		});

		// How far the carousel stands from the place it is sent to, on the loop.
		const drive = () =>
			list.evaluate((element) => {
				const items = Array.from(
					element.querySelectorAll(
						'.wp-block-visual-portfolio-item-template__item'
					)
				);
				const last = items.at(-1);
				const period =
					last.offsetLeft -
					items[0].offsetLeft +
					last.offsetWidth +
					(parseFloat(window.getComputedStyle(element).columnGap) ||
						0);
				const place = Math.round(period / 3);

				element.dispatchEvent(
					new CustomEvent('vp-carousel-place', {
						detail: { position: place },
					})
				);

				const off =
					(((element.scrollLeft - place) % period) + period) % period;

				return Math.min(off, period - off);
			});

		expect(await drive()).toBeLessThanOrEqual(1);

		// The browser scrolls a carousel on its own to show a focused slide.
		await list.evaluate((element) => {
			element.scrollBy({ left: 100, behavior: 'instant' });
		});
		expect(await drive()).toBeLessThanOrEqual(1);

		const width = await list.evaluate((element) => element.clientWidth);
		const { height } = page.viewportSize();

		await page.setViewportSize({ width: 500, height });
		await expect
			.poll(() => list.evaluate((element) => element.clientWidth))
			.toBeLessThan(width);
		await expect.poll(drive).toBeLessThanOrEqual(1);

		// Asked for less motion now, the visitor still has the keys.
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await drive();
		const before = await list.evaluate((element) => element.scrollLeft);
		await list.press('ArrowRight');
		await expect
			.poll(() => list.evaluate((element) => element.scrollLeft))
			.not.toBe(before);
	});

	test('the arrow keys step a repeating carousel one slide across its seam', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel repeat keyboard',
			blockId: 'e2e-carousel-repeat-keyboard',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 4,
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);

		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true', {
			timeout: 15000,
		});
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(0);

		// The browser's own arrow scroll stopped at the end of the range the
		// library keeps the loop in: the last slide was never reached. Each
		// press waits for the last to come to rest, which is when the
		// browser's scroll would have taken it.
		await list.focus();

		const press = async (key, expected) => {
			await page.keyboard.press(key);
			await expect
				.poll(() => getRestingSlide(list), { timeout: 10000 })
				.toBe(expected);
			await settle(list);
		};

		for (const expected of [1, 2, 3, 4, 5, 0, 1]) {
			await press('ArrowRight', expected);
		}

		for (const expected of [0, 5, 4]) {
			await press('ArrowLeft', expected);
		}
	});

	test('a repeating carousel steps its frames round the loop', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - repeating grouped',
			blockId: 'e2e-repeat-grouped',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselSlidesPerGroup: 2,
				carouselRepeat: true,
			},
			carousel: [
				'loop-carousel-previous',
				'loop-carousel-indicator',
				'loop-carousel-next',
			],
		});

		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);
		const current = () =>
			dots.evaluateAll((nodes) =>
				nodes.findIndex(
					(dot) => 'true' === dot.getAttribute('aria-current')
				)
			);

		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true');
		await expect
			.poll(() => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBeGreaterThan(0);

		// A loop has no end to keep a snap for: the places are the frames,
		// and nothing else - a dot for the last slide would name a place the
		// loop never rests on.
		await expect(dots).toHaveCount(3);
		await expect
			.poll(
				() =>
					dots.evaluateAll((nodes) =>
						nodes.map((dot) => dot.dataset.vpSlide)
					),
				{ timeout: 10000 }
			)
			.toEqual(['0', '2', '4']);

		// Three presses are a whole turn: the step after the last frame is
		// the first frame again, and the dots follow.
		for (const expected of [1, 2, 0]) {
			await page.locator(NEXT_ARROW).click();
			await expect
				.poll(() => getRestingSlide(list), { timeout: 10000 })
				.toBe(expected * 2);
			await expect.poll(current, { timeout: 10000 }).toBe(expected);
		}

		// And back over the seam the other way.
		await page.locator(PREV_ARROW).click();
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(4);
		await expect.poll(current, { timeout: 10000 }).toBe(2);
	});

	test('a loop is left out where every slide fits the frame', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - repeat that fits',
			blockId: 'e2e-repeat-fits',
			images,
			perPage: 2,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'auto',
				layoutMinimumColumnWidth: '10rem',
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);

		// Two slides in a frame that holds them both: there is nothing to
		// move round, so the module runs the carousel as a plain one and
		// takes the attribute the stylesheet pads the loop by off the list.
		await expect(list).toHaveClass(/vp-has-script/);
		await expect(list).not.toHaveAttribute('data-vp-carousel-repeat');
		await expect(list).toHaveCSS('padding-inline-start', '0px');
		await expect(page.locator(NEXT_ARROW)).toBeDisabled();
	});

	for (const mode of ['bounded', 'repeating', 'fallback']) {
		test(`an instant carousel command replaces smooth travel in ${mode} mode`, async ({
			page,
			requestUtils,
		}) => {
			await page.emulateMedia({ reducedMotion: 'no-preference' });
			if (mode === 'fallback') {
				await page.route('**/reuse-carousel/carousel.js?*', (route) =>
					route.abort()
				);
			}

			await publishLoop(requestUtils, page, {
				title: `Layouts - instant carousel command (${mode})`,
				blockId: `e2e-carousel-instant-${mode}`,
				images,
				layout: {
					layoutType: 'carousel',
					layoutColumnsMode: 'manual',
					layoutColumnCount: 1,
					carouselRepeat: mode === 'repeating',
				},
				carousel: ['loop-carousel-next'],
			});

			const list = page.locator(LIST);
			if (mode === 'fallback') {
				await expect(page.locator(NEXT_ARROW)).toBeEnabled();
				await expect(list).not.toHaveClass(/\bre-carousel\b/);
			} else {
				await expect(list).toHaveClass(/\bre-carousel\b/);
			}
			if (mode === 'repeating') {
				await expect(list).toHaveAttribute(
					'data-vp-carousel-repeat',
					'true'
				);
			}
			await settle(list);

			const positions = await list.evaluate(async (node, selector) => {
				const items = node.querySelectorAll(selector);
				const offset = (index) =>
					items[index].getBoundingClientRect().left -
					node.getBoundingClientRect().left;
				const start = node.scrollLeft;
				const moving = new Promise((resolve) => {
					const onScroll = () => {
						if (node.scrollLeft !== start) {
							node.removeEventListener('scroll', onScroll);
							resolve();
						}
					};
					node.addEventListener('scroll', onScroll);
				});

				node.dispatchEvent(
					new CustomEvent('vp-carousel-go-to', {
						detail: { index: 1 },
					})
				);
				const afterSmooth = node.scrollLeft;
				await moving;
				const smoothOffset = offset(1);
				node.dispatchEvent(
					new CustomEvent('vp-carousel-go-to', {
						detail: { index: 2, behavior: 'instant' },
					})
				);
				return {
					start,
					afterSmooth,
					smoothOffset,
					instantOffset: offset(2),
				};
			}, ITEM);

			expect(positions.afterSmooth).toBe(positions.start);
			expect(Math.abs(positions.smoothOffset)).toBeGreaterThan(1);
			expect(positions.instantOffset).toBe(0);
			await settle(list);
			const boxes = await getItemBoxes(page);
			expect(boxes[2].x).toBe(0);
		});
	}

	test('carousel controls work when its enhancement cannot load', async ({
		page,
		requestUtils,
	}) => {
		await page.route('**/reuse-carousel/carousel.js?*', (route) =>
			route.abort()
		);
		await publishLoop(requestUtils, page, {
			title: 'Layouts - native carousel fallback',
			blockId: 'e2e-carousel-native-fallback',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-next', 'loop-carousel-indicator'],
		});

		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		await page.locator(NEXT_ARROW).click();
		await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
		await expect.poll(() => getRestingSlide(list)).toBe(1);
		await expect(list).not.toHaveAttribute('data-vp-carousel-repeat');
	});

	test('an RTL carousel asked to repeat runs as a plain one', async ({
		page,
		requestUtils,
	}) => {
		await page.addInitScript(() => {
			document.addEventListener('readystatechange', () => {
				document.documentElement.dir = 'rtl';
			});
		});

		await publishLoop(requestUtils, page, {
			title: 'Layouts - repeat under RTL',
			blockId: 'e2e-repeat-rtl',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);

		// RTL galleries keep the same bounded navigation as before.
		await expect(list).toHaveClass(/vp-has-script/);
		await expect(list).not.toHaveAttribute('data-vp-carousel-repeat');

		await page.locator(NEXT_ARROW).click();

		// The second slide rests against the right edge, where the first did.
		await expect
			.poll(() =>
				list.evaluate((node) => {
					const second = node.querySelectorAll(
						'.wp-block-visual-portfolio-item-template__item'
					)[1];

					return Math.round(
						node.getBoundingClientRect().right -
							second.getBoundingClientRect().right
					);
				})
			)
			.toBe(0);
	});

	test('the loop is taken up where a narrower screen no longer fits the slides', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - repeat on a phone',
			blockId: 'e2e-repeat-phone',
			images,
			perPage: 3,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);

		// Three slides at three across fit the frame of a desktop, so the
		// loop is left out there.
		await expect(list).toHaveClass(/vp-has-script/);
		await expect(list).not.toHaveAttribute('data-vp-carousel-repeat');
		await expect(page.locator(NEXT_ARROW)).toBeDisabled();

		// On a phone the ladder gives them a column each and two of them
		// overflow, so the carousel is started again as a loop, and a press
		// on the arrow moves it.
		await page.setViewportSize({ width: 390, height: 900 });

		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true');
		await expect(page.locator(NEXT_ARROW)).toBeEnabled();

		await page.locator(NEXT_ARROW).click();
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(1);

		// Back on a desktop the three fit again, and the loop is left out
		// again.
		await page.setViewportSize({ width: 1280, height: 900 });

		await expect(list).not.toHaveAttribute('data-vp-carousel-repeat');
		await expect(page.locator(NEXT_ARROW)).toBeDisabled();

		// Every slide sits where the layout put it: the library moved two of
		// them round, and a plain carousel does not put them back.
		const translates = await list.evaluate((node) =>
			[...node.children].map(
				(item) => window.getComputedStyle(item).translate
			)
		);

		expect(translates).toEqual(['none', 'none', 'none']);
	});

	test('the bar of a repeating carousel runs from the first slide to the last', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - repeating progress',
			blockId: 'e2e-repeat-progress',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselRepeat: true,
			},
			carousel: [['loop-carousel-indicator', { indicator: 'progress' }]],
		});

		const list = page.locator(LIST);
		const bar = page.locator(`${NAV} [role="slider"]`);

		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true');

		// The scroll of a loop is a clock, and a bar reading it ran from a
		// quarter on the first slide to an eighth on the last. What it says
		// is the slide on screen over the count.
		await expect(bar).toHaveAttribute('aria-valuenow', '0');
		await expect(bar).toHaveAttribute('aria-valuetext', 'Slide 1 of 6');

		await bar.focus();
		await page.keyboard.press('End');
		await expect(bar).toHaveAttribute('aria-valuenow', '100');
		await expect(bar).toHaveAttribute('aria-valuetext', 'Slide 6 of 6');
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(IMAGES_COUNT - 1);

		// Four pixels is not something a finger can take hold of: the target
		// reaches ten pixels above the bar, and nothing clips it.
		const box = await bar.boundingBox();
		const above = await page.evaluate(
			([x, y]) =>
				document
					.elementFromPoint(x, y)
					?.classList.contains(
						'vp-block-loop-carousel-indicator--progress'
					),
			[box.x + box.width / 2, box.y - 8]
		);

		expect(above).toBe(true);
	});

	test('a carousel can be steered by its thumbnails', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel thumbnails',
			blockId: 'e2e-carousel-thumbnails',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: ['loop-carousel-next', 'loop-carousel-thumbnails'],
		});

		const list = page.locator(LIST);
		const thumbs = page.locator('.vp-block-loop-carousel-thumb');
		const current = () =>
			thumbs.evaluateAll((nodes) =>
				nodes.findIndex(
					(thumb) => 'true' === thumb.getAttribute('aria-current')
				)
			);

		// One per slide, in the order the slides are in.
		await expect(thumbs).toHaveCount(IMAGES_COUNT);
		await expect.poll(current, { timeout: 10000 }).toBe(0);

		// A press on a thumbnail takes the carousel to its slide.
		await thumbs.nth(3).click();
		await expect.poll(current, { timeout: 10000 }).toBe(3);
		await expect
			.poll(() => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBeGreaterThan(0);

		// And the carousel moved by its arrow lights the thumbnail it lands on.
		await page.locator(NEXT_ARROW).click();
		await expect.poll(current, { timeout: 10000 }).toBe(4);
	});

	test('a load more gives its slides their thumbnails and other slide controls', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - thumbnails and load more',
			blockId: 'e2e-thumbnails-load-more',
			images,
			perPage: 3,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			controls: ['loop-pagination-trigger'],
			carousel: ['loop-carousel-thumbnails'],
			loopBlocks: [
				'<!-- wp:html --><div data-vp-carousel-control="labels" data-vp-append-slides="true">',
				'<span data-vp-slide="0" aria-current="true">First</span>',
				'<span data-vp-slide="1">Second</span>',
				'<span data-vp-slide="2">Third</span>',
				'</div><!-- /wp:html -->',
			].join(''),
		});

		const list = page.locator(LIST);
		const items = page.locator(`${LIST} > ${ITEM}`);
		const thumbs = page.locator('.vp-block-loop-carousel-thumb');
		const current = () =>
			thumbs.evaluateAll((nodes) =>
				nodes.findIndex(
					(thumb) => 'true' === thumb.getAttribute('aria-current')
				)
			);

		const labels = page.locator(
			'[data-vp-carousel-control="labels"] > span'
		);
		await expect(labels).toHaveCount(3);
		await expect(thumbs).toHaveCount(3);
		await expect(list).toHaveClass(/vp-has-script/);

		await page.locator(LOAD_MORE).click();
		await expect(items).toHaveCount(IMAGES_COUNT);
		await expect(thumbs).toHaveCount(IMAGES_COUNT);
		await expect(labels).toHaveCount(IMAGES_COUNT);
		await expect(labels.nth(4)).toHaveAttribute('data-vp-slide', '4');
		await expect(labels.nth(4)).not.toHaveAttribute('aria-label');

		// Each names its own slide, with a picture of the size the server
		// gives the first page's.
		await expect(thumbs.nth(4)).toHaveAttribute('data-vp-slide', '4');
		await expect(thumbs.nth(4)).toHaveAttribute('aria-label', /5/);
		expect(
			await thumbs.nth(4).locator(':scope > img').getAttribute('width')
		).toBe(
			await thumbs.nth(0).locator(':scope > img').getAttribute('width')
		);

		// A thumbnail that arrived takes the carousel to its slide, and is the
		// one lit.
		const slideInView = () =>
			list.evaluate((node) => {
				const frame = node.getBoundingClientRect();
				const slide = node.children[4].getBoundingClientRect();

				return (
					slide.left >= frame.left - 1 &&
					slide.right <= frame.right + 1
				);
			});

		// The last page took the trigger and moved the focus to the first
		// slide that arrived, so the carousel is taken back to its start.
		await thumbs.nth(0).click();
		await expect.poll(current, { timeout: 10000 }).toBe(0);
		await expect.poll(slideInView, { timeout: 10000 }).toBe(false);

		await thumbs.nth(4).click();
		await expect.poll(current, { timeout: 10000 }).toBe(4);
		await expect.poll(slideInView, { timeout: 10000 }).toBe(true);
		await expect(labels.nth(4)).toHaveAttribute('aria-current', 'true');
		await expect(labels.nth(1)).toHaveAttribute('aria-current', 'false');
	});

	test('an RTL carousel steps back from its end at any width', async ({
		page,
		requestUtils,
	}) => {
		await page.addInitScript(() => {
			document.addEventListener('readystatechange', () => {
				document.documentElement.dir = 'rtl';
			});
		});

		await publishLoop(requestUtils, page, {
			title: 'Layouts - RTL end',
			blockId: 'e2e-rtl-end',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-has-script/);

		// Under RTL a slide's place is three rounded numbers, and at most
		// widths the last step back fell a pixel short of the end, where the
		// snap put the carousel back. Some width in this range did so. Each
		// press waits out the one before, which an arrow counts on from for
		// a while.
		const stuck = [];

		for (let width = 600; width <= 610; width++) {
			await list.evaluate((node, frame) => {
				node.parentElement.style.width = `${frame}px`;
				node.scrollTo({ left: -node.scrollWidth, behavior: 'instant' });
			}, width);
			await settle(list);

			const end = await list.evaluate((node) => node.scrollLeft);

			await page.locator(PREV_ARROW).click();
			await settle(list);

			if (end === (await list.evaluate((node) => node.scrollLeft))) {
				stuck.push(width);
			}
		}

		expect(stuck).toEqual([]);
	});

	test('an RTL carousel keeps the thumbnail of its slide in the middle of the strip', async ({
		page,
		requestUtils,
	}) => {
		// Narrow enough for the strip to overflow, so it has to scroll.
		await page.setViewportSize({ width: 360, height: 800 });
		await page.addInitScript(() => {
			document.addEventListener('readystatechange', () => {
				document.documentElement.dir = 'rtl';
			});
		});

		await publishLoop(requestUtils, page, {
			title: 'Layouts - thumbnails under RTL',
			blockId: 'e2e-thumbnails-rtl',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
			carousel: ['loop-carousel-next', 'loop-carousel-thumbnails'],
		});

		const thumbs = page.locator('.vp-block-loop-carousel-thumb');
		// How far the current thumbnail's middle is from the strip's.
		const offCentre = () =>
			thumbs.evaluateAll((nodes) => {
				const thumb = nodes.find(
					(node) => 'true' === node.getAttribute('aria-current')
				);
				const strip = thumb.parentElement.getBoundingClientRect();
				const box = thumb.getBoundingClientRect();

				return Math.round(
					box.left + box.width / 2 - (strip.left + strip.width / 2)
				);
			});

		await page.locator(NEXT_ARROW).click();
		await page.locator(NEXT_ARROW).click();
		await page.locator(NEXT_ARROW).click();

		await expect
			.poll(() =>
				thumbs.evaluateAll((nodes) =>
					nodes.findIndex(
						(node) => 'true' === node.getAttribute('aria-current')
					)
				)
			)
			.toBe(3);
		await expect.poll(offCentre).toBe(0);
	});

	test('the progress bar reaches the last slide when an effect overflows the track', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - progress with overflowing cards',
			blockId: 'e2e-carousel-progress-overflow',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselEffect: 'fade',
			},
			carousel: [['loop-carousel-indicator', { indicator: 'progress' }]],
		});

		const list = page.locator(LIST);
		const bar = page.locator(`${NAV} [role="slider"]`);

		await expect(list).toHaveClass(/re-carousel/);
		await page.addStyleTag({
			content: `${ITEM}:last-child .wp-block-visual-portfolio-item-template__card { scale: 1.6 }`,
		});
		await bar.press('End');
		await expect(bar).toHaveAttribute('aria-valuetext', 'Slide 6 of 6');
		await expect(bar).toHaveAttribute('aria-valuenow', '100');
		await expect
			.poll(() =>
				bar.evaluate(
					(node) =>
						node.clientWidth - node.firstElementChild.clientWidth
				)
			)
			.toBe(0);
	});

	test('the progress bar can be dragged and steered by the keyboard', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel scrub',
			blockId: 'e2e-carousel-scrub',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: [['loop-carousel-indicator', { indicator: 'progress' }]],
		});

		const list = page.locator(LIST);
		const bar = page.locator('.vp-block-loop-carousel-indicator--progress');
		const position = () => list.evaluate((node) => node.scrollLeft);

		// A bar that can be taken hold of is a slider and not a progress bar:
		// nothing would offer a visitor the arrow keys of a progress bar.
		await expect(bar).toHaveAttribute('role', 'slider');
		await expect(bar).toHaveAttribute('tabindex', '0');
		await expect(bar).toHaveAttribute(
			'aria-valuetext',
			`Slide 1 of ${IMAGES_COUNT}`
		);

		// Dragged to the far end, the carousel goes with it.
		const box = await bar.boundingBox();

		await page.mouse.move(box.x + 4, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, {
			steps: 8,
		});
		await page.mouse.up();

		await expect.poll(position, { timeout: 10000 }).toBeGreaterThan(0);

		// Let go, the carousel rests on a slide rather than between two.
		await expect
			.poll(
				() =>
					list.evaluate((node) => {
						const items = node.children;
						const step = items[1].offsetLeft - items[0].offsetLeft;

						return Math.abs(node.scrollLeft % step) < 2;
					}),
				{ timeout: 10000 }
			)
			.toBe(true);

		// And the keyboard steps it, which is the whole point of the role.
		await page.keyboard.press('Home');
		await expect.poll(position, { timeout: 10000 }).toBe(0);

		await bar.focus();
		await page.keyboard.press('ArrowRight');
		await expect.poll(position, { timeout: 10000 }).toBeGreaterThan(0);
	});

	test('a free-scrolling carousel keeps its position when the bar is released', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - free-scrolling carousel scrub',
			blockId: 'e2e-carousel-free-scroll-scrub',
			images: await getShapedImages(requestUtils),
			layout: {
				layoutType: 'carousel',
				carouselAutoWidth: true,
				carouselSlideHeight: '400px',
				carouselFreeScroll: true,
			},
			carousel: [['loop-carousel-indicator', { indicator: 'progress' }]],
		});

		const list = page.locator(LIST);
		const bar = page.locator(`${NAV} [role="slider"]`);
		await expect(list).toHaveClass(/re-carousel/);
		await bar.scrollIntoViewIfNeeded();

		const box = await bar.boundingBox();
		const y = box.y + box.height / 2;
		const position = () => list.evaluate((node) => node.scrollLeft);

		await page.mouse.move(box.x + 1, y);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width * 0.53, y);
		await settle(list);
		const held = await position();
		expect(held).toBeGreaterThan(0);

		await page.mouse.up();
		await settle(list);
		expect(Math.abs((await position()) - held)).toBeLessThan(2);
	});

	test('a carousel that moves on its own can be stopped', async ({
		page,
		requestUtils,
	}) => {
		// Playwright asks for less motion by default, and a carousel that was
		// asked for less motion never runs on its own.
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel autoplay stop',
			blockId: 'e2e-carousel-autoplay-stop',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselAutoplay: true,
				carouselAutoplayDelay: 2,
			},
			carousel: ['loop-carousel-autoplay', 'loop-carousel-indicator'],
		});

		const list = page.locator(LIST);
		const button = page.locator('.vp-block-loop-carousel-autoplay');
		const position = () => list.evaluate((node) => node.scrollLeft);

		// A carousel with autoplay wakes the button, the way a carousel wakes
		// an arrow. Its label names what a press does next, the way the button
		// of a player does.
		await expect(button).toBeVisible();
		await expect(button).toHaveAttribute('aria-label', 'Stop the carousel');
		await expect(button).not.toHaveAttribute('aria-pressed');

		// Stopped, the button offers to start the carousel again.
		await button.click();
		await expect(button).toHaveAttribute(
			'aria-label',
			'Start the carousel'
		);

		// And the indicator stops drawing a wait: a half filled pill on a
		// stopped carousel is a countdown that never ends.
		const fill = page.locator(
			'.vp-block-loop-carousel-dot[aria-current="true"] .vp-block-loop-carousel-dot-progress'
		);

		await expect
			.poll(
				() =>
					fill.evaluate((node) => node.getBoundingClientRect().width),
				{ timeout: 10000 }
			)
			.toBe(0);

		// The pointer is off the carousel and a whole delay has passed, and it
		// has still not moved.
		await page.mouse.move(0, 0);
		await page.waitForTimeout(2600);
		await expect.poll(position, { timeout: 1000 }).toBe(0);

		// A script releasing a hold of its own does not undo it. The Pro
		// lightbox holds autoplay while it is open and releases it on close,
		// and a carousel the visitor stopped must stay stopped through that.
		await list.dispatchEvent('vp-carousel-autoplay', {
			detail: { playing: true },
		});
		await page.waitForTimeout(2600);
		await expect.poll(position, { timeout: 1000 }).toBe(0);
		await expect(button).toHaveAttribute(
			'aria-label',
			'Start the carousel'
		);

		// And pressing it again lets the carousel run on.
		await button.click();
		await expect(button).toHaveAttribute('aria-label', 'Stop the carousel');
		await page.mouse.move(0, 0);
		await expect.poll(position, { timeout: 10000 }).toBeGreaterThan(0);
	});

	test('a play and pause button beside a carousel that never runs stays hidden', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel autoplay absent',
			blockId: 'e2e-carousel-autoplay-absent',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: ['loop-carousel-next', 'loop-carousel-autoplay'],
		});

		// The arrow wakes, because there is a carousel to move.
		await expect(page.locator(NEXT_ARROW)).toBeVisible();

		// The button does not: there is no autoplay for it to stop, and a
		// control that cannot do anything stays out of the way.
		await expect(
			page.locator('.vp-block-loop-carousel-autoplay')
		).toBeHidden();
	});

	test('an arrow can move a whole frame', async ({ page, requestUtils }) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel group step',
			blockId: 'e2e-carousel-group-step',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselSlidesPerGroup: 2,
			},
			carousel: [
				'loop-carousel-previous',
				'loop-carousel-indicator',
				'loop-carousel-next',
			],
		});

		const dots = page.locator(`${NAV} ${DOT}`);
		const next = page.locator(NEXT_ARROW);
		const prev = page.locator(PREV_ARROW);
		const current = () =>
			dots.evaluateAll((nodes) =>
				nodes.findIndex(
					(dot) => 'true' === dot.getAttribute('aria-current')
				)
			);

		// A dot per frame rather than per slide: the slides in between are
		// scrolled past, and a dot for one of them would do nothing.
		await expect(dots).toHaveCount(IMAGES_COUNT / 2);
		await expect.poll(current, { timeout: 10000 }).toBe(0);

		// A swipe comes to rest where an arrow leaves the carousel: only the
		// slides that begin a frame are snap targets. The last two slides
		// share the same stop at the end of the carousel.
		await expect
			.poll(
				() =>
					page
						.locator(`${LIST} > ${ITEM}`)
						.evaluateAll((nodes) =>
							nodes.map((node) =>
								window.getComputedStyle(node)
									.scrollSnapAlign === 'none'
									? '-'
									: 'S'
							)
						),
				{ timeout: 10000 }
			)
			.toEqual(['S', '-', 'S', '-', 'S', '-']);

		// Two slides a press rather than one, which is one frame along.
		await next.click();
		await expect.poll(current, { timeout: 10000 }).toBe(1);

		await next.click();
		await expect.poll(current, { timeout: 10000 }).toBe(2);
		await expect(next).toBeDisabled();

		// And back the same way.
		await prev.click();
		await expect.poll(current, { timeout: 10000 }).toBe(1);
	});

	test('an indicator names the frames a carousel steps between', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel grouped dots',
			blockId: 'e2e-carousel-grouped-dots',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselSlidesPerGroup: 2,
			},
			carousel: ['loop-carousel-indicator'],
		});

		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);

		// Three frames of two slides, so three dots - one per place the
		// carousel can come to rest. A dot for a slide it scrolls past is a
		// dot that does nothing when pressed.
		await expect(dots).toHaveCount(IMAGES_COUNT / 2);
		await expect
			.poll(
				() =>
					dots.evaluateAll((nodes) =>
						nodes.map((dot) => dot.dataset.vpSlide)
					),
				{ timeout: 10000 }
			)
			.toEqual(['0', '2', '4']);

		// And each of them takes the carousel to its frame.
		await dots.nth(1).click();
		await expect
			.poll(() => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBeGreaterThan(0);
		await expect
			.poll(
				() =>
					dots.evaluateAll((nodes) =>
						nodes.findIndex(
							(dot) => 'true' === dot.getAttribute('aria-current')
						)
					),
				{ timeout: 10000 }
			)
			.toBe(1);
	});

	test('a step wider than the slides left still reaches the end', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel group clamp',
			blockId: 'e2e-carousel-group-clamp',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 4,
				// A step wider than the slides left to take - four a press, two
				// to go: asking for a slide off the end used to be refused
				// outright, and the arrow did nothing at all.
				carouselSlidesPerGroup: 4,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);
		const next = page.locator(NEXT_ARROW);
		const prev = page.locator(PREV_ARROW);
		const atEnd = () =>
			list.evaluate(
				(node) =>
					node.scrollLeft >= node.scrollWidth - node.clientWidth - 1
			);

		await expect(prev).toBeDisabled();

		await next.click();
		await expect.poll(atEnd, { timeout: 10000 }).toBe(true);
		await expect(next).toBeDisabled();

		await prev.click();
		await expect
			.poll(() => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBe(0);
	});

	test('the dots follow the places of a narrower screen', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel dots narrow',
			blockId: 'e2e-carousel-dots-narrow',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				// A step of a screenful, which is where the places move with
				// the columns.
				carouselSlidesPerGroup: 0,
			},
			carousel: ['loop-carousel-indicator'],
		});

		const dots = page.locator(`${NAV} ${DOT}`);
		const places = () =>
			dots.evaluateAll((nodes) =>
				nodes.map((dot) => dot.dataset.vpSlide)
			);

		// Six slides three at a time are two frames.
		await expect.poll(places, { timeout: 10000 }).toEqual(['0', '3']);

		// Two at a time on a narrower screen are three, and the dots are the
		// new places rather than the ones of the frame before.
		await page.setViewportSize({ width: 700, height: 900 });

		await expect.poll(places, { timeout: 10000 }).toEqual(['0', '2', '4']);
		await expect(dots.first()).toHaveAttribute('aria-current', 'true');
	});

	test('an arrow moves no further than the slides a phone shows', async ({
		page,
		requestUtils,
	}) => {
		// Four across steps down to one on a phone, and three slides a press
		// would skip two nobody saw.
		await page.setViewportSize({ width: 390, height: 900 });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel group on a phone',
			blockId: 'e2e-carousel-group-phone',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 4,
				carouselSlidesPerGroup: 3,
			},
			carousel: ['loop-carousel-indicator', 'loop-carousel-next'],
		});

		const dots = page.locator(`${NAV} ${DOT}`);

		await expect
			.poll(
				() =>
					dots.evaluateAll((nodes) =>
						nodes.map((dot) => dot.dataset.vpSlide)
					),
				{ timeout: 10000 }
			)
			.toEqual(['0', '1', '2', '3', '4', '5']);

		await page.locator(NEXT_ARROW).click();
		await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true', {
			timeout: 10000,
		});
	});

	test('a peek leaves a phone most of the slide', async ({
		page,
		requestUtils,
	}) => {
		await page.setViewportSize({ width: 390, height: 900 });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel peek on a phone',
			blockId: 'e2e-carousel-peek-phone',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselPeek: 200,
				style: { spacing: { blockGap: '0' } },
			},
		});

		const frame = await page.locator(FRAME).boundingBox();
		const slide = await page
			.locator(`${LIST} > ${ITEM}`)
			.first()
			.boundingBox();

		// A quarter of the frame at most, so three quarters stay the slide's.
		expect(slide.width).toBeGreaterThanOrEqual(frame.width * 0.75 - 1);
		expect(slide.width).toBeLessThan(frame.width);
	});

	test('a manual count steps down at the editor screens', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - ladder at the editor screens',
			blockId: 'e2e-ladder-screens',
			images,
			layout: {
				layoutType: 'grid',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 4,
			},
		});

		const columns = async () =>
			new Set((await getItemBoxes(page)).map(({ x }) => Math.round(x)))
				.size;

		// A tablet at the theme's breakpoints, 480px to 782px by default: two
		// columns, at a width the old 576px step stacked to one.
		await page.setViewportSize({ width: 540, height: 900 });
		await expect.poll(columns, { timeout: 10000 }).toBe(2);

		await page.setViewportSize({ width: 390, height: 900 });
		await expect.poll(columns, { timeout: 10000 }).toBe(1);
	});

	test('a gap set for a screen applies on that screen alone', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - gap per screen',
			blockId: 'e2e-gap-per-screen',
			images,
			layout: {
				layoutType: 'grid',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				style: {
					spacing: { blockGap: '40px' },
					'@tablet': { spacing: { blockGap: '10px' } },
				},
			},
		});

		const list = page.locator(LIST);
		const gaps = () =>
			list.evaluate((node) => {
				const styles = window.getComputedStyle(node);

				return [styles.columnGap, styles.rowGap];
			});

		await expect.poll(gaps, { timeout: 10000 }).toEqual(['40px', '40px']);

		await page.setViewportSize({ width: 600, height: 900 });
		await expect.poll(gaps, { timeout: 10000 }).toEqual(['10px', '10px']);

		// A phone has no gap of its own, and the editor's screens are ranges:
		// it keeps the desktop's rather than the tablet's.
		await page.setViewportSize({ width: 390, height: 900 });
		await expect.poll(gaps, { timeout: 10000 }).toEqual(['40px', '40px']);
	});

	test('a counter names the slide on screen and how many there are', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel counter',
			blockId: 'e2e-carousel-counter',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: [
				'loop-carousel-previous',
				['loop-carousel-indicator', { indicator: 'counter' }],
				'loop-carousel-next',
			],
		});

		const counter = page.locator(
			`${NAV} .vp-block-loop-carousel-indicator--counter`
		);
		const current = counter.locator(
			'.vp-block-loop-carousel-counter-current'
		);

		// Counted from one, the way a visitor counts.
		await expect(current).toHaveText('1');
		await expect(
			counter.locator('.vp-block-loop-carousel-counter-total')
		).toHaveText(String(IMAGES_COUNT));

		await page.locator(NEXT_ARROW).click();
		await expect(current).toHaveText('2');

		await page.locator(PREV_ARROW).click();
		await expect(current).toHaveText('1');
	});

	test('a carousel with no items shows none of its controls', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - empty carousel controls',
			blockId: 'e2e-carousel-empty-controls',
			images: [],
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: [
				'loop-carousel-previous',
				['loop-carousel-indicator', { indicator: 'counter' }],
				'loop-carousel-indicator',
				['loop-carousel-indicator', { indicator: 'progress' }],
				'loop-carousel-next',
			],
		});

		const list = page.locator(LIST);
		const row = page.locator(NAV);
		const visibleControls = page.locator(
			`${CAROUSEL} [data-vp-carousel-control]:visible`
		);

		// The server renders every control switched off, so nothing can be read
		// from them until the module has run: it writes the dot count right
		// after it has decided what to wake.
		await expect
			.poll(() =>
				page
					.locator(`${NAV} .vp-block-loop-carousel-indicator--dots`)
					.evaluate((node) =>
						node.style.getPropertyValue('--vp-carousel-dots-count')
					)
			)
			.toBe('0');
		await expect(visibleControls).toHaveCount(0);

		// A region swap keeps the list and announces itself, so a search that
		// finds something brings the controls back and one that finds nothing
		// puts them away again.
		const swapItems = (count) =>
			list.evaluate(
				(node, swap) => {
					node.replaceChildren(
						...Array.from({ length: swap.count }, () => {
							const item = document.createElement('li');

							item.className = swap.className;

							return item;
						})
					);
					node.dispatchEvent(new window.CustomEvent('vp-relayout'));
				},
				{ count, className: ITEM.slice(1) }
			);

		await swapItems(2);
		await expect(row).toBeVisible();
		await expect(
			row.locator('.vp-block-loop-carousel-counter-total')
		).toHaveText('2');

		await swapItems(0);
		await expect(visibleControls).toHaveCount(0);
	});

	test('a counter in the editor says why an empty carousel shows no count', async ({
		page,
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Layouts - empty editor counter',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				imagesQuery: { images: [] },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: { layoutType: 'carousel' },
					innerBlocks: [{ name: 'visual-portfolio/item-image' }],
				},
				{
					name: 'visual-portfolio/loop-carousel-nav',
					innerBlocks: [
						{
							name: 'visual-portfolio/loop-carousel-indicator',
							attributes: { indicator: 'counter' },
						},
					],
				},
			],
		});

		const counter = getEditorCanvas(page, editor).locator(
			'.vp-block-loop-carousel-indicator--counter'
		);

		await expect(counter).toHaveText(
			'The gallery is empty, so the page shows no count.',
			{ timeout: 20000 }
		);
		await expect(counter).toBeVisible();
	});

	test('only the previous and destination dots change size on a distant jump', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel dot sizes',
			blockId: 'e2e-carousel-dot-sizes',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
			carousel: ['loop-carousel-indicator'],
		});

		const dots = page.locator(`${NAV} ${DOT}`);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		const widths = () =>
			dots.evaluateAll((nodes) =>
				nodes.map((dot) =>
					Math.round(
						dot
							.querySelector('.vp-block-loop-carousel-dot-value')
							.getBoundingClientRect().width
					)
				)
			);
		await expect.poll(widths).toEqual([18, 6, 6, 6, 6, 6]);

		const watching = dots.evaluateAll(async (nodes) => {
			const frames = [];
			for (let frame = 0; frame < 60; frame += 1) {
				frames.push(
					nodes.map((dot) => {
						const mark = dot
							.querySelector('.vp-block-loop-carousel-dot-value')
							.getBoundingClientRect();
						return {
							width: mark.width,
							left: mark.left,
							right: mark.right,
						};
					})
				);
				await new Promise((resolve) =>
					window.requestAnimationFrame(resolve)
				);
			}
			return frames;
		});
		await dots.last().click();
		await page.locator(LIST).evaluate((list) => {
			list.dispatchEvent(
				new CustomEvent('scrollsnapchanging', {
					detail: { snapTargetInline: list.children[1] },
				})
			);
		});
		const frames = await watching;
		for (const frame of frames) {
			for (let index = 1; index < IMAGES_COUNT - 1; index += 1) {
				expect(frame[index].width).toBeCloseTo(6, 3);
			}
			for (let index = 1; index < IMAGES_COUNT; index += 1) {
				expect(
					Math.abs(frame[index].left - frame[index - 1].right - 8)
				).toBeLessThan(0.2);
			}
		}
		expect(
			frames.some((frame) => frame[0].width > 6 && frame[0].width < 18)
		).toBe(true);
		expect(
			frames.some((frame) => frame[5].width > 6 && frame[5].width < 18)
		).toBe(true);
		await expect.poll(widths).toEqual([6, 6, 6, 6, 6, 18]);
	});

	test('a multi-slide scroll skips intermediate active dots', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel dots after scrolling',
			blockId: 'e2e-carousel-dots-scroll',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
			carousel: ['loop-carousel-indicator'],
		});
		const dots = page.locator(`${NAV} ${DOT}`);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		await expect(dots.first()).toHaveAttribute('aria-current', 'true');
		const seen = await page.locator(LIST).evaluate(async (list) => {
			const dots = Array.from(
				list
					.closest('.vp-block-loop')
					.querySelectorAll('.vp-block-loop-carousel-dot')
			);
			const active = [];
			let scrolls = 0;
			list.addEventListener('scroll', () => {
				scrolls += 1;
			});
			list.scrollTo({ left: list.scrollWidth, behavior: 'smooth' });
			const started = window.performance.now();
			while (window.performance.now() - started < 2000) {
				active.push(
					dots.findIndex(
						(dot) => dot.getAttribute('aria-current') === 'true'
					)
				);
				await new Promise((resolve) =>
					window.requestAnimationFrame(resolve)
				);
			}
			return { active: [...new Set(active)], scrolls };
		});
		expect(seen.scrolls).toBeGreaterThan(5);
		expect(seen.active).toEqual([0, 5]);
		await expect(dots.last()).toHaveAttribute('aria-current', 'true');
	});

	test('a swipe selects its final dot before the throw arrives @webkit', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel swipe destination',
			blockId: 'e2e-carousel-swipe-destination',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
			},
			carousel: ['loop-carousel-indicator'],
		});
		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);
		await expect(list).toHaveClass(/\bre-carousel\b/);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		const release = await list.evaluateHandle((node) => {
			const dots = Array.from(
				node
					.closest('.vp-block-loop')
					.querySelectorAll('.vp-block-loop-carousel-dot')
			);
			const snapshot = {};
			const recordRelease = () => {
				snapshot.active = dots.findIndex(
					(dot) => dot.getAttribute('aria-current') === 'true'
				);
				snapshot.remaining =
					node.scrollWidth - node.clientWidth - node.scrollLeft;
			};
			window.addEventListener(
				'pointerdown',
				() => {
					// Reuse registers its window pointerup listener on first input.
					window.addEventListener('pointerup', recordRelease, {
						once: true,
					});
				},
				{ once: true }
			);
			return snapshot;
		});
		const box = await list.boundingBox();
		await page.mouse.move(box.x + box.width - 40, box.y + 80);
		await page.mouse.down();
		await page.mouse.move(box.x + 40, box.y + 80, { steps: 20 });
		await page.mouse.up();
		const released = await release.jsonValue();
		expect(released.active).toBe(3);
		expect(released.remaining).toBeGreaterThan(20);
		await settle(list);
		await expect(dots.nth(released.active)).toHaveAttribute(
			'aria-current',
			'true'
		);
	});

	test('a touch swipe skips intermediate dots', async ({
		browser,
		requestUtils,
	}) => {
		const context = await browser.newContext({
			viewport: { width: 960, height: 700 },
			hasTouch: true,
			isMobile: true,
		});
		const page = await context.newPage();
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel touch destination',
			blockId: 'e2e-carousel-touch-destination',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
			},
			carousel: ['loop-carousel-indicator'],
		});
		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		await list.scrollIntoViewIfNeeded();
		await list.evaluate((node) => {
			window.touchDots = [0];
			new MutationObserver(() => {
				const active = Array.from(
					node
						.closest('.vp-block-loop')
						.querySelectorAll('.vp-block-loop-carousel-dot')
				).findIndex(
					(dot) => dot.getAttribute('aria-current') === 'true'
				);
				window.touchDots.push(active);
			}).observe(node.closest('.vp-block-loop'), {
				subtree: true,
				attributes: true,
				attributeFilter: ['aria-current'],
			});
		});
		const box = await list.boundingBox();
		const cdp = await context.newCDPSession(page);
		const distance = await list.evaluate(
			(node) => node.children[2].offsetLeft - node.children[0].offsetLeft
		);
		const x = box.x + box.width - 32;
		const y = box.y + box.height / 2;
		await cdp.send('Input.dispatchTouchEvent', {
			type: 'touchStart',
			touchPoints: [{ x, y }],
		});
		for (let step = 1; step <= 30; step += 1) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchMove',
				touchPoints: [{ x: x - (distance * step) / 30, y }],
			});
			await page.evaluate(
				() => new Promise(window.requestAnimationFrame)
			);
		}
		// Hold before lifting so the browser snaps without an inertial throw.
		await page.waitForTimeout(200);
		await cdp.send('Input.dispatchTouchEvent', {
			type: 'touchEnd',
			touchPoints: [],
		});
		await expect(dots.nth(2)).toHaveAttribute('aria-current', 'true');
		await settle(list);
		expect(
			await page.evaluate(() => [...new Set(window.touchDots)])
		).toEqual([0, 2]);
		await context.close();
	});

	test('a cancelled gesture releases dot updates', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel cancelled gesture',
			blockId: 'e2e-carousel-cancelled-gesture',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
			carousel: ['loop-carousel-indicator'],
		});
		const list = page.locator(LIST);
		const dots = page.locator(`${NAV} ${DOT}`);
		await expect(list).toHaveClass(/\bre-carousel\b/);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		const box = await list.boundingBox();
		await page.mouse.move(box.x + 100, box.y + 80);
		await page.mouse.down();
		await page.evaluate(() => window.dispatchEvent(new Event('blur')));
		await list.evaluate((node) =>
			node.scrollTo({ left: node.scrollWidth, behavior: 'instant' })
		);
		await expect(dots.last()).toHaveAttribute('aria-current', 'true');
		await page.mouse.up();
		await dots.first().click();
		await list.scrollIntoViewIfNeeded();
		const resetBox = await list.boundingBox();
		const visibleTop = Math.max(0, resetBox.y);
		const visibleBottom = Math.min(
			page.viewportSize().height,
			resetBox.y + resetBox.height
		);
		await page.mouse.move(
			resetBox.x + 100,
			(visibleTop + visibleBottom) / 2
		);
		await list.evaluate((node) => {
			node.addEventListener(
				'pointerdown',
				({ pointerId, pointerType }) => {
					window.cancelCarouselPointer = () => {
						window.dispatchEvent(
							new PointerEvent('pointercancel', {
								pointerId,
								pointerType,
							})
						);
					};
				},
				{ once: true }
			);
		});
		await page.mouse.down();
		await page.evaluate(() => window.cancelCarouselPointer());
		await list.evaluate((node) =>
			node.scrollTo({ left: node.scrollWidth, behavior: 'instant' })
		);
		await expect(dots.last()).toHaveAttribute('aria-current', 'true');
		await page.mouse.up();
	});

	test('interrupted dot transitions preserve the gap', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel dot reversal',
			blockId: 'e2e-carousel-dot-reversal',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
			carousel: ['loop-carousel-indicator'],
		});
		const dots = page.locator(`${NAV} ${DOT}`);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		await expect
			.poll(() =>
				dots
					.first()
					.locator('.vp-block-loop-carousel-dot-value')
					.evaluate((mark) => mark.getBoundingClientRect().width)
			)
			.toBe(18);
		await dots.last().click();
		await page.waitForFunction((selector) => {
			const width = document
				.querySelector(selector)
				.getBoundingClientRect().width;
			return width > 6 && width < 18;
		}, `${NAV} ${DOT} .vp-block-loop-carousel-dot-value`);
		await dots.nth(3).click();
		const gaps = await dots.evaluateAll(async (nodes) => {
			const gaps = [];
			for (let frame = 0; frame < 40; frame += 1) {
				const boxes = nodes.map((dot) =>
					dot
						.querySelector('.vp-block-loop-carousel-dot-value')
						.getBoundingClientRect()
				);
				gaps.push(
					...boxes
						.slice(1)
						.map((box, index) => box.left - boxes[index].right)
				);
				await new Promise((resolve) =>
					window.requestAnimationFrame(resolve)
				);
			}
			return gaps;
		});
		expect(Math.max(...gaps.map((gap) => Math.abs(gap - 8)))).toBeLessThan(
			0.1
		);
		await dots.first().click();
		await expect
			.poll(() =>
				dots.evaluateAll((nodes) =>
					nodes.map((dot) =>
						Math.round(
							dot
								.querySelector(
									'.vp-block-loop-carousel-dot-value'
								)
								.getBoundingClientRect().width
						)
					)
				)
			)
			.toEqual([18, 6, 6, 6, 6, 6]);
		await expect(dots.first()).toHaveAttribute('aria-current', 'true');
	});

	test('a standalone overlay dot row keeps its width during interruptions', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		const content = getLoopMarkup({
			blockId: 'e2e-carousel-standalone-dots',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
			carousel: ['loop-carousel-indicator'],
			carouselOverlay: true,
		})
			.replace('<!-- wp:visual-portfolio/loop-carousel-nav -->', '')
			.replace('<!-- /wp:visual-portfolio/loop-carousel-nav -->', '');
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - standalone overlay dots',
				status: 'publish',
				content,
			},
		});
		pageIds.push(created.id);
		await page.goto(created.link, { waitUntil: 'domcontentloaded' });
		const dots = page.locator(DOT);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		await expect
			.poll(() =>
				dots
					.first()
					.locator('.vp-block-loop-carousel-dot-value')
					.evaluate((mark) => mark.getBoundingClientRect().width)
			)
			.toBe(18);
		const frames = await dots.evaluateAll(async (nodes) => {
			const row = nodes[0].parentElement;
			const frames = [];
			nodes[5].click();
			window.setTimeout(() => nodes[3].click(), 80);
			window.setTimeout(() => nodes[5].click(), 140);
			for (let frame = 0; frame < 60; frame += 1) {
				const box = row.getBoundingClientRect();
				frames.push({ width: box.width, left: box.left });
				await new Promise((resolve) =>
					window.requestAnimationFrame(resolve)
				);
			}
			return frames;
		});
		const widths = frames.map((frame) => frame.width);
		const positions = frames.map((frame) => frame.left);
		expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.1);
		expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(
			0.1
		);
	});

	test('the active mark stays centred inside a padded indicator', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel filled dots',
			blockId: 'e2e-carousel-filled-dots',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: [
				[
					'loop-carousel-indicator',
					{ className: 'is-style-filled', maxDots: 3 },
				],
				'loop-carousel-next',
			],
		});

		const row = page.locator(
			`${NAV} .vp-block-loop-carousel-indicator--dots`
		);

		await expect(row).toHaveClass(/is-style-filled/);

		const offset = () =>
			row.evaluate((node) => {
				const mark = node.querySelector(
					'.vp-block-loop-carousel-dot[aria-current="true"] .vp-block-loop-carousel-dot-value'
				);
				const dot = node.querySelector(
					'.vp-block-loop-carousel-dot[aria-current="true"]'
				);

				if (!mark || !dot) {
					return null;
				}

				const pill = mark.getBoundingClientRect();
				const button = dot.getBoundingClientRect();

				return Math.round(
					pill.left +
						pill.width / 2 -
						(button.left + button.width / 2)
				);
			});

		await expect.poll(offset, { timeout: 10000 }).toBe(0);

		await page.locator(NEXT_ARROW).click();
		await expect.poll(offset, { timeout: 10000 }).toBe(0);
		await row.locator(DOT).last().press('Enter');
		const clipped = () =>
			row.evaluate((node) => {
				const box = node.getBoundingClientRect();
				const mark = node
					.querySelector(
						'.vp-block-loop-carousel-dot[aria-current="true"] .vp-block-loop-carousel-dot-value'
					)
					.getBoundingClientRect();
				return mark.left < box.left || mark.right > box.right;
			});
		await expect.poll(clipped).toBe(false);
	});

	test('the active dot stands out on a dark section with light text', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - carousel dots on a dark section',
				status: 'publish',
				content: [
					'<!-- wp:group {"style":{"color":{"background":"#000000","text":"#ffffff"}}} -->',
					'<div class="wp-block-group has-text-color has-background" style="color:#ffffff;background-color:#000000">',
					getLoopMarkup({
						blockId: 'e2e-carousel-dots-dark',
						images,
						layout: {
							layoutType: 'carousel',
							layoutColumnsMode: 'manual',
							layoutColumnCount: 2,
							carouselAutoplay: true,
							carouselAutoplayDelay: 10,
						},
						carousel: [
							'loop-carousel-autoplay',
							'loop-carousel-indicator',
						],
					}),
					'</div>',
					'<!-- /wp:group -->',
				].join(''),
			},
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil: 'domcontentloaded' });

		const marks = page.locator(`${NAV} .vp-block-loop-carousel-dot-value`);

		await expect(marks).toHaveCount(IMAGES_COUNT);

		// Contrast ratios of the marks as painted over the black section.
		const contrast = () =>
			marks.evaluateAll((nodes) => {
				const context = document
					.createElement('canvas')
					.getContext('2d', { willReadFrequently: true });
				const luminance = (...colors) => {
					for (const color of ['#000', ...colors]) {
						context.fillStyle = color;
						context.fillRect(0, 0, 1, 1);
					}

					const [r, g, b] = [
						...context.getImageData(0, 0, 1, 1).data,
					].map((value) => {
						const channel = value / 255;

						return channel <= 0.04045
							? channel / 12.92
							: ((channel + 0.055) / 1.055) ** 2.4;
					});

					return 0.2126 * r + 0.7152 * g + 0.0722 * b;
				};
				const ratio = (first, second) =>
					(Math.max(first, second) + 0.05) /
					(Math.min(first, second) + 0.05);
				const background = (node) =>
					window.getComputedStyle(node).backgroundColor;
				const active = nodes.find((node) =>
					node.closest('[aria-current="true"]')
				);
				const resting = nodes.find(
					(node) => !node.closest('[aria-current="true"]')
				);
				const track = background(active);
				const progress = background(active.firstElementChild);

				return {
					activeToResting: ratio(
						luminance(track),
						luminance(background(resting))
					),
					progressToTrack: ratio(
						luminance(track, progress),
						luminance(track)
					),
					restingToSection: ratio(
						luminance(background(resting)),
						luminance()
					),
				};
			});

		// While the carousel runs, the active dot is a track that fills up.
		await expect(page.locator(CAROUSEL)).toHaveClass(
			/vp-carousel-is-playing/
		);
		await expect
			.poll(async () => (await contrast()).progressToTrack)
			.toBeGreaterThan(3);
		expect((await contrast()).restingToSection).toBeGreaterThan(1.5);

		// Stopped, it is a solid mark.
		await page.locator('.vp-block-loop-carousel-autoplay').click();
		await expect
			.poll(async () => (await contrast()).activeToResting)
			.toBeGreaterThan(3);
	});

	test('an indicator given a window slides its dots under it', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel dot window',
			blockId: 'e2e-carousel-dot-window',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
			carousel: [
				'loop-carousel-previous',
				['loop-carousel-indicator', { maxDots: 3 }],
				'loop-carousel-next',
			],
		});

		const dots = page.locator(`${NAV} ${DOT}`);
		const indicator = page.locator(
			`${NAV} .vp-block-loop-carousel-indicator--dots`
		);

		// Every slide keeps a dot of its own: the window only moves them, so
		// each one is still a button naming a slide and still reachable by
		// keyboard.
		await expect(dots).toHaveCount(IMAGES_COUNT);
		await expect(indicator).toHaveClass(/is-collapsed/);

		const shift = () =>
			indicator.evaluate((node) =>
				Math.round(
					parseFloat(
						node.style.getPropertyValue('--vp-carousel-dots-shift')
					) || 0
				)
			);

		// How many dots are drawn full size, which is the window itself.
		const whole = () =>
			dots.evaluateAll(
				(nodes) =>
					nodes.filter(
						(dot) =>
							!dot.classList.contains('is-edge') &&
							!dot.classList.contains('is-edge-far')
					).length
			);

		// At the start the row is flush: there are no slides before the first
		// one, so nothing shrinks on that side and nothing has moved.
		await expect.poll(shift, { timeout: 10000 }).toBe(0);
		await expect.poll(whole, { timeout: 10000 }).toBeLessThan(IMAGES_COUNT);

		// Every dot the window shows is a full sized target, however small the
		// mark drawn in it: the ones at the edge are what a visitor reaches
		// for to go further, and shrinking the button with the mark left them
		// too small to press.
		await expect
			.poll(
				() =>
					dots.evaluateAll((nodes) =>
						nodes
							.map((dot) =>
								Math.round(dot.getBoundingClientRect().width)
							)
							.filter(Boolean)
					),
				{ timeout: 10000 }
			)
			.toEqual([26, 14, 14, 14, 14, 14]);

		// And pressing one moves the carousel. The row used to slide under the
		// pointer as the dot took focus, which took the dot out from under it
		// between pressing and letting go, so the press never became a click.
		const list = page.locator(LIST);
		const at = () => list.evaluate((node) => Math.round(node.scrollLeft));

		await dots.nth(2).click();
		await expect.poll(at, { timeout: 10000 }).toBeGreaterThan(0);

		const further = await at();

		await dots.nth(1).click();
		await expect.poll(at, { timeout: 10000 }).toBeLessThan(further);

		const current = dots.nth(1);
		const last = dots.last();
		await page.locator(PREV_ARROW).focus();
		await page.keyboard.press('Tab');
		await expect(current).toBeFocused();
		await page.keyboard.press('End');
		await expect(last).toBeFocused();
		await expect(current).toHaveAttribute('aria-current', 'true');
		await expect(indicator.locator('[tabindex="0"]')).toHaveCount(1);
		await expect
			.poll(
				() =>
					last.evaluate((dot) =>
						dot.classList.contains('is-edge-far')
					),
				{ timeout: 10000 }
			)
			.toBe(false);
		await expect.poll(shift, { timeout: 10000 }).toBeLessThan(0);

		await page.keyboard.press('Tab');
		await expect(page.locator(NEXT_ARROW)).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(current).toBeFocused();
		await page.keyboard.press('Home');
		await expect(dots.first()).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(current).toBeFocused();
		await indicator.evaluate((row) => {
			row.dir = 'rtl';
		});
		await page.keyboard.press('ArrowRight');
		await expect(dots.first()).toBeFocused();
		await page.keyboard.press('ArrowLeft');
		await expect(current).toBeFocused();
		await page.keyboard.press('End');
		await page.keyboard.press('Space');
		await expect(last).toHaveAttribute('aria-current', 'true');
	});

	test('autoplay runs only while the carousel is on screen', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		// Pushed below the fold by a tall spacer.
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - carousel autoplay off screen',
				status: 'publish',
				content:
					'<!-- wp:spacer {"height":"3000px"} --><div style="height:3000px" aria-hidden="true" class="wp-block-spacer"></div><!-- /wp:spacer -->' +
					getLoopMarkup({
						blockId: 'e2e-carousel-autoplay-offscreen',
						images,
						layout: {
							layoutType: 'carousel',
							layoutColumnsMode: 'manual',
							layoutColumnCount: 3,
							carouselAutoplay: true,
							carouselAutoplayDelay: 2,
						},
						carousel: ['loop-carousel-indicator'],
					}),
			},
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil: 'domcontentloaded' });

		const carousel = page.locator(CAROUSEL);
		const list = page.locator(LIST);

		await expect(carousel).toHaveClass(/vp-carousel-is-playing/);

		// Out of sight, the clock does not run: longer than a delay later
		// the carousel is still on its first slide.
		await page.waitForTimeout(3000);
		expect(await list.evaluate((node) => node.scrollLeft)).toBe(0);

		// Scrolled into view, it runs on.
		await list.scrollIntoViewIfNeeded();
		await expect
			.poll(async () => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBeGreaterThan(0);
	});

	test('a carousel with no block spacing still lays its slides out', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel no gap',
			blockId: 'e2e-carousel-no-gap',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselRepeat: true,
				// None in the block spacing control is a bare zero.
				style: { spacing: { blockGap: '0' } },
			},
			carousel: ['loop-carousel-next'],
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-layout-carousel/);

		// A zero with a unit: a bare one is a number, and a slide width worked
		// out from it in a `calc()` was invalid, which left the slides their
		// own size.
		await expect(list).toHaveAttribute('style', /--vp-layout-gap:\s*0px/);

		const [frame, first, second] = await Promise.all([
			page.locator(FRAME).boundingBox(),
			list.locator(ITEM).nth(0).boundingBox(),
			list.locator(ITEM).nth(1).boundingBox(),
		]);

		expect(first.width).toBeCloseTo(frame.width / 3, 0);
		expect(second.x).toBeCloseTo(first.x + first.width, 0);
	});

	test('controls inside the item template are laid over the slides', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel overlay',
			blockId: 'e2e-carousel-overlay',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
			carouselOverlay: true,
		});

		const list = page.locator(LIST);
		const next = page.locator(NEXT_ARROW);

		// Rendered once, inside the frame and after the list - not once per
		// item, which is what a block inside the template otherwise is.
		await expect(page.locator(`${FRAME} > ${NAV}`)).toHaveCount(1);
		await expect(page.locator(`${LIST} ${NAV}`)).toHaveCount(0);

		const [frame, prevBox, nextBox] = await Promise.all([
			page.locator(FRAME).boundingBox(),
			page.locator(PREV_ARROW).boundingBox(),
			next.boundingBox(),
		]);

		// Inside the box the slides scroll in, one at either edge of it and
		// both level with its middle.
		expect(prevBox.x).toBeGreaterThanOrEqual(frame.x);
		expect(nextBox.x + nextBox.width).toBeLessThanOrEqual(
			frame.x + frame.width
		);
		expect(nextBox.x).toBeGreaterThan(prevBox.x + prevBox.width);
		expect(prevBox.y + prevBox.height / 2).toBeCloseTo(
			frame.y + frame.height / 2,
			-1
		);

		// And an arrow over the slides still moves them.
		await next.click();
		await expect
			.poll(async () => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBeGreaterThan(0);
	});

	test('autoplay holds its countdown while the pointer rests on the carousel', async ({
		page,
		requestUtils,
	}) => {
		// The suite asks for less motion, and a carousel never runs itself for
		// a visitor who did.
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel autoplay',
			blockId: 'e2e-carousel-autoplay',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselAutoplay: true,
				carouselAutoplayDelay: 2,
			},
			carousel: ['loop-carousel-indicator'],
		});

		const carousel = page.locator(CAROUSEL);

		await expect(carousel).toHaveClass(/vp-carousel-is-playing/);

		const box = await carousel.boundingBox();

		// Every frame of the wait, with the slide it was taken on. Asserting on
		// the shape of the countdown rather than on where it got to by a given
		// moment is what keeps this from being a race.
		const taken = carousel.evaluate(
			(node) =>
				new Promise((resolve) => {
					const list = node.querySelector('ul');
					const frames = [];
					const step = () => {
						frames.push([
							parseFloat(
								node.style.getPropertyValue(
									'--vp-carousel-autoplay-progress'
								)
							) || 0,
							Math.round(list.scrollLeft),
						]);

						if (frames.length < 150) {
							window.requestAnimationFrame(step);
						} else {
							resolve(frames);
						}
					};

					window.requestAnimationFrame(step);
				})
		);

		await page.waitForTimeout(500);
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.waitForTimeout(700);
		await page.mouse.move(1, 1);

		const frames = await taken;

		// The countdown stood still for a while, which is the pause.
		expect(
			frames.filter(
				(frame, index) => index > 0 && frame[0] === frames[index - 1][0]
			).length
		).toBeGreaterThan(10);

		// And it never turned back on a slide it was already counting down -
		// the only place it starts over is the moment it runs out, which is
		// also the moment it moves on.
		const rewound = frames.filter(
			(frame, index) =>
				index > 0 &&
				frame[1] === frames[index - 1][1] &&
				frames[index - 1][0] < 90 &&
				frame[0] < frames[index - 1][0] - 0.5
		);

		expect(rewound).toEqual([]);
	});

	test('autoplay stays held while the pointer crosses a control over the slides', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel autoplay over control',
			blockId: 'e2e-carousel-autoplay-control',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselAutoplay: true,
				carouselAutoplayDelay: 2,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
			carouselOverlay: true,
		});

		const list = page.locator(LIST);
		const next = page.locator(NEXT_ARROW);
		const position = () => list.evaluate((node) => node.scrollLeft);

		await expect(next).toBeVisible();

		const slides = await list.boundingBox();
		const arrow = await next.boundingBox();

		// Onto the slides, over the arrow that sits on them, and back onto
		// the slides. The arrow is inside the frame, so leaving the arrow is
		// not leaving the carousel - and the wait stays held for as long as
		// the pointer rests there.
		await page.mouse.move(slides.x + slides.width / 2, slides.y + 10);
		await page.mouse.move(
			arrow.x + arrow.width / 2,
			arrow.y + arrow.height / 2
		);
		await page.mouse.move(slides.x + slides.width / 2, slides.y + 10);
		await page.waitForTimeout(2800);

		expect(await position()).toBe(0);

		// Off the carousel the wait runs down and the carousel moves on.
		await page.mouse.move(1, 1);
		await expect.poll(position, { timeout: 10000 }).toBeGreaterThan(0);
	});

	test('a mouse press on the slides holds the carousel no longer than the pointer', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel autoplay press',
			blockId: 'e2e-carousel-autoplay-press',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselAutoplay: true,
				carouselAutoplayDelay: 2,
			},
			carousel: ['loop-carousel-indicator'],
		});

		const list = page.locator(LIST);
		const position = () => list.evaluate((node) => node.scrollLeft);

		await expect(page.locator(CAROUSEL)).toHaveClass(
			/vp-carousel-is-playing/
		);

		// A press in the gap between two slides, which the module answers by
		// focusing the list: the browser calls that focus visible, and a
		// visible focus holds the wait. This one is the pointer's.
		const box = await list.boundingBox();
		const [first, second] = await getItemBoxes(page);

		await page.mouse.click(
			box.x + (first.x + first.width + second.x) / 2,
			box.y + first.y + first.height / 2
		);
		await expect(list).toBeFocused();

		// Off the carousel the wait runs down and the carousel moves on.
		await page.mouse.move(1, 1);
		await expect.poll(position, { timeout: 10000 }).toBeGreaterThan(0);
	});

	test('a swipe resets autoplay progress while the pointer keeps it paused', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		const content = getLoopMarkup({
			blockId: 'e2e-carousel-paused-progress',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselAutoplay: true,
				carouselAutoplayDelay: 10,
			},
			carousel: ['loop-carousel-indicator'],
		}).replace(
			'"clickAction":"url"',
			'"clickAction":"none","aspectRatio":"16/9"'
		);
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Layouts - paused autoplay progress',
				status: 'publish',
				content,
			},
		});
		pageIds.push(created.id);
		await page.goto(created.link, { waitUntil: 'domcontentloaded' });
		const list = page.locator(LIST);
		const root = page.locator(CAROUSEL);
		const dots = root.locator(DOT);
		await expect(list).toHaveClass(/\bre-carousel\b/);
		await expect(dots).toHaveCount(IMAGES_COUNT);
		await list.scrollIntoViewIfNeeded();
		await page.mouse.move(0, 0);
		const progress = () =>
			root.evaluate(
				(node) =>
					parseFloat(
						node.style.getPropertyValue(
							'--vp-carousel-autoplay-progress'
						)
					) || 0
			);
		await expect.poll(progress).toBeGreaterThan(15);
		const box = await list.boundingBox();
		await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, {
			steps: 20,
		});
		// Hold at the destination before lifting so the test measures the
		// countdown independently of the release velocity.
		await page.waitForTimeout(100);
		await page.mouse.up();
		await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
		await expect.poll(progress).toBe(0);
		await page.waitForTimeout(200);
		expect(await progress()).toBe(0);
		await page.mouse.move(0, 0);
		await expect.poll(progress).toBeGreaterThan(0);
		expect(await progress()).toBeLessThan(5);
	});

	test('a wait starts again on the slide the carousel is moved to', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel autoplay restart',
			blockId: 'e2e-carousel-autoplay-restart',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselAutoplay: true,
				carouselAutoplayDelay: 4,
			},
			carousel: ['loop-carousel-indicator'],
		});

		const carousel = page.locator(CAROUSEL);
		const list = page.locator(LIST);

		await expect(carousel).toHaveClass(/vp-carousel-is-playing/);

		const countdown = () =>
			carousel.evaluate(
				(node) =>
					parseFloat(
						node.style.getPropertyValue(
							'--vp-carousel-autoplay-progress'
						)
					) || 0
			);

		// The pointer is off the carousel, so the wait runs.
		await page.mouse.move(1, 1);
		await expect.poll(countdown, { timeout: 10000 }).toBeGreaterThan(20);

		// Moved the way a swipe moves it - the scroll itself, with no arrow
		// pressed and no dot. A press says what it did and is listened for;
		// a swipe says nothing, and the wait used to go on running down from
		// where it had got to, so a slide a visitor had just swiped to could
		// be taken away from them a moment later.
		await list.evaluate((node) => {
			node.scrollTo({
				left: node.scrollLeft + node.clientWidth,
				behavior: 'instant',
			});
		});

		// The slide it landed on is owed the whole of a wait.
		await expect.poll(countdown, { timeout: 2000 }).toBeLessThan(10);
	});

	test('coverflow overhangs its neighbours and still snaps a card at a time', async ({
		page,
		requestUtils,
	}) => {
		// A visitor who asked for less motion gets the plain carousel, and
		// Playwright asks for less motion by default.
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel coverflow',
			blockId: 'e2e-carousel-coverflow',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				style: { spacing: { blockGap: '10px' } },
				carouselEffect: 'coverflow',
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		await expect(page.locator(LIST)).toHaveClass(/vp-carousel-coverflow/);

		const boxes = await getItemBoxes(page);

		// Every box the carousel counts in is the same, and it is half a card:
		// what overhangs the neighbours is the slide inside it, which is what
		// makes a cover flow read as a stack rather than as a tilted row.
		expect(new Set(boxes.map((item) => item.layoutWidth)).size).toBe(1);

		const geometry = await page.locator(LIST).evaluate((list) => {
			const item = list.querySelector(
				'.wp-block-visual-portfolio-item-template__item'
			);
			const slide = list.querySelector(
				'.wp-block-visual-portfolio-item-template__slide'
			);

			return {
				slide: slide.offsetWidth / item.offsetWidth,
				// The list is narrowed to one box and padded with the rest, so
				// the first card can come to the middle like any other.
				centred:
					Math.abs(
						item.offsetLeft +
							item.offsetWidth / 2 -
							list.clientWidth / 2
					) < 2,
			};
		});

		expect(geometry).toEqual({ slide: 2, centred: true });

		// Snap to center leaves the cover flow's own padding alone: the first
		// card rests in the middle the same.
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel coverflow centred',
			blockId: 'e2e-carousel-coverflow-centred',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselEffect: 'coverflow',
				carouselSnapAlign: 'center',
			},
		});

		const offCentre = () =>
			page.locator(LIST).evaluate((list) => {
				const item = list.querySelector(
					'.wp-block-visual-portfolio-item-template__item'
				);

				return Math.abs(
					item.offsetLeft +
						item.offsetWidth / 2 -
						list.clientWidth / 2
				);
			});

		expect(await offCentre()).toBeLessThan(2);

		// Asked for less motion, it is the plain carousel, centred all the
		// same.
		await page.emulateMedia({ reducedMotion: 'reduce' });

		expect(await offCentre()).toBeLessThan(2);
	});

	test('coverflow of own-width slides that fit its columns does not repeat', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel coverflow own width',
			blockId: 'e2e-carousel-coverflow-own-width',
			images: images.slice(0, 2),
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselAutoWidth: true,
				carouselEffect: 'coverflow',
				carouselRepeat: true,
			},
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/re-carousel/, { timeout: 15000 });
		await expect(list).not.toHaveAttribute('data-vp-carousel-repeat');
		expect(
			await list.evaluate((node) =>
				node.style.getPropertyValue('--vp-coverflow-loop-gap')
			)
		).toBe('');
	});

	test('coverflow keeps the size of its cards when the carousel repeats', async ({
		page,
		requestUtils,
	}) => {
		// A visitor who asked for less motion gets the plain carousel, and
		// Playwright asks for less motion by default.
		await page.emulateMedia({ reducedMotion: 'no-preference' });

		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel coverflow repeat',
			blockId: 'e2e-carousel-coverflow-repeat',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				carouselEffect: 'coverflow',
				carouselRepeat: true,
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-carousel-coverflow/);
		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true');

		// The loop's wider scroll range leaves each card sized to the frame.
		const geometry = await list.evaluate((node) => {
			const item = node.querySelector(
				'.wp-block-visual-portfolio-item-template__item'
			);

			return {
				box: item.offsetWidth / node.clientWidth,
				height: node.clientHeight,
			};
		});

		// Three across: the box is a sixth of the frame, and the card over
		// it - twice the box - is a third.
		expect(geometry.box).toBeCloseTo(1 / 6, 2);
		expect(geometry.height).toBeGreaterThan(0);

		// The slide before the first is a copy moved round from the far end,
		// animated over a range the module writes on it from where it is
		// drawn - inset by what the effect insets its own timeline by, which
		// is written on the item. And the card in the middle is painted over
		// the copy it overhangs: the library translates every item of a loop,
		// which makes each one a stacking context, so the raised stacking is
		// the item's own.
		await expect
			.poll(
				() =>
					list.evaluate((node) => {
						const items = Array.from(
							node.querySelectorAll(
								':scope > .wp-block-visual-portfolio-item-template__item'
							)
						);
						const copy = items.find(
							(item) =>
								item.getAttribute('data-re-cycle') === '-1'
						);

						if (!copy) {
							return null;
						}

						const inset = parseFloat(
							window.getComputedStyle(items[0]).viewTimelineInset
						);
						const [start] = copy.style
							.getPropertyValue('--vp-carousel-copy-contain')
							.split(' ');
						const moved = parseFloat(
							copy.style.getPropertyValue('--re-carousel-shift')
						);
						// `end - box + inset`, the way the module writes it.
						const expected =
							copy.offsetLeft +
							moved +
							copy.offsetWidth -
							node.clientWidth +
							inset;

						return Math.abs(parseFloat(start) - expected) < 1;
					}),
				{ timeout: 10000 }
			)
			.toBe(true);

		// And the card in the middle is stacked over every other: the library
		// translates every item of a loop, which makes each one a stacking
		// context of its own, so the raised stacking is the item's - where a
		// z-index on the card inside one ranked nothing outside it.
		const stacking = await list.evaluate((node) =>
			Array.from(
				node.querySelectorAll(
					':scope > .wp-block-visual-portfolio-item-template__item'
				)
			).map((item) => parseInt(window.getComputedStyle(item).zIndex, 10))
		);

		expect(stacking[0]).toBe(100);
		expect(Math.max(...stacking.slice(1))).toBeLessThan(100);

		const offset = (index) =>
			list.evaluate((node, active) => {
				const item = node.querySelectorAll(
					':scope > .wp-block-visual-portfolio-item-template__item'
				)[active];

				return Math.abs(
					parseFloat(
						item.style.getPropertyValue('--re-carousel-offset')
					)
				);
			}, index);

		await page.locator(PREV_ARROW).click();
		await expect.poll(() => offset(images.length - 1)).toBeLessThan(0.02);
		await page.locator(NEXT_ARROW).click();
		await expect.poll(() => offset(0)).toBeLessThan(0.02);
	});

	test('the arrows step one slide a press, however fast they are pressed', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - carousel stepping',
			blockId: 'e2e-carousel-stepping',
			images,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 3,
				// The effect turns the slides in perspective. Slide positions
				// are read from the layout for exactly this reason: measured
				// from the painted boxes, the arrows of a cover flow answer
				// with a position the carousel is already at, and pressing them
				// does nothing at all.
				carouselEffect: 'coverflow',
			},
			carousel: ['loop-carousel-previous', 'loop-carousel-next'],
		});

		const list = page.locator(LIST);
		const step = await list.evaluate(
			(node) =>
				node.querySelector(
					'.wp-block-visual-portfolio-item-template__item'
				).offsetWidth
		);

		// Three presses inside the travel of one, which is where a carousel
		// that counts from wherever the animation happens to be loses them.
		for (let press = 0; press < 3; press++) {
			// eslint-disable-next-line no-await-in-loop
			await page.locator(NEXT_ARROW).click({ delay: 0 });
		}

		await expect
			.poll(async () => list.evaluate((node) => node.scrollLeft), {
				timeout: 10000,
			})
			.toBeGreaterThan(step * 2.5);
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('a carousel still scrolls and hides the controls it cannot drive', async ({
			page,
			requestUtils,
		}) => {
			await publishLoop(requestUtils, page, {
				title: 'Layouts - carousel no js',
				blockId: 'e2e-carousel-nojs',
				images,
				layout: {
					layoutType: 'carousel',
					layoutColumnsMode: 'manual',
					layoutColumnCount: 3,
					style: { spacing: { blockGap: '10px' } },
				},
				carousel: [
					'loop-carousel-previous',
					'loop-carousel-indicator',
					'loop-carousel-next',
				],
			});

			const list = page.locator(LIST);

			await expect(list).toHaveClass(/vp-layout-carousel/);
			// Never added, because nothing added it: the controls move the
			// scroll container through an API with nobody to call it.
			await expect(list).not.toHaveClass(/vp-has-script/);
			await expect(page.locator(NAV)).toBeHidden();

			// The carousel itself is untouched - a scroll container that swipes
			// and takes the keyboard on its own.
			expect(
				await list.evaluate((node) => ({
					overflowX: window.getComputedStyle(node).overflowX,
					overflows: node.scrollWidth > node.clientWidth,
				}))
			).toEqual({ overflowX: 'auto', overflows: true });
		});
	});

	test('a load more lays out its own loop and leaves the one beside it alone', async ({
		page,
		requestUtils,
	}) => {
		await publishLoops(
			requestUtils,
			page,
			'Layouts - masonry beside carousel',
			[
				{
					blockId: 'e2e-mixed-masonry',
					queryId: 1,
					images,
					layout: {
						layoutType: 'masonry',
						layoutColumnsMode: 'manual',
						layoutColumnCount: 2,
					},
				},
				{
					blockId: 'e2e-mixed-carousel',
					queryId: 2,
					images,
					perPage: 3,
					layout: {
						layoutType: 'carousel',
						layoutColumnsMode: 'manual',
						layoutColumnCount: 3,
						style: { spacing: { blockGap: '10px' } },
					},
					controls: ['loop-pagination-trigger'],
				},
			]
		);

		const masonry = page.locator(LIST).first();
		const carousel = page.locator(LIST).nth(1);

		await expect(masonry).toHaveClass(/vp-layout-masonry/);
		await expect(carousel).toHaveClass(/vp-layout-carousel/);

		// Masonry places what it lays out, by the lane and the offset it writes
		// on each item - the reason the carousel below is in danger at all.
		await expect
			.poll(
				async () =>
					masonry
						.locator(ITEM)
						.evaluateAll(
							(nodes) =>
								nodes.length > 1 &&
								nodes.every((node) => node.style.gridColumn)
						),
				{ timeout: 20000 }
			)
			.toBe(true);

		await page.locator(LOAD_MORE).click();
		await expect(carousel.locator(ITEM)).toHaveCount(IMAGES_COUNT);

		// The loop that loaded is a carousel, and a carousel is a row of items
		// in the flow. Laying it out again means laying out a carousel, not
		// reaching for the engine the loop above it runs.
		const placed = await carousel
			.locator(ITEM)
			.evaluateAll((nodes) =>
				nodes.some(
					(node) => node.style.gridColumn || node.style.marginTop
				)
			);

		expect(placed).toBe(false);
		expect(await carousel.evaluate((node) => node.style.height)).toBe('');
	});

	test('a load more starts a repeating carousel again on the slide it was showing', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - repeating load more',
			blockId: 'e2e-repeat-load-more',
			images,
			perPage: 3,
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
				carouselRepeat: true,
			},
			controls: ['loop-pagination-trigger'],
			carousel: ['loop-carousel-next'],
		});

		const list = page.locator(LIST);
		const items = page.locator(`${LIST} > ${ITEM}`);

		await expect(items).toHaveCount(3);
		await expect(list).toHaveAttribute('data-vp-carousel-repeat', 'true');

		await page.locator(NEXT_ARROW).click();
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(1);
		await settle(list);

		// The loop is started again with the slides that arrived, on the
		// slide the visitor was looking at - not on the first.
		await page.locator(LOAD_MORE).click();
		await expect(items).toHaveCount(IMAGES_COUNT);
		await expect
			.poll(() => getRestingSlide(list), { timeout: 10000 })
			.toBe(1);
	});

	test('masonry leaves the layout to the browser where Grid Lanes exists', async ({
		page,
		requestUtils,
	}) => {
		// Grid Lanes is behind a flag in the engine these tests run on, so the
		// support answer is the one thing that has to be staged. Everything
		// after it is the code deciding for itself.
		await page.addInitScript(() => {
			const supports = window.CSS.supports.bind(window.CSS);

			window.CSS.supports = (...args) => {
				if ('display' === args[0] && 'grid-lanes' === args[1]) {
					window.__vpCheckedGridLanes = true;
					return true;
				}
				return supports(...args);
			};
		});

		await publishLoop(requestUtils, page, {
			title: 'Layouts - masonry native',
			blockId: 'e2e-masonry-native',
			images,
			layout: {
				layoutType: 'masonry',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
		});

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-layout-masonry/);

		await page.waitForFunction(() => window.__vpCheckedGridLanes);

		// The script finds Grid Lanes and writes nothing: no lane, no offset,
		// no marker of its fallback on the list.
		expect(
			await list.evaluate((node) => ({
				fallback: node.hasAttribute('data-re-masonry'),
				placed: Array.from(node.children).some(
					(item) => item.style.gridColumn || item.style.marginTop
				),
			}))
		).toEqual({ fallback: false, placed: false });
	});

	test('a region swap keeps the layout it navigated with', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			title: 'Layouts - tiles paged',
			blockId: 'e2e-tiles-paged',
			images,
			perPage: 3,
			layout: {
				layoutType: 'tiles',
				layoutTiles: TILES,
				style: { spacing: { blockGap: '0px' } },
			},
			controls: ['loop-pagination-numbers'],
		});

		const list = page.locator(LIST);
		const before = await getItemBoxes(page);

		await page
			.locator('.vp-block-loop-pagination-numbers a')
			.filter({ hasText: '2' })
			.first()
			.click();

		await expect(page).toHaveURL(/vp-\d+-page=2/);

		// The swapped in region is a fresh server render, so the layout has to
		// come back with it - class, scoped rules and all.
		await expect(list).toHaveClass(/vp-layout-tiles/);
		await expect(list).toHaveClass(/vp-tiles-[0-9a-f]{10}/);

		const after = await getItemBoxes(page);

		expect(after[0].width).toBe(before[0].width);
		expect(after[1].width).toBeCloseTo(after[0].width * 2, -1);
	});

	test('a slide whose blocks fill it is drawn the same whether it is selected', async ({
		page,
		admin,
		editor,
		requestUtils,
	}) => {
		// Titles the items actually have: an empty one is not rendered at all,
		// and the picture would take the whole slide for a reason of its own.
		const titled = [];

		for (const image of images) {
			titled.push({ ...image, title: 'Slide title' });
		}

		await admin.createNewPost({
			title: 'Layouts - editor stretch height',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				baseQuery: { perPage: IMAGES_COUNT, maxPages: 1 },
				queryType: 'images',
				imagesQuery: { images: titled },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: {
						layoutType: 'carousel',
						layoutColumnsMode: 'manual',
						layoutColumnCount: 3,
						carouselStretchSlides: true,
						carouselSlideHeight: '320px',
					},
					innerBlocks: [
						{
							name: 'visual-portfolio/item-image',
							attributes: { aspectRatio: '4/3' },
						},
						{ name: 'visual-portfolio/item-title' },
					],
				},
			],
		});

		const canvas = getEditorCanvas(page, editor);
		const pictures = canvas.locator(
			`${LIST} .wp-block-visual-portfolio-item-image`
		);

		// The editor keeps a hidden twin of the item being edited beside the
		// drawn ones, so only the boxes with a height are the ones on screen.
		const heights = () =>
			pictures.evaluateAll((nodes) =>
				nodes
					.map((node) =>
						Math.round(node.getBoundingClientRect().height)
					)
					.filter(Boolean)
			);

		await expect
			.poll(async () => (await heights()).length, { timeout: 20000 })
			.toBe(IMAGES_COUNT);

		const drawn = await heights();

		// The slide being edited is drawn from its blocks and the rest from a
		// read-only copy, and the copy has to fill the slide the same way -
		// otherwise a picture changed size the moment its slide was clicked.
		expect(new Set(drawn).size).toBe(1);

		// And each of them leaves the title its room rather than taking the
		// whole 320px slide.
		expect(drawn[0]).toBeLessThan(320);
		expect(drawn[0]).toBeGreaterThan(0);
	});

	// The items not being edited are drawn inside a preview box, which core opens
	// with a style and an SVG of its own.
	for (const [first, second] of [
		['item-cover', 'item-title'],
		['item-title', 'item-cover'],
	]) {
		test(`every item in the editor starts with its ${first}, in every layout`, async ({
			page,
			admin,
			editor,
		}) => {
			await admin.createNewPost({
				title: `Layouts - editor items starting with ${first}`,
				postType: 'page',
				showWelcomeGuide: false,
				legacyCanvas: true,
			});

			await editor.insertBlock({
				name: 'visual-portfolio/loop',
				attributes: {
					baseQuery: { perPage: IMAGES_COUNT, maxPages: 1 },
					queryType: 'images',
					imagesQuery: {
						images: images.map((image) => ({
							...image,
							title: 'Item title',
						})),
					},
				},
				innerBlocks: [
					{
						name: 'visual-portfolio/item-template',
						attributes: { layoutType: 'grid' },
						innerBlocks: [
							{ name: `visual-portfolio/${first}` },
							{ name: `visual-portfolio/${second}` },
						],
					},
				],
			});

			const list = getEditorCanvas(page, editor).locator(LIST);

			// Where each drawn item puts its first block, and the space from that
			// block to the next. Margins rather than boxes: an effect turns the
			// card it is drawn on.
			const getSpacing = () =>
				list
					.locator(`:scope > ${ITEM}`)
					.evaluateAll((items) =>
						items
							.filter((item) => item.offsetHeight)
							.map((item) =>
								Array.from(
									item.querySelectorAll(
										'[data-type^="visual-portfolio/item-"]:not([data-type="visual-portfolio/item-cover"] *)'
									),
									(block) =>
										parseFloat(
											window.getComputedStyle(block)
												.marginTop
										)
								)
							)
					);

			for (const attributes of [
				{ layoutType: 'grid' },
				{ layoutType: 'masonry' },
				{ layoutType: 'tiles' },
				{ layoutType: 'justified' },
				{ layoutType: 'carousel' },
				{ layoutType: 'carousel', carouselEffect: 'coverflow' },
			]) {
				await page.evaluate((layout) => {
					const { select, dispatch } = window.wp.data;
					const [clientId] = select(
						'core/block-editor'
					).getBlocksByName('visual-portfolio/item-template');

					dispatch('core/block-editor').updateBlockAttributes(
						clientId,
						layout
					);
				}, attributes);

				await expect(list).toHaveClass(
					new RegExp(
						attributes.carouselEffect
							? `vp-carousel-${attributes.carouselEffect}`
							: `vp-layout-${attributes.layoutType}`
					)
				);
				await expect
					.poll(async () => (await getSpacing()).flat().length, {
						timeout: 20000,
					})
					.toBe(IMAGES_COUNT * 2);

				const spacing = await getSpacing();
				const name = JSON.stringify(attributes);

				expect(
					spacing.map(([top]) => top),
					name
				).toEqual(Array(IMAGES_COUNT).fill(0));

				// The space between the blocks stays, the same in every item.
				expect(spacing[0][1], name).toBeGreaterThan(0);
				expect(new Set(spacing.map(([, gap]) => gap)).size, name).toBe(
					1
				);
			}
		});
	}

	test('a counter in the editor names as many slides as the page does', async ({
		page,
		admin,
		editor,
		requestUtils,
	}) => {
		const perPage = 4;

		await admin.createNewPost({
			title: 'Layouts - editor counter',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				baseQuery: { perPage, maxPages: 1 },
				queryType: 'images',
				imagesQuery: { images },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: { layoutType: 'carousel' },
					innerBlocks: [{ name: 'visual-portfolio/item-image' }],
				},
				{
					name: 'visual-portfolio/loop-carousel-nav',
					innerBlocks: [
						{
							name: 'visual-portfolio/loop-carousel-indicator',
							attributes: { indicator: 'counter' },
						},
					],
				},
			],
		});

		const total = '.vp-block-loop-carousel-counter-total';

		// Fewer per page than the source holds, so the slides of the first page
		// and the items the query found are two different numbers. The page
		// counts the slides it drew, and the editor has to say the same.
		await expect(getEditorCanvas(page, editor).locator(total)).toHaveText(
			String(perPage),
			{ timeout: 20000 }
		);

		await editor.publishPost();

		const frontend = await openPublishedPage(page);

		await expect(frontend.locator(total)).toHaveText(String(perPage));
	});

	test('the editor draws the layout the moment it is picked', async ({
		page,
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Layouts - editor',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				baseQuery: { perPage: IMAGES_COUNT, maxPages: 1 },
				queryType: 'images',
				imagesQuery: { images },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: { layoutType: 'grid' },
					innerBlocks: [
						{
							name: 'visual-portfolio/item-image',
							attributes: { aspectRatio: '1' },
						},
					],
				},
			],
		});

		const canvas = getEditorCanvas(page, editor);
		const list = canvas.locator(LIST);

		await expect(list).toHaveClass(/vp-layout-grid/);

		await editor.selectBlocks(
			canvas.locator('[data-type="visual-portfolio/item-template"]')
		);
		await editor.openDocumentSettingsSidebar();

		// The layout is a block variation, switched in the row of icons the
		// editor draws above the settings.
		await page.getByRole('radio', { name: 'Transform to Tiles' }).click();

		// The preview is the same items rearranged - the endpoint is not asked
		// again, and the pattern is applied straight to the boxes.
		await expect(list).toHaveClass(/vp-layout-tiles/);

		// The default pattern is a plain three column grid of squares, so the
		// presets have to be able to change it. They are a button of the block
		// toolbar, and every preset is drawn from the notation it stands for
		// and named by its number and size, not the notation a screen reader
		// would read out as code.
		await page.getByRole('button', { name: 'Pattern presets' }).click();
		await expect(page.locator('.vp-tiles-preset')).not.toHaveCount(0);

		const number =
			1 +
			(await page.evaluate(
				(tiles) => window.VPGalleryTilesPresets.indexOf(tiles),
				TILES
			));

		await page
			.locator('.vp-tiles-preset')
			.and(
				page.getByRole('button', {
					name: `Pattern ${number}: 3 columns, 5 tiles`,
					exact: true,
				})
			)
			.click();

		// Picked, the catalogue closes.
		await expect(page.locator('.vp-tiles-preset')).toHaveCount(0);

		// The editable item is shadowed by a hidden preview of itself, so the
		// second tile of the pattern is the third node in the list.
		await expect(list.locator(ITEM).nth(2)).toHaveCSS(
			'grid-column-start',
			'span 2'
		);
	});

	test('the editor lays a control inside the item template over the slides', async ({
		page,
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Layouts - editor overlay',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				baseQuery: { perPage: IMAGES_COUNT, maxPages: 1 },
				queryType: 'images',
				imagesQuery: { images },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: {
						layoutType: 'carousel',
						layoutColumnsMode: 'manual',
						layoutColumnCount: 3,
					},
					innerBlocks: [
						{
							name: 'visual-portfolio/item-image',
							attributes: { aspectRatio: '1' },
						},
						{
							name: 'visual-portfolio/loop-carousel-nav',
							innerBlocks: [
								{
									name: 'visual-portfolio/loop-carousel-previous',
								},
								{ name: 'visual-portfolio/loop-carousel-next' },
							],
						},
					],
				},
			],
		});

		const canvas = getEditorCanvas(page, editor);
		const list = canvas.locator(LIST);
		const nav = canvas.locator(NAV);

		await expect(list).toHaveClass(/vp-layout-carousel/);

		// Drawn once, by the item being edited: the read-only copies of the
		// item show the item and nothing else.
		await expect(nav).toHaveCount(1);

		// And laid over the frame rather than inside the slide: the same box,
		// with an arrow at either edge of it.
		const [frame, navBox, prevBox, nextBox] = await Promise.all([
			canvas.locator(FRAME).boundingBox(),
			nav.boundingBox(),
			canvas.locator(PREV_ARROW).boundingBox(),
			canvas.locator(NEXT_ARROW).boundingBox(),
		]);

		expect(navBox.x).toBeCloseTo(frame.x, 0);
		expect(navBox.width).toBeCloseTo(frame.width, 0);
		expect(navBox.height).toBeCloseTo(frame.height, 0);
		expect(prevBox.x).toBeGreaterThanOrEqual(frame.x);
		expect(nextBox.x + nextBox.width).toBeLessThanOrEqual(
			frame.x + frame.width + 1
		);
		expect(nextBox.x).toBeGreaterThan(frame.x + frame.width / 2);
	});

	// An effect that spreads one slide over the width of the gallery owns that
	// width. Cover flow is the other kind - the count is how many cards fit
	// across it - and the control follows which of the two the effect is.
	for (const [effect, offered, columns] of [
		['coverflow', true, '3'],
		['slideshow', false, '1'],
	]) {
		test(`the columns control ${offered ? 'stays for' : 'steps aside for'} ${effect}`, async ({
			page,
			admin,
			editor,
		}) => {
			await admin.createNewPost({
				title: `Layouts - columns ${effect}`,
				postType: 'page',
				showWelcomeGuide: false,
				legacyCanvas: true,
			});

			await editor.insertBlock({
				name: 'visual-portfolio/loop',
				attributes: {
					baseQuery: { perPage: IMAGES_COUNT, maxPages: 1 },
					queryType: 'images',
					imagesQuery: { images },
				},
				innerBlocks: [
					{
						name: 'visual-portfolio/item-template',
						attributes: {
							layoutType: 'carousel',
							layoutColumnsMode: 'manual',
							layoutColumnCount: 3,
							carouselEffect: effect,
						},
						innerBlocks: [
							{
								name: 'visual-portfolio/item-image',
								attributes: { aspectRatio: '1' },
							},
						],
					},
				],
			});

			const canvas = getEditorCanvas(page, editor);

			await editor.selectBlocks(
				canvas.locator('[data-type="visual-portfolio/item-template"]')
			);
			await editor.openDocumentSettingsSidebar();

			const control = page
				.locator('.interface-interface-skeleton__sidebar')
				.getByText('Columns', { exact: true });

			if (offered) {
				await expect(control).toBeVisible();
			} else {
				await expect(control).toBeHidden();
			}

			// And the preview is drawn the way the page will be drawn, which is
			// the same count the render callback resolves.
			await expect
				.poll(async () =>
					canvas
						.locator(LIST)
						.evaluate((node) =>
							node.style.getPropertyValue('--vp-layout-columns')
						)
				)
				.toBe(columns);
		});
	}

	// An install adds an effect with a name on each side and a stylesheet,
	// which is what the test plugin does without the stylesheet. The schema
	// the server sends the editor is widened to the name, and that is the
	// schema the editor has to keep: parsed against the bundled list instead,
	// the value is dropped the moment the page is opened, and gone at the
	// next save.
	test('an effect an install adds survives the editor', async ({
		page,
		admin,
		editor,
		requestUtils,
	}) => {
		await requestUtils.activatePlugin('vpf-test-carousel-effect');

		await admin.createNewPost({
			title: 'Layouts - added effect',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				baseQuery: { perPage: IMAGES_COUNT, maxPages: 1 },
				queryType: 'images',
				imagesQuery: { images },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: {
						layoutType: 'carousel',
						carouselEffect: 'acme-flip',
					},
					innerBlocks: [
						{
							name: 'visual-portfolio/item-image',
							attributes: { aspectRatio: '1' },
						},
					],
				},
			],
		});

		const postId = await editor.publishPost();

		pageIds.push(postId);

		// Opened again, the page is parsed from its markup, which is where
		// the schema is applied.
		await admin.editPost(postId);

		await expect
			.poll(async () => {
				const blocks = await editor.getBlocks();

				return blocks[0]?.innerBlocks[0]?.attributes.carouselEffect;
			})
			.toBe('acme-flip');

		// The control names it too, from the option the install added.
		const canvas = getEditorCanvas(page, editor);

		await editor.selectBlocks(
			canvas.locator('[data-type="visual-portfolio/item-template"]')
		);
		await editor.openDocumentSettingsSidebar();

		await expect(
			page.getByRole('combobox', { name: 'Effect' })
		).toHaveValue('acme-flip');

		// And the page is drawn with it, which is the class the stylesheet of
		// the install would hang its animations on.
		const { link } = await requestUtils.rest({
			path: `/wp/v2/pages/${postId}`,
		});

		await page.goto(link, { waitUntil: 'domcontentloaded' });

		await expect(page.locator(LIST)).toHaveClass(/vp-carousel-acme-flip/);
	});

	// A loop moves the slides one end has run out of to the other, and an
	// effect that pins its slides in place has nothing to move: the test
	// plugin's flip says so, the page leaves the loop out, and the control
	// stays in place greyed rather than promising one.
	test('the repeat control steps aside for an effect that pins its slides', async ({
		page,
		admin,
		editor,
		requestUtils,
	}) => {
		await requestUtils.activatePlugin('vpf-test-carousel-effect');

		await admin.createNewPost({
			title: 'Layouts - pinned effect',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				baseQuery: { perPage: IMAGES_COUNT, maxPages: 1 },
				queryType: 'images',
				imagesQuery: { images },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: {
						layoutType: 'carousel',
						carouselEffect: 'acme-flip',
						carouselRepeat: true,
					},
					innerBlocks: [
						{
							name: 'visual-portfolio/item-image',
							attributes: { aspectRatio: '1' },
						},
					],
				},
			],
		});

		const canvas = getEditorCanvas(page, editor);

		await editor.selectBlocks(
			canvas.locator('[data-type="visual-portfolio/item-template"]')
		);
		await editor.openDocumentSettingsSidebar();

		// Off and greyed, the setting is not counted as set, so the control
		// is brought out through the panel menu the way any unset one is.
		await page.getByRole('button', { name: 'Carousel options' }).click();
		await page
			// `Repeat, show` from WordPress 7.2.
			.getByRole('menuitemcheckbox', {
				name: /^(Show Repeat|Repeat, show)$/,
			})
			.click();
		await page.keyboard.press('Escape');

		const repeat = page.getByRole('checkbox', { name: 'Repeat' });

		await expect(repeat).toBeDisabled();
		await expect(repeat).not.toBeChecked();
		await expect(
			page.getByText('This effect pins its slides in place')
		).toBeVisible();

		// And the page is drawn without the loop.
		const postId = await editor.publishPost();

		pageIds.push(postId);

		const { link } = await requestUtils.rest({
			path: `/wp/v2/pages/${postId}`,
		});

		await page.goto(link, { waitUntil: 'domcontentloaded' });

		const list = page.locator(LIST);

		await expect(list).toHaveClass(/vp-carousel-acme-flip/);
		await expect(list).not.toHaveAttribute('data-vp-carousel-repeat');
	});
});
