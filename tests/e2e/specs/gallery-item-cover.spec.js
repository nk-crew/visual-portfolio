/**
 * Gallery Item Cover: where the content ends up, and how it gets there.
 *
 * A cover paints its text on the picture, and the only proof of that is
 * geometry - no class says where a box landed. The hover effects are the same
 * kind of claim: what makes an emerging panel an emerging one is that it is at
 * the foot of the card and no taller than its own text, and what makes a flying
 * one fly is the side it rests on when the pointer leaves.
 */

import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const COVER = '.wp-block-visual-portfolio-item-cover';
const MEDIA = '.wp-block-visual-portfolio-item-cover__media';
const IMAGE = '.wp-block-visual-portfolio-item-cover__image-background';
const INNER = '.wp-block-visual-portfolio-item-cover__inner';
const HOVER_OVERLAY = '.wp-block-visual-portfolio-item-cover__overlay--hover';

/**
 * Serialized markup of a loop of covers.
 *
 * @param {Array}  images     - images of the source.
 * @param {Object} coverAttrs - attributes of the cover.
 * @param {number} index      - place of this loop on the page.
 * @return {string} serialized blocks.
 */
function getMarkup(images, coverAttrs, index = 0) {
	const loop = {
		block_id: `e2e-cover-${index}`,
		queryId: index + 1,
		queryType: 'images',
		baseQuery: { perPage: images.length },
		imagesQuery: { images },
	};

	return [
		`<!-- wp:visual-portfolio/loop ${JSON.stringify(loop)} -->`,
		'<div class="wp-block-visual-portfolio-loop vp-block-loop">',
		'<!-- wp:visual-portfolio/item-template {"layoutColumns":3} -->',
		`<!-- wp:visual-portfolio/item-cover ${JSON.stringify(coverAttrs)} -->`,
		'<!-- wp:visual-portfolio/item-title /-->',
		'<!-- wp:visual-portfolio/item-date /-->',
		'<!-- /wp:visual-portfolio/item-cover -->',
		'<!-- /wp:visual-portfolio/item-template -->',
		'</div>',
		'<!-- /wp:visual-portfolio/loop -->',
	].join('');
}

test.describe('Gallery Item Cover placement', () => {
	let images = [];
	let pageIds = [];

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());

		const uploaded = await requestUtils.uploadMedia(
			getFixturePath('image-800x600.png')
		);

		images = [{ id: uploaded.id, title: 'Cover item' }];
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
	 * Publish a page of covers and open it.
	 *
	 * @param {Object}       requestUtils - REST utils.
	 * @param {Object}       page         - Playwright page.
	 * @param {string}       title        - page title.
	 * @param {Object|Array} coverAttrs   - attributes of the cover, or one set
	 *                                      per gallery to put on the page.
	 * @return {Promise<void>} resolves once the page is open.
	 */
	async function publish(requestUtils, page, title, coverAttrs) {
		const variants = Array.isArray(coverAttrs) ? coverAttrs : [coverAttrs];

		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title,
				status: 'publish',
				content: variants
					.map((attrs, index) => getMarkup(images, attrs, index))
					.join(''),
			},
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil: 'load' });
	}

	/**
	 * Boxes of a cover and of the parts inside it.
	 *
	 * @param {Object} cover - locator of the cover.
	 * @return {Promise<Object>} boxes, keyed by part.
	 */
	function readBoxes(cover) {
		return cover.evaluate(
			(node, selectors) => {
				const box = (part) => {
					if (!part) {
						return null;
					}

					const rect = part.getBoundingClientRect();

					return {
						width: Math.round(rect.width),
						height: Math.round(rect.height),
						top: Math.round(rect.top),
						bottom: Math.round(rect.bottom),
					};
				};

				return {
					cover: box(node),
					media: box(node.querySelector(selectors.media)),
					image: box(node.querySelector(selectors.image)),
					inner: box(node.querySelector(selectors.inner)),
					overlay: box(node.querySelector(selectors.overlay)),
				};
			},
			{
				media: MEDIA,
				image: IMAGE,
				inner: INNER,
				overlay: HOVER_OVERLAY,
			}
		);
	}

	/**
	 * Publish a page of covers and measure the first one.
	 *
	 * @param {Object} requestUtils - REST utils.
	 * @param {Object} page         - Playwright page.
	 * @param {string} title        - page title.
	 * @param {Object} coverAttrs   - attributes of the cover.
	 * @return {Promise<Object>} boxes of the cover and of its parts.
	 */
	async function measure(requestUtils, page, title, coverAttrs) {
		await publish(requestUtils, page, title, coverAttrs);

		return readBoxes(page.locator(COVER).first());
	}

	test('over the image, the content sits on top of the picture', async ({
		page,
		requestUtils,
	}) => {
		const boxes = await measure(requestUtils, page, 'Cover - over', {
			showContent: 'always',
		});

		// The picture fills the whole cover, and the content is drawn over it.
		expect(boxes.media.height).toBe(boxes.cover.height);
		expect(boxes.inner.top).toBeGreaterThanOrEqual(boxes.media.top);
		expect(boxes.inner.bottom).toBeLessThanOrEqual(boxes.media.bottom);

		// Only panel padding and gap should separate the title from its neighbours.
		const title = page.locator(
			`${INNER} > .wp-block-visual-portfolio-item-title`
		);
		await expect(title).toHaveCSS('margin-block-start', '0px');
		await expect(title).toHaveCSS('margin-block-end', '0px');

		// A ratio of one, by default.
		expect(boxes.cover.height).toBe(boxes.cover.width);
	});

	test('padding and gap set for a phone land on the panel on a phone', async ({
		page,
		requestUtils,
	}) => {
		await publish(requestUtils, page, 'Cover - phone spacing', {
			showContent: 'always',
			style: {
				spacing: { padding: { top: '8px', left: '8px' } },
				'@mobile': {
					spacing: {
						padding: { top: '24px', left: '24px' },
						blockGap: '30px',
					},
				},
			},
		});

		const read = () =>
			page
				.locator(COVER)
				.first()
				.evaluate((node, inner) => {
					const panel = window.getComputedStyle(
						node.querySelector(inner)
					);
					const card = window.getComputedStyle(node);

					return {
						panel: [
							panel.paddingTop,
							panel.paddingLeft,
							panel.rowGap,
						],
						card: [card.paddingTop, card.paddingLeft],
					};
				}, INNER);

		const desktop = await read();

		expect(desktop.panel.slice(0, 2)).toEqual(['8px', '8px']);
		expect(desktop.panel[2]).not.toBe('30px');
		expect(desktop.card).toEqual(['0px', '0px']);

		// The card keeps no padding of its own: on it, the padding would inset
		// the overlay and leave an unshaded frame round the picture.
		await page.setViewportSize({ width: 390, height: 900 });
		await expect
			.poll(read, { timeout: 10000 })
			.toEqual({ panel: ['24px', '24px', '30px'], card: ['0px', '0px'] });
	});

	test('emerge puts the panel at the foot of the card, overlay and all', async ({
		page,
		requestUtils,
	}) => {
		await publish(requestUtils, page, 'Cover - emerge', {
			effect: 'emerge',
			hoverDimRatio: 60,
			customHoverOverlayColor: '#000000',
		});

		const cover = page.locator(COVER).first();

		// Waiting out of sight to begin with: the panel is parked under the
		// card, and its overlay with it.
		const parked = await readBoxes(cover);

		expect(parked.inner.top).toBeGreaterThanOrEqual(parked.cover.bottom);
		expect(parked.overlay).toEqual(parked.inner);

		await cover.hover();

		// Settled, so that the panel is measured where it arrived.
		await cover.evaluate((node) =>
			Promise.all(
				node
					.getAnimations({ subtree: true })
					.map((animation) => animation.finished)
			)
		);

		const boxes = await readBoxes(cover);

		// A panel, not a surface: as wide as the card, only as tall as what it
		// holds, and resting on the bottom edge with the picture still showing
		// above it.
		expect(boxes.inner.width).toBe(boxes.cover.width);
		expect(Math.abs(boxes.inner.bottom - boxes.cover.bottom)).toBeLessThan(
			2
		);
		expect(boxes.inner.top - boxes.cover.top).toBeGreaterThan(
			boxes.cover.height / 4
		);

		// The overlay is the background of that panel, so it covers what the
		// panel covers and nothing more.
		expect(boxes.overlay).toEqual(boxes.inner);
	});

	test('fly leaves through the edge the pointer crossed, without fading', async ({
		page,
		requestUtils,
	}) => {
		await publish(requestUtils, page, 'Cover - fly', {
			effect: 'fly',
			hoverDimRatio: 60,
			customHoverOverlayColor: '#000000',
		});

		const cover = page.locator(COVER).first();
		const inner = cover.locator(INNER);
		const overlay = cover.locator(HOVER_OVERLAY);

		// Parked by the stylesheet rather than by the script, so a cover whose
		// module never arrives still hides what it holds.
		const parked = await readBoxes(cover);

		expect(parked.inner.top).toBeGreaterThanOrEqual(parked.cover.bottom);

		const rect = await cover.boundingBox();

		/**
		 * Enter through one edge and leave through another.
		 *
		 * The pointer is walked rather than teleported: the effect reads the
		 * segment between the last two positions, and a single jump into the
		 * middle of the card has no segment to read.
		 *
		 * @param {Object} from - point outside the card to enter from.
		 * @param {Object} to   - point outside the card to leave through.
		 * @return {Promise<string>} side the panel came to rest on.
		 */
		async function walk(from, to) {
			await page.mouse.move(from.x, from.y);
			await page.mouse.move(
				rect.x + rect.width / 2,
				rect.y + rect.height / 2
			);
			await page.mouse.move(to.x, to.y);

			// The side is published as the variable the stylesheet parks the
			// panel with, never as an inline transform: an inline property
			// would outweigh the `:focus-within` and reduced-motion rules for
			// the rest of the page's life.
			return cover.evaluate((node) =>
				node.style.getPropertyValue('--vp-panel-hidden-transform')
			);
		}

		const outLeft = { x: rect.x - 30, y: rect.y + rect.height / 2 };
		const outRight = {
			x: rect.x + rect.width + 30,
			y: rect.y + rect.height / 2,
		};
		const outTop = { x: rect.x + rect.width / 2, y: rect.y - 30 };

		expect(await walk(outLeft, outRight)).toContain('translateX(100.1%)');
		expect(await walk(outRight, outLeft)).toContain('translateX(-100.1%)');
		expect(await walk(outLeft, outTop)).toContain('translateY(-100.1%)');

		// Nothing fades on the way: the panel is somewhere else, not dimmer.
		await page.mouse.move(outLeft.x, outLeft.y);
		await page.mouse.move(
			rect.x + rect.width / 2,
			rect.y + rect.height / 2
		);

		await expect(inner).toHaveCSS('opacity', '1');
		await expect(overlay).toHaveCSS('opacity', '0.6');
	});

	test('the three display states answer the pointer the way each says', async ({
		page,
		requestUtils,
	}) => {
		await publish(
			requestUtils,
			page,
			'Cover - display states',
			['hover', 'default', 'always'].map((showContent) => ({
				effect: 'fade',
				showContent,
				hoverDimRatio: 60,
				customHoverOverlayColor: '#000000',
			}))
		);

		/**
		 * Whether the panel of a cover is drawn.
		 *
		 * Both halves are read: an overlay shown over hidden text, or text over
		 * a missing overlay, is the state falling apart rather than changing.
		 *
		 * @param {Object} cover - locator of the cover.
		 * @return {Promise<Object>} opacity of the overlay and of the blocks.
		 */
		function readPanel(cover) {
			return cover.evaluate(
				(node, selectors) => {
					const inner = node.querySelector(selectors.inner);
					const block = [...inner.children].find(
						(child) =>
							!child.classList.contains(selectors.overlayClass)
					);

					return {
						overlay: getComputedStyle(
							node.querySelector(selectors.overlay)
						).opacity,
						block: getComputedStyle(block).opacity,
					};
				},
				{
					inner: INNER,
					overlay: HOVER_OVERLAY,
					overlayClass:
						'wp-block-visual-portfolio-item-cover__overlay',
				}
			);
		}

		const shown = { overlay: '0.6', block: '1' };
		const hidden = { overlay: '0', block: '0' };

		for (const [state, atRest, hovered] of [
			['hover', hidden, shown],
			['default', shown, hidden],
			['always', shown, shown],
		]) {
			const cover = page.locator(`${COVER}.vp-show-content-${state}`);

			await page.mouse.move(0, 0);
			await expect
				.poll(() => readPanel(cover), `${state} at rest`)
				.toEqual(atRest);

			await cover.hover();
			await expect
				.poll(() => readPanel(cover), `${state} hovered`)
				.toEqual(hovered);
		}
	});

	test('a click on the pagination leaves the first cover closed, a key press opens it', async ({
		page,
		requestUtils,
	}) => {
		const items = ['First', 'Second'].map((title) => ({
			...images[0],
			title,
		}));
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Cover - paging',
				status: 'publish',
				content: getMarkup(items, {
					effect: 'fade',
					clickAction: 'popup_gallery',
					hoverDimRatio: 60,
					customHoverOverlayColor: '#000000',
				})
					.replace('"perPage":2', '"perPage":1')
					.replace(
						'<!-- /wp:visual-portfolio/item-template -->',
						'$&<!-- wp:visual-portfolio/loop-pagination --><!-- wp:visual-portfolio/loop-pagination-next /--><!-- /wp:visual-portfolio/loop-pagination -->'
					),
			},
		});

		pageIds.push(created.id);

		const cover = page.locator(COVER);
		const next = page.locator('.vp-block-loop-pagination-next');

		for (const [activate, opacity] of [
			[() => next.click(), '0'],
			[() => next.press('Enter'), '0.6'],
		]) {
			await page.goto(created.link, { waitUntil: 'load' });
			await activate();
			await expect(cover).toContainText('Second');
			await expect(cover.locator('a').first()).toBeFocused();
			await page.mouse.move(0, 0);
			await expect(cover.locator(HOVER_OVERLAY)).toHaveCSS(
				'opacity',
				opacity
			);
		}
	});

	test('in a tall tile, the cover fills the tile on the page and in the editor', async ({
		admin,
		editor,
		page,
		requestUtils,
	}) => {
		// One column, twice as tall as it is wide, and a cover that asks to be
		// a square: without the rule it stops halfway down the tile.
		const tiles = { layoutType: 'tiles', layoutTiles: '1|1,2|' };
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Cover - tall tile',
				status: 'publish',
				content: getMarkup(images, { aspectRatio: '1' }).replace(
					'{"layoutColumns":3}',
					JSON.stringify(tiles)
				),
			},
		});

		pageIds.push(created.id);

		const expectFilledTile = async (root) => {
			const tile = root.locator(
				'.wp-block-visual-portfolio-item-template__item'
			);
			const cover = tile.locator(COVER).first();

			await expect(cover).toBeVisible();

			const [tileBox, coverBox] = await Promise.all([
				tile.first().boundingBox(),
				cover.boundingBox(),
			]);

			expect(tileBox.height).toBeGreaterThan(tileBox.width * 1.5);
			expect(coverBox.height).toBeCloseTo(tileBox.height, 0);
		};

		await page.goto(created.link, { waitUntil: 'load' });
		await expectFilledTile(page);

		await admin.editPost(created.id);
		await expectFilledTile(editor.canvas);
	});

	test('a picked overlay color and gradient replace each other', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({ postType: 'page' });
		await editor.setContent(getMarkup(images, { hoverDimRatio: 100 }));
		await page.evaluate(() => {
			const { dispatch, select } = window.wp.data;

			dispatch('core/block-editor').selectBlock(
				select('core/block-editor').getBlocksByName(
					'visual-portfolio/item-cover'
				)[0]
			);
		});
		await editor.openDocumentSettingsSidebar();

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await sidebar.getByRole('tab', { name: 'Styles' }).click();
		await sidebar
			.getByRole('button', { name: 'Hover overlay', exact: true })
			.click();

		const readOverlay = () =>
			page.evaluate(() => {
				const { getBlockAttributes, getBlocksByName } =
					window.wp.data.select('core/block-editor');
				const attributes = getBlockAttributes(
					getBlocksByName('visual-portfolio/item-cover')[0]
				);

				return [
					'hoverOverlayColor',
					'customHoverOverlayColor',
					'hoverGradient',
					'customHoverGradient',
				].filter((name) => attributes[name]);
			});
		const swatch = page
			.locator('.components-popover')
			.locator('.components-circular-option-picker__option')
			.first();

		await swatch.click();
		expect(await readOverlay()).toEqual(['customHoverOverlayColor']);

		await page.getByRole('tab', { name: 'Gradient' }).click();
		await swatch.click();
		expect(await readOverlay()).toEqual(['customHoverGradient']);

		await swatch.click();
		expect(await readOverlay()).toEqual([]);
	});
});
