/**
 * Gallery Loop: what a click on an item does.
 *
 * `clickAction` is the whole of the model - a link, a lightbox, or nothing -
 * and only the rendered page can say which of the three an item ended up being.
 * Open the lightbox from a click, walk it with the keyboard, and verify
 * where the focus goes after Escape.
 *
 * Pages are published straight through REST: every test here is about the front
 * end, and one of them runs with JavaScript switched off.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const LIST = 'ul.wp-block-visual-portfolio-item-template';
const ITEM = '.wp-block-visual-portfolio-item-template__item';
const TRIGGER = '[data-vp-popup]';
const TEMPLATE = 'template.vp-portfolio__item-popup';
const LOAD_MORE = '.vp-block-loop-pagination-trigger';
const PAGE_NUMBER = '.vp-block-loop-pagination-numbers a';

const REUSE = '.vp-loop-lightbox';
const POPUP = `${REUSE}, .fancybox-container`;
const POPUP_CAPTION = `${REUSE} div.re-lightbox-caption, .fancybox-caption__body`;
const POPUP_IMAGE = `${REUSE} .re-lightbox-slide[aria-hidden="false"] img.re-lightbox-image, .fancybox-slide--current img.fancybox-image`;
const LIGHTBOX_SCRIPT = /\/build\/gutenberg\/popup\/lightbox\.js(?:\?|$)/;

async function isPro(page) {
	return page.evaluate(() => !!window.VPData?.pro);
}

async function loadJQuery(page) {
	if (!(await page.evaluate(() => !!window.jQuery))) {
		await page.addScriptTag({
			url: '/wp-includes/js/jquery/jquery.min.js',
		});
	}
}

async function usesReuse(page) {
	return page.evaluate(
		() => !window.VPData.pro || window.VPData.loopLightbox === 'reuse'
	);
}

async function expectPosition(page, index, count) {
	if (!(await usesReuse(page))) {
		if (index) {
			await expect(page.locator('[data-fancybox-index]')).toHaveText(
				String(index)
			);
		}
		if (count) {
			await expect(page.locator('[data-fancybox-count]')).toHaveText(
				String(count)
			);
		}
	} else {
		if (index && count > 1) {
			await expect(
				page.locator(`${REUSE} .re-lightbox-counter`)
			).toHaveText(`${index} / ${count}`);
		}
		if (count) {
			await expect(
				page.locator(`${REUSE} .re-lightbox-slide`)
			).toHaveCount(count);
		}
	}
}
// Open and done animating in: the library ignores the keyboard until then.
const PHOTOSWIPE = '.pswp.pswp--open.pswp--animated-in';
const PHOTOSWIPE_COUNTER = '.pswp__counter';

const IMAGES_COUNT = 4;
const TITLE_TEXT = 'The first image';
const CAPTION_TEXT = 'A caption of the first image';
const LINK_URL = 'https://example.com/an-image-of-its-own';

// Long enough to be recognised as a YouTube id, and never requested: the test
// asserts the address of the frame, not what the address answers.
const VIDEO_URL = 'https://www.youtube.com/watch?v=aBcDeFgHiJk';

/**
 * The images of a spec, as the source of a loop wants them.
 *
 * The `url` the spec carries alongside every image is its own note of where the
 * file lives. `link` is the address an image of the gallery points to.
 *
 * @param {Array} items - images of the spec.
 * @return {Array} images of the source.
 */
function toQueryImages(items) {
	return items.map((item) => {
		const image = { id: item.id };

		if (item.title) {
			image.title = item.title;
		}

		if (item.description) {
			image.description = item.description;
		}

		if (item.link) {
			image.url = item.link;
		}

		if (item.videoUrl) {
			image.format = 'video';
			image.video_url = item.videoUrl;
		}

		return image;
	});
}

/**
 * Block markup of a loop whose items carry the given click action.
 *
 * @param {Object}  options             - loop options.
 * @param {string}  options.blockId     - id the loop resolves its query with.
 * @param {number}  options.queryId     - id the URL parameters of the loop are named after.
 * @param {Array}   options.images      - images of the source.
 * @param {string}  options.clickAction - `none`, `url` or `popup`.
 * @param {number}  [options.perPage]   - items per page.
 * @param {boolean} [options.cover]     - render an item cover instead of an item image.
 * @param {boolean} [options.title]     - add an item title that opens the lightbox too.
 * @param {Object}  [options.lightbox]  - caption sources of the loop.
 * @param {Array}   [options.controls]  - inner blocks of the pagination block.
 * @param {Object}  [options.layout]    - attributes of the item template.
 * @return {string} serialized blocks.
 */
function getLoopMarkup({
	blockId,
	queryId,
	images,
	clickAction,
	perPage = IMAGES_COUNT,
	cover = false,
	title = false,
	lightbox,
	controls = [],
	layout = { layoutType: 'grid', layoutColumns: 2 },
}) {
	const loop = {
		block_id: blockId,
		queryId,
		queryType: 'images',
		baseQuery: { perPage, maxPages: 0 },
		imagesQuery: { images: toQueryImages(images) },
		...(lightbox ? { lightbox } : {}),
	};

	let item = cover
		? `<!-- wp:visual-portfolio/item-cover ${JSON.stringify({
				aspectRatio: '1',
				clickAction,
			})} --><!-- wp:visual-portfolio/item-title /--><!-- /wp:visual-portfolio/item-cover -->`
		: `<!-- wp:visual-portfolio/item-image ${JSON.stringify({
				aspectRatio: '1',
				clickAction,
			})} /-->`;

	if (title) {
		item += `<!-- wp:visual-portfolio/item-title ${JSON.stringify({
			clickAction,
		})} /-->`;
	}

	const pagination = controls.length
		? `<!-- wp:visual-portfolio/loop-pagination -->${controls
				.map((name) => `<!-- wp:visual-portfolio/${name} /-->`)
				.join('')}<!-- /wp:visual-portfolio/loop-pagination -->`
		: '';

	return [
		`<!-- wp:visual-portfolio/loop ${JSON.stringify(loop)} -->`,
		'<div class="wp-block-visual-portfolio-loop vp-block-loop">',
		`<!-- wp:visual-portfolio/item-template ${JSON.stringify(layout)} -->`,
		item,
		'<!-- /wp:visual-portfolio/item-template -->',
		pagination,
		'</div>',
		'<!-- /wp:visual-portfolio/loop -->',
	].join('');
}

/**
 * The popup data of every item of the page, in the order they are rendered.
 *
 * @param {import('@playwright/test').Page} page - page under test.
 * @return {Promise<Array>} `{ img, video, title, description }` per item.
 */
function getItemPopups(page) {
	return page.locator(ITEM).evaluateAll(
		(nodes, selector) =>
			nodes.map((node) => {
				const template = node.querySelector(selector);

				return template
					? {
							img: template.dataset.vpPopupImg,
							video: template.dataset.vpPopupVideo,
							title: template.content
								.querySelector(
									'.vp-portfolio__item-popup-title'
								)
								?.textContent.trim(),
							description: template.content
								.querySelector(
									'.vp-portfolio__item-popup-description'
								)
								?.textContent.trim(),
						}
					: null;
			}),
		TEMPLATE
	);
}

async function saveSettings(page, form) {
	// WordPress takes `settings-updated` out of the address as the page loads,
	// so the wait has to start before the click.
	await Promise.all([
		page.waitForURL(/settings-updated=true/),
		form.getByRole('button', { name: 'Save Changes' }).click(),
	]);
}

/**
 * Pick the lightbox vendor in Settings, the way a site owner does.
 *
 * @param {Object} admin  - admin utils.
 * @param {Object} page   - Playwright page.
 * @param {string} vendor - `fancybox` or `photoswipe`.
 */
async function setVendor(admin, page, vendor) {
	await admin.visitAdminPage(
		'edit.php',
		'post_type=portfolio&page=visual-portfolio-settings'
	);

	await page.locator('#vp_popup_gallery-tab').click();
	const form = page.locator('#vp_popup_gallery form');
	await form.locator('summary').filter({ hasText: 'Advanced' }).click();
	const control = form.getByLabel('Vendor Script');
	if ((await control.inputValue()) === vendor) {
		return;
	}
	await control.selectOption(vendor);
	await saveSettings(page, form);
}

test.describe('Gallery Loop click actions and lightbox', () => {
	let images = [];
	let pageIds = [];

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());

		// Uploaded rather than borrowed from the library: the lightbox is
		// asserted against the file behind an item, and a leftover of another
		// spec is not a file this one knows.
		for (let index = 0; index < IMAGES_COUNT; index++) {
			const uploaded = await requestUtils.uploadMedia(
				getFixturePath('image-800x600.png')
			);

			images.push({ id: uploaded.id, url: uploaded.source_url });
		}

		// Every item has a title, so every item title opens the lightbox.
		images.forEach((image, index) => {
			image.title = index ? `Image ${index + 1}` : TITLE_TEXT;
		});

		await requestUtils.rest({
			path: `/wp/v2/media/${images[0].id}`,
			method: 'POST',
			data: { caption: CAPTION_TEXT },
		});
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

		await Promise.all(
			images.map((image) =>
				requestUtils.rest({
					path: `/wp/v2/media/${image.id}`,
					method: 'DELETE',
					params: { force: true },
				})
			)
		);

		pageIds = [];
		images = [];
	});

	/**
	 * Publish a page holding one loop and open it.
	 *
	 * @param {Object} requestUtils - REST utils.
	 * @param {Object} page         - Playwright page.
	 * @param {Object} options      - see `getLoopMarkup()`, plus a page title.
	 * @return {Promise<string>} URL of the published page.
	 */
	async function publishLoop(requestUtils, page, options) {
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: options.pageTitle,
				status: 'publish',
				content: getLoopMarkup(options),
			},
		});

		pageIds.push(created.id);

		await page.goto(created.link, { waitUntil: 'domcontentloaded' });

		return created.link;
	}

	test('the lightbox opens pictures from web and relative addresses', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - image address scheme',
			blockId: 'e2e-popup-scheme',
			queryId: 1,
			images,
			clickAction: 'popup',
		});

		const result = await page.evaluate(() => {
			const enc = (value) => window.VPPopupAPI.encodeAddress(value);

			return {
				https: enc('https://example.com/a.jpg'),
				relative: enc('/wp-content/uploads/a.jpg'),
				chars: enc(
					'https://example.com/a.jpg?x=<1>"2' +
						String.fromCharCode(39) +
						'3(4)'
				),
				other: enc('ftp://example.com/a.jpg'),
				empty: enc(''),
				srcsetOk: window.VPPopupAPI.encodeSrcset(
					'/a.png 1x, https://example.com/b.png 2x'
				),
				srcsetOther: window.VPPopupAPI.encodeSrcset(
					'/a.png 1x, ftp://example.com/b.png 2x'
				),
			};
		});

		expect(result.https).toBe('https://example.com/a.jpg');
		expect(result.relative).toBe('/wp-content/uploads/a.jpg');
		expect(result.chars).toContain('example.com');
		expect(result.chars).not.toContain('<');
		expect(result.other).toBe('');
		expect(result.empty).toBe('');
		expect(result.srcsetOk).toBe('/a.png 1x, https://example.com/b.png 2x');
		expect(result.srcsetOther).toBe('');

		// What a gallery hands to the lightbox, item by item.
		const items = await page.evaluate(() => {
			const gallery = document.createElement('div');
			gallery.innerHTML = [
				'data-vp-popup-img="/a.jpg" data-vp-popup-img-srcset="/s.jpg 1x, ftp://example.com/b.jpg 2x" data-vp-popup-sm-img="ftp://example.com/s.jpg" data-vp-popup-md-img="/m.jpg"',
				'data-vp-popup-img="ftp://example.com/a.jpg"',
				'data-vp-popup-page="https://example.com/post/"',
				'data-vp-popup-img=""',
				'',
			]
				.map(
					(data, index) =>
						`<div class="vp-portfolio__item-wrap" id="item-${index}"><div class="vp-portfolio__item-popup" ${data}></div></div>`
				)
				.join('');

			return window.VPPopupAPI.parseGallery(gallery).map((item) => [
				item.el.id,
				item.src || '',
				item.srcset || '',
				item.srcSmall || '',
				item.srcMedium || '',
			]);
		});

		// Only the refused address leaves the gallery. An item that names a
		// page, or nothing, stays for the extension that opens it.
		expect(items).toEqual([
			['item-0', '/a.jpg', '', '/a.jpg', '/m.jpg'],
			['item-2', '', '', '', ''],
			['item-3', '', '', '', ''],
			['item-4', '', '', '', ''],
		]);
	});

	test('an item links to itself, opens a lightbox or does nothing at all', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - click action url',
			blockId: 'e2e-popup-url',
			queryId: 1,
			images,
			clickAction: 'url',
		});

		await expect(page.locator(`${ITEM} figure a`)).toHaveCount(
			IMAGES_COUNT
		);
		// A link is a link and nothing more - no popup data rides along.
		await expect(page.locator(TRIGGER)).toHaveCount(0);
		await expect(page.locator(TEMPLATE)).toHaveCount(0);

		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - click action none',
			blockId: 'e2e-popup-none',
			queryId: 1,
			images,
			clickAction: 'none',
		});

		await expect(page.locator(`${LIST} ${ITEM}`)).toHaveCount(IMAGES_COUNT);
		await expect(page.locator(`${ITEM} figure a`)).toHaveCount(0);

		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - click action popup',
			blockId: 'e2e-popup-data',
			queryId: 1,
			images,
			clickAction: 'popup',
		});

		await expect(page.locator(TRIGGER)).toHaveCount(IMAGES_COUNT);
		await expect(page.locator(TRIGGER).first()).toHaveAttribute(
			'href',
			images[0].url
		);

		// The item title leads, the way the lightbox of a loop captions a
		// slide unless told otherwise.
		const popups = await getItemPopups(page);

		expect(popups[0]).toMatchObject({
			img: images[0].url,
			title: TITLE_TEXT,
		});
	});

	test('the caption follows the sources the loop picked', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - caption sources',
			blockId: 'e2e-popup-sources',
			queryId: 1,
			images,
			clickAction: 'popup',
			lightbox: { titleSource: 'none', descriptionSource: 'caption' },
		});

		const popups = await getItemPopups(page);

		expect(popups[0].title).toBeUndefined();
		expect(popups[0].description).toBe(CAPTION_TEXT);
	});

	test('an image with a link of its own follows it', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - own link',
			blockId: 'e2e-popup-own-link',
			queryId: 1,
			images: [{ ...images[0], link: LINK_URL }, images[1]],
			clickAction: 'popup',
		});

		const links = page.locator(`${ITEM} figure a`);

		await expect(links.first()).toHaveAttribute('href', LINK_URL);
		await expect(links.first()).not.toHaveAttribute('data-vp-popup');
		await expect(links.nth(1)).toHaveAttribute('data-vp-popup');

		// The lightbox holds the items it can show, and the linked one is not
		// among them - not even through a gallery inside its content.
		await page
			.locator(ITEM)
			.first()
			.evaluate((item) => {
				item.insertAdjacentHTML(
					'afterbegin',
					'<div class="vp-portfolio__item-wrap"><template class="vp-portfolio__item-popup" data-vp-popup-img="https://example.org/nested.jpg"></template></div>'
				);
			});

		await links.nth(1).click();
		await expect(page.locator(POPUP)).toBeVisible();
		await expectPosition(page, 1, 1);
	});

	test('carousel links keep their tab order and the lightbox reveals the photo before returning focus', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - carousel focus',
			blockId: 'e2e-popup-carousel-focus',
			queryId: 1,
			images,
			clickAction: 'popup',
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselRepeat: true,
			},
		});
		test.skip(!(await usesReuse(page)), 'Exercises the Reuse lightbox.');

		const list = page.locator(LIST);
		const links = list.locator(TRIGGER);
		const visible = (link) =>
			link.evaluate((node) => {
				const frame = node
					.closest('.re-carousel')
					.getBoundingClientRect();
				const rect = node.getBoundingClientRect();
				return (
					rect.right > frame.left + 1 && rect.left < frame.right - 1
				);
			});
		await expect(list).toHaveClass(/\bre-carousel\b/);
		await list.focus();
		for (let index = 0; index < IMAGES_COUNT; index++) {
			await page.keyboard.press('Tab');
			await expect(links.nth(index)).toBeFocused();
			await expect.poll(() => visible(links.nth(index))).toBe(true);
		}
		for (let index = IMAGES_COUNT - 2; index >= 0; index--) {
			await page.keyboard.press('Shift+Tab');
			await expect(links.nth(index)).toBeFocused();
			await expect.poll(() => visible(links.nth(index))).toBe(true);
		}

		await list
			.locator(TEMPLATE)
			.nth(1)
			.evaluate((template) => {
				template.remove();
			});
		await page.keyboard.press('Enter');
		const dialog = page.locator(`${REUSE}[open]`);
		await expect(dialog).toBeVisible();
		const close = dialog.locator('.re-lightbox-close');
		await expect(close).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(dialog.locator(':focus')).toHaveCount(1);
		await expect(close).not.toBeFocused();
		await page.keyboard.press('Tab');
		await expect(close).toBeFocused();

		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(links.nth(2)).toBeFocused();
		await expect.poll(() => visible(links.nth(2))).toBe(true);
	});

	test('closing on an offscreen grid photo returns focus to the visible opener', async ({
		page,
		requestUtils,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - grid opener focus',
			blockId: 'e2e-popup-grid-focus',
			queryId: 1,
			images,
			clickAction: 'popup',
			layout: {
				layoutType: 'grid',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
			},
		});
		test.skip(!(await usesReuse(page)), 'Exercises the Reuse lightbox.');

		const links = page.locator(TRIGGER);
		const opener = links.first();
		await expect(opener).toBeInViewport();
		await expect(links.last()).not.toBeInViewport();
		await opener.evaluate((link) => {
			const before = document.createElement('button');
			before.type = 'button';
			link.before(before);
			before.focus({ preventScroll: true });
			link.click();
		});
		const dialog = page.locator(`${REUSE}[open]`);
		await expect(dialog).toBeVisible();
		await page.keyboard.press('ArrowLeft');
		await expectPosition(page, IMAGES_COUNT, IMAGES_COUNT);
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(opener).toBeFocused();
		await expect(opener).toBeInViewport();
	});

	test('closing Fade reveals the destination or returns focus to the opener if the link is hidden', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - Fade focus',
			blockId: 'e2e-popup-fade-focus',
			queryId: 1,
			images,
			clickAction: 'popup',
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselEffect: 'fade',
			},
		});
		test.skip(!(await usesReuse(page)), 'Exercises the Reuse lightbox.');

		const list = page.locator(LIST);
		const links = list.locator(TRIGGER);
		const second = links.nth(1);
		const dialog = page.locator(`${REUSE}[open]`);
		await expect(list).toHaveClass(/\bre-carousel\b/);
		await expect(second).toBeHidden();
		await links.first().focus();
		await page.keyboard.press('Enter');
		await expect(dialog).toBeVisible();
		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 2, IMAGES_COUNT);
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(second).toBeFocused();
		await expect(second).toBeInViewport();

		await page.keyboard.press('Enter');
		await expect(dialog).toBeVisible();
		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 3, IMAGES_COUNT);
		await links.nth(2).evaluate((link) => {
			link.style.visibility = 'hidden';
		});
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(second).toBeFocused();
		await expect(second).toBeInViewport();
	});

	test('closing scripted Fade backward keeps focus on the opener when the destination stays hidden', async ({
		page,
		requestUtils,
	}) => {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await page.addInitScript(() => {
			document.addEventListener('readystatechange', () => {
				document.documentElement.dir = 'rtl';
			});
		});
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - scripted Fade focus',
			blockId: 'e2e-popup-scripted-fade-focus',
			queryId: 1,
			images,
			clickAction: 'popup',
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 1,
				carouselEffect: 'fade',
			},
		});
		test.skip(!(await usesReuse(page)), 'Exercises the Reuse lightbox.');

		const list = page.locator(LIST);
		const links = list.locator(TRIGGER);
		const opener = links.nth(1);
		await expect(list).toHaveClass(/\bvp-carousel-scripted\b/);
		await expect(list).toHaveClass(/\bre-carousel\b/);
		await list.evaluate((element) => {
			element.dispatchEvent(
				new CustomEvent('vp-carousel-go-to', {
					detail: { index: 1, behavior: 'instant' },
				})
			);
		});
		await expect(opener).toBeVisible();
		await opener.focus();
		await page.keyboard.press('Enter');
		const dialog = page.locator(`${REUSE}[open]`);
		await dialog.locator('.re-lightbox-prev').click();
		await expectPosition(page, 1, IMAGES_COUNT);
		await links.first().evaluate((link) => {
			link.style.visibility = 'hidden';
		});
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(opener).toBeFocused();
		await expect(opener).toBeInViewport();
	});

	test('the lightbox opens one slide per item, walks with the keyboard and hands the focus back', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - keyboard',
			blockId: 'e2e-popup-keyboard',
			queryId: 1,
			images,
			clickAction: 'popup',
			title: true,
		});

		// The picture and the title of every item open it, and it holds each
		// item once.
		await expect(page.locator(TRIGGER)).toHaveCount(IMAGES_COUNT * 2);
		const pro = await isPro(page);
		if (!pro) {
			expect(await page.evaluate(() => window.jQuery)).toBeUndefined();
			await page.evaluate(() => {
				window.VPData.settingsPopupGallery.classic_thumbs_auto_start = true;
			});
		}

		await page.locator(TRIGGER).nth(1).click();

		await expect(page.locator(POPUP)).toBeVisible();
		if (!pro) {
			await expect(
				page.locator(`${REUSE} .re-lightbox-thumbnails`)
			).toHaveCount(0);
		}
		await expectPosition(page, 1, IMAGES_COUNT);
		await expect(page.locator(POPUP_CAPTION)).toContainText(TITLE_TEXT);

		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 2, IMAGES_COUNT);

		await page.keyboard.press('ArrowLeft');
		await expectPosition(page, 1, IMAGES_COUNT);

		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 2, IMAGES_COUNT);

		await page.keyboard.press('Escape');
		await expect(page.locator(POPUP)).toBeHidden();

		// Back on the item of the slide the visitor left, not on the top of
		// the document.
		await expect
			.poll(() =>
				page.evaluate(
					(selector) =>
						document.activeElement?.closest(selector) ===
						document.querySelectorAll(selector)[1],
					ITEM
				)
			)
			.toBe(true);
	});

	test('the gallery paints while the lightbox loads and Enter opens the focused photo', async ({
		page,
		requestUtils,
	}) => {
		const { promise: viewerReady, resolve: releaseViewer } =
			Promise.withResolvers();
		const heldRequests = [];
		await page.route(
			/\/build\/gutenberg\/popup\/lightbox\.(js|css)(?:\?|$)/,
			async (route) => {
				heldRequests.push(route.request().resourceType());
				await viewerReady;
				await route.continue();
			}
		);

		try {
			const documentResponse = page.waitForResponse(
				(response) =>
					response.ok() && response.request().isNavigationRequest()
			);
			await publishLoop(requestUtils, page, {
				pageTitle: 'Popup - non-blocking page load',
				blockId: 'e2e-popup-non-blocking',
				queryId: 1,
				images,
				clickAction: 'popup',
			});
			test.skip(!(await usesReuse(page)), 'Requires the Reuse viewer.');

			const html = await (await documentResponse).text();
			const blockingAssets = await page.evaluate((source) => {
				const initial = new DOMParser().parseFromString(
					source,
					'text/html'
				);
				return Array.from(
					initial.head.querySelectorAll(
						'script[src*="/gutenberg/popup/"], link[rel="stylesheet"][href*="/gutenberg/popup/"]'
					)
				)
					.filter((asset) =>
						asset.tagName === 'SCRIPT'
							? !asset.defer &&
								!asset.async &&
								asset.type !== 'module'
							: window.matchMedia(asset.media || 'all').matches
					)
					.map((asset) => asset.outerHTML);
			}, html);
			expect(blockingAssets).toEqual([]);

			await expect
				.poll(() => [...heldRequests].sort())
				.toEqual(['script', 'stylesheet']);
			await expect
				.poll(() =>
					page.evaluate(
						() =>
							performance.getEntriesByName(
								'first-contentful-paint'
							).length
					)
				)
				.toBe(1);
			const trigger = page.locator(TRIGGER).nth(1);
			const image = trigger.locator('img');
			await expect(image).toBeVisible();
			await expect
				.poll(() =>
					image.evaluate(
						(img) => img.complete && img.naturalWidth > 0
					)
				)
				.toBe(true);
			await trigger.focus();
			await page.keyboard.press('Enter');
			await expect(page.locator(REUSE)).toHaveCount(0);

			releaseViewer();
			await expect(page.locator(REUSE)).toHaveAttribute(
				'data-phase',
				'open'
			);
			await expectPosition(page, 2, IMAGES_COUNT);
			await page.keyboard.press('Escape');
			await expect(page.locator(REUSE)).toHaveCount(0);
			await expect(trigger).toBeFocused();
		} finally {
			releaseViewer();
		}
	});

	test('the lightbox opens when a cache plugin serves its script from another address', async ({
		page,
		requestUtils,
	}) => {
		const cachedScript = '/wp-content/litespeed/js/abc.js';
		let script;

		await page.route('**/*', async (route) => {
			if (!route.request().isNavigationRequest()) {
				return route.fallback();
			}

			const response = await route.fetch();
			const html = await response.text();

			return route.fulfill({
				response,
				body: html.replace(
					/[^"']+\/build\/assets\/js\/popup-gallery-data\.js[^"']*/,
					(src) => {
						script = src;
						return cachedScript;
					}
				),
			});
		});
		await page.route(`**${cachedScript}`, async (route) =>
			route.fulfill({ response: await route.fetch({ url: script }) })
		);

		const cachedResponse = page.waitForResponse(`**${cachedScript}`);
		const link = await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - script served by a cache plugin',
			blockId: 'e2e-popup-cached-script',
			queryId: 1,
			images,
			clickAction: 'popup',
		});
		expect((await cachedResponse).ok()).toBe(true);
		test.skip(!(await usesReuse(page)), 'Requires the Reuse viewer.');

		await page.locator(TRIGGER).nth(1).click();
		await expect(page.locator(REUSE)).toHaveAttribute('data-phase', 'open');
		await expectPosition(page, 2, IMAGES_COUNT);
		// Deep links of Pro add a hash.
		const pro = await isPro(page);
		await expect(page).toHaveURL(
			({ href }) => (pro ? href.split('#')[0] : href) === link
		);
	});

	test('a direct photo link opens the requested slide in the second gallery', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!process.env.CORE, 'Deep linking is provided by Pro.');
		await requestUtils.activatePlugin('vpf-test-settings-helper');
		const setDeepLinking = (value) =>
			requestUtils.rest({
				path: '/vpf-test/v1/set-option',
				method: 'POST',
				data: {
					section: 'vp_popup_gallery',
					option: 'deep_linking',
					value,
				},
			});

		await setDeepLinking('on');
		try {
			const created = await requestUtils.rest({
				path: '/wp/v2/pages',
				method: 'POST',
				data: {
					title: 'Popup - cold deep link',
					status: 'publish',
					content: [1, 2]
						.map((queryId) =>
							getLoopMarkup({
								blockId: `e2e-popup-deep-link-${queryId}`,
								queryId,
								images:
									queryId === 1 ? images.slice(0, 1) : images,
								clickAction: 'popup',
							})
						)
						.join(''),
				},
			});
			pageIds.push(created.id);
			const url = new URL(created.link);
			url.hash = '&gid=e2e-popup-deep-link-2&pid=2';
			const loadingViewer = page.waitForRequest(LIGHTBOX_SCRIPT);
			await page.goto(url.href);
			await loadingViewer;
			await expect(page.locator(REUSE)).toBeVisible();
			await expectPosition(page, 2, IMAGES_COUNT);
			await page.keyboard.press('Escape');
			await expect(page.locator(REUSE)).toHaveCount(0);
		} finally {
			await setDeepLinking('off');
		}
	});

	for (const withJQuery of [false, true]) {
		test(`Reuse emits all popup events ${withJQuery ? 'with' : 'without'} jQuery`, async ({
			page,
			requestUtils,
		}) => {
			await publishLoop(requestUtils, page, {
				pageTitle: 'Popup - events',
				blockId: 'e2e-popup-events',
				queryId: 1,
				images,
				clickAction: 'popup',
			});
			test.skip(
				!(await usesReuse(page)),
				'This test uses the Reuse viewer.'
			);
			test.skip(
				!withJQuery && (await isPro(page)),
				'The installed Pro version may enqueue jQuery.'
			);

			if (withJQuery) {
				await loadJQuery(page);
			} else {
				expect(
					await page.evaluate(() => window.jQuery)
				).toBeUndefined();
			}

			const events = [
				['vp-before-init-popup', 'beforeInitPopup', 4],
				['vp-init-popup', 'initPopup', 5],
				['vp-before-change-popup', 'beforeChangePopup', 3],
				['vp-after-change-popup', 'afterChangePopup', 3],
				['vp-before-close-popup', 'beforeClosePopup', 3],
				['vp-destroy-popup', 'destroyPopup', 3],
			];

			await page.evaluate((pairs) => {
				const loop = document.querySelector('.vp-block-loop');
				const gallery = window.VPPopupAPI.getLoopGallery(loop);
				window.vpfPopupEvents = [];

				for (const [nativeName, jqueryName] of pairs) {
					const jqueryCalls = [];
					for (const namespace of ['vpf', `vpf-uid-${gallery.uid}`]) {
						window
							.jQuery?.(document)
							.on(
								`${jqueryName}.${namespace}`,
								(event, ...args) =>
									jqueryCalls.push({ event, args })
							);
					}

					document.addEventListener(nativeName, (event) => {
						const { detail } = event;
						window.vpfPopupEvents.push([
							event.type,
							detail.length,
							event.target === loop && detail[0] === gallery,
							jqueryCalls
								.splice(0)
								.map(({ event: jqueryEvent, args }) => [
									jqueryEvent.namespace,
									jqueryEvent.target === loop &&
										args.length === detail.length &&
										args.every(
											(arg, index) =>
												arg === detail[index]
										),
								]),
						]);
					});
				}
			}, events);

			await page.locator(TRIGGER).first().click();
			await expectPosition(page, 1, IMAGES_COUNT);
			await page.keyboard.press('ArrowRight');
			await expectPosition(page, 2, IMAGES_COUNT);
			await page.keyboard.press('Escape');
			await expect(page.locator(REUSE)).toBeHidden();

			await expect
				.poll(() => page.evaluate(() => window.vpfPopupEvents))
				.toEqual(
					events.map(([name, , length]) => [
						name,
						length,
						true,
						withJQuery
							? [
									['vpf', true],
									['vpf-uid-e2e-popup-events', true],
								]
							: [],
					])
				);
		});
	}

	[
		['a grid', { layoutType: 'grid', layoutColumns: 2 }],
		[
			'a carousel whose effect wraps the items',
			{ layoutType: 'carousel', carouselEffect: 'slideshow' },
		],
	].forEach(([name, layout]) => {
		test(`a gallery inside the content of an item stays out of its lightbox, in ${name}`, async ({
			page,
			requestUtils,
		}) => {
			await publishLoop(requestUtils, page, {
				pageTitle: `Popup - nested gallery in ${name}`,
				blockId: `e2e-popup-nested-${layout.layoutType}`,
				queryId: 1,
				images,
				clickAction: 'popup',
				layout,
			});

			// What an item description showing a post's content brings with
			// it: a classic gallery, whose items carry popup data of their
			// own, ahead of the item's own.
			await page
				.locator(ITEM)
				.nth(1)
				.evaluate((item) => {
					(
						item.querySelector(
							'.wp-block-visual-portfolio-item-template__card'
						) || item
					).insertAdjacentHTML(
						'afterbegin',
						'<div class="vp-portfolio__item-wrap"><template class="vp-portfolio__item-popup" data-vp-popup-img="https://example.org/nested.jpg"><h3 class="vp-portfolio__item-popup-title">Nested</h3></template></div>'
					);
				});

			await page
				.locator(ITEM)
				.nth(1)
				.locator(TRIGGER)
				.first()
				.dispatchEvent('click');

			await expectPosition(page, 2, IMAGES_COUNT);
			await expect(page.locator(POPUP_CAPTION)).toContainText('Image 2');
		});
	});

	test('the cover opens the lightbox', async ({ page, requestUtils }) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - cover',
			blockId: 'e2e-popup-cover',
			queryId: 1,
			images,
			clickAction: 'popup',
			cover: true,
		});

		// The gallery the lightbox names in its events is the loop, by the id
		// an address can name it by again.
		await loadJQuery(page);
		await page.evaluate(() => {
			window
				.jQuery(document)
				.on('initFancybox.vpf initPopup.vpf', (event, self) => {
					window.vpOpenedFor = self.uid;
				});
		});

		// The cover renders its trigger as the anchor that covers the whole
		// item, which is the other of the two blocks that can open a popup.
		await page.locator(TRIGGER).first().click();
		await expect(page.locator(POPUP)).toBeVisible();
		await expectPosition(page, 1, IMAGES_COUNT);

		expect(await page.evaluate(() => window.vpOpenedFor)).toBe(
			'e2e-popup-cover'
		);
	});

	test('Free extensions can wrap open and change viewer options', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - Reuse extension',
			blockId: 'e2e-popup-reuse-extension',
			queryId: 1,
			images,
			clickAction: 'popup',
			lightbox: {
				titleSource: 'item_title',
				descriptionSource: 'item_author',
			},
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');

		await loadJQuery(page);
		await page.evaluate(() => {
			window.VPData.settingsPopupGallery.background_color = '#345678';
			window.VPData.settingsPopupGallery.show_thumbs = true;
			window.VPData.settingsPopupGallery.show_share_button = true;
			window.vpfChangeEvents = [];
			const api = window.VPPopupAPI;
			const open = api.open;
			api.open = (items, index, gallery) =>
				open(items, index + 1, gallery);
			window
				.jQuery(document)
				.on('beforeInitPopup.vpf', (event, gallery, options) => {
					options.controls.close = false;
					options.shareUrl = ({ index }) =>
						`https://example.org/gallery/${index + 1}`;
				})
				.on(
					'beforeChangePopup.vpf',
					(event, gallery, lightbox, change) => {
						window.vpfChangeEvents.push([
							event.type,
							lightbox.getState().index,
							change.nextIndex,
						]);
					}
				)
				.on('afterChangePopup.vpf', (event, gallery, lightbox) => {
					window.vpfChangeEvents.push([
						event.type,
						lightbox.getState().index,
					]);
				});
		});

		await page.locator(TRIGGER).first().click();
		await expectPosition(page, 2, IMAGES_COUNT);
		await expect(page.locator(`${REUSE} .re-lightbox-close`)).toHaveCount(
			0
		);
		await expect(
			page.locator(`${REUSE} div.re-lightbox-caption h3`)
		).toHaveText('Image 2');

		const thumbnails = page.getByRole('button', { name: 'Thumbnails' });
		const strip = page.locator(REUSE).locator('.re-lightbox-thumbnails');
		await expect(thumbnails).toHaveAttribute('aria-expanded', 'false');
		await expect(strip).toHaveCount(0);
		await thumbnails.click();
		await expect(strip).toBeVisible();
		await expect(thumbnails).toHaveAttribute('aria-expanded', 'true');
		await thumbnails.click();
		await expect(strip).toHaveCount(0);
		await expectPosition(page, 2, IMAGES_COUNT);

		const share = page.getByRole('button', { name: 'Share', exact: true });
		expect((await share.boundingBox()).width).toBe(
			(await thumbnails.boundingBox()).width
		);
		await page.keyboard.press('Tab');
		await expect(share).toBeFocused();
		await page.keyboard.press('Space');
		await expect(share).toHaveAttribute('aria-expanded', 'true');
		const facebook = page.getByRole('link', { name: 'Facebook' });
		await page.keyboard.press('Tab');
		await expect(facebook).toBeFocused();
		expect(
			new URL(await facebook.getAttribute('href')).searchParams.get('u')
		).toBe('https://example.org/gallery/2');

		await page.evaluate(
			(count) => window.VPPopupAPI.instance.goTo(count - 1),
			IMAGES_COUNT
		);
		await expectPosition(page, IMAGES_COUNT, IMAGES_COUNT);
		await expect
			.poll(async () =>
				new URL(await facebook.getAttribute('href')).searchParams.get(
					'u'
				)
			)
			.toBe(`https://example.org/gallery/${IMAGES_COUNT}`);
		expect(await page.evaluate(() => window.vpfChangeEvents)).toEqual([
			['beforeChangePopup', 1, IMAGES_COUNT - 1],
			['afterChangePopup', IMAGES_COUNT - 1],
		]);
		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 1, IMAGES_COUNT);
		await page.keyboard.press('Escape');
		await expect(share).toHaveAttribute('aria-expanded', 'false');
		await expect(share).toBeFocused();
		await expect(facebook).toBeHidden();
		await expect(page.locator(REUSE)).toBeVisible();

		await page.keyboard.press('Enter');
		await expect(facebook).toBeVisible();
		const viewport = await page
			.locator(`${REUSE} .re-lightbox-viewport`)
			.boundingBox();
		await page.mouse.click(viewport.x + 4, viewport.y + 100);
		await expect(facebook).toBeHidden();
		await expect(share).toBeFocused();
		await expect(page.locator(REUSE)).toBeVisible();

		await page.evaluate(() => window.VPPopupAPI.close());
		await expect(page.locator(REUSE)).toHaveCount(0);
		await expect
			.poll(() => page.evaluate(() => window.VPPopupAPI.instance))
			.toBe(false);
	});

	test('Free reserves only the visible viewport caption above the bottom strip', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await page.setViewportSize({ width: 680, height: 560 });
		const title = 'A long title with words that wrap. '.repeat(24).trim();
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - caption spacing',
			blockId: 'e2e-popup-caption-spacing',
			queryId: 1,
			images: [{ ...images[0], title }, images[1], images[2]],
			clickAction: 'popup',
			lightbox: {
				titleSource: 'item_title',
				descriptionSource: 'caption',
			},
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');
		await loadJQuery(page);
		await page.evaluate(() => {
			window.VPData.settingsPopupGallery.show_thumbs = true;
			window.VPData.settingsPopupGallery.thumbs_auto_start = true;
			window
				.jQuery(document)
				.on(
					'beforeInitPopup.vpf',
					(event, gallery, options, slides) => {
						slides[2].caption = '';
					}
				);
		});

		await page.locator(TRIGGER).first().click();
		const viewer = page.locator(REUSE);
		const caption = page.locator(POPUP_CAPTION);
		const strip = viewer.locator('.re-lightbox-thumbnails');
		const viewport = viewer.locator('.re-lightbox-viewport');
		const slide = viewer.locator('.re-lightbox-slide[aria-hidden="false"]');
		const reservedRoom = () =>
			slide.evaluate((node) =>
				parseFloat(getComputedStyle(node).paddingBottom)
			);
		const captionRoom = async () => {
			const view = await viewport.boundingBox();
			const text = await caption.boundingBox();
			return Math.ceil(view.y + view.height - text.y);
		};
		await expect(viewer).toHaveAttribute('data-phase', 'open');
		await expect(caption).toContainText(title);
		await expect(caption).toContainText(CAPTION_TEXT);
		// Reuse reserves the caption, one footer gap above it and what lies
		// under it, less the footer's bottom inset, which the photo's padding
		// already keeps clear.
		const captionReserve = async () =>
			(await captionRoom()) -
			(await viewer.locator('.re-lightbox-footer').evaluate((node) => {
				const style = getComputedStyle(node);
				return (
					node.parentElement.getBoundingClientRect().bottom -
					node.getBoundingClientRect().bottom -
					parseFloat(style.rowGap)
				);
			}));
		await expect.poll(reservedRoom).toBe(await captionReserve());
		const longRoom = await reservedRoom();
		expect((await strip.boundingBox()).y).toBeGreaterThan(
			(await caption.boundingBox()).y +
				(await caption.boundingBox()).height
		);

		await page.keyboard.press('ArrowRight');
		await expect(caption).toHaveText('Image 2');
		await expect.poll(reservedRoom).toBe(await captionReserve());
		const shortRoom = await reservedRoom();
		expect(shortRoom).toBeLessThan(longRoom);

		const thumbnails = viewer.getByRole('button', { name: 'Thumbnails' });
		await thumbnails.click();
		await expect(strip).toHaveCount(0);
		await expect.poll(reservedRoom).toBe(await captionReserve());
		expect(await reservedRoom()).toBeLessThan(shortRoom);
		await page.keyboard.press('ArrowRight');
		await expect(caption).toBeHidden();
		await expect.poll(reservedRoom).toBe(0);

		await thumbnails.click();
		await page.keyboard.press('Home');
		await expect(caption).toContainText(title);
		await page.setViewportSize({ width: 390, height: 844 });
		await expect(strip).toBeVisible();
		await expect.poll(reservedRoom).toBe(await captionReserve());
		const image = await page.locator(POPUP_IMAGE).boundingBox();
		expect(
			(await caption.boundingBox()).y - image.y - image.height
		).toBeGreaterThan(16);

		await page.setViewportSize({ width: 680, height: 360 });
		await expect(strip).toBeHidden();
		await expect.poll(reservedRoom).toBe(await captionReserve());
		expect(
			await caption.evaluate((node) => node.scrollHeight)
		).toBeGreaterThan((await caption.boundingBox()).height);
		await caption.focus();
		await page.keyboard.press('End');
		await expect
			.poll(() => caption.evaluate((node) => node.scrollTop))
			.toBeGreaterThan(0);
		await expectPosition(page, 1, 3);
	});

	test('Free keeps a tall photo pannable beside the side thumbnail strip', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await page.setViewportSize({ width: 900, height: 680 });
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - tall photo',
			blockId: 'e2e-popup-tall',
			queryId: 1,
			images: images.slice(0, 2),
			clickAction: 'popup',
			lightbox: { titleSource: 'item_title' },
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');
		await loadJQuery(page);
		await page.evaluate(() => {
			const image = document.createElement('canvas');
			image.width = 500;
			image.height = 1800;
			const context = image.getContext('2d');
			context.fillStyle = '#386c83';
			context.fillRect(0, 0, 500, 900);
			context.fillStyle = '#82ad76';
			context.fillRect(0, 900, 500, 900);
			const src = image.toDataURL();
			window.VPData.settingsPopupGallery.show_thumbs = true;
			window.VPData.settingsPopupGallery.thumbs_auto_start = true;
			window
				.jQuery(document)
				.on(
					'beforeInitPopup.vpf',
					(event, gallery, options, slides) => {
						options.thumbnails = 'side';
						Object.assign(slides[0], {
							src,
							srcset: '',
							width: image.width,
							height: image.height,
						});
					}
				);
		});

		await page.locator(TRIGGER).first().click();
		const viewer = page.locator(REUSE);
		await expect(viewer).toHaveAttribute('data-phase', 'open');
		await expect(viewer).toHaveAttribute('data-thumbnails', 'side');
		const strip = viewer.locator('.re-lightbox-thumbnails');
		const caption = viewer.locator('.vp-loop-lightbox-caption');
		const image = page.locator(POPUP_IMAGE);
		await expect(caption).toHaveText(TITLE_TEXT);
		const photo = await image.boundingBox();
		expect(photo.height).toBe(1800);
		expect(photo.y + 1).toBeGreaterThanOrEqual(
			(await viewer.locator('.re-lightbox-stage').boundingBox()).y
		);
		expect(photo.x + photo.width).toBeLessThan(
			(await strip.boundingBox()).x
		);
		await page.keyboard.press('ArrowDown');
		await expect
			.poll(async () => (await image.boundingBox()).y)
			.toBeLessThan(photo.y);
		await expectPosition(page, 1, 2);

		await page.setViewportSize({ width: 390, height: 844 });
		await expect(viewer).toHaveAttribute('data-thumbnails', 'bottom');
		await expect(strip).toBeVisible();
		expect((await strip.boundingBox()).y).toBeGreaterThan(
			(await caption.boundingBox()).y +
				(await caption.boundingBox()).height
		);
	});

	test('Free keeps toolbar actions usable at zoom and disables real arrows at the ends', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await page.setViewportSize({ width: 960, height: 700 });
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - zoom and arrow controls',
			blockId: 'e2e-popup-zoom-controls',
			queryId: 1,
			images: images.slice(0, 2),
			clickAction: 'popup',
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');
		// wp-env names the site after the checkout. A wrapped title can
		// push the opener below the viewport after the resize.
		await page.addStyleTag({
			content: 'header .wp-block-site-title { display: none; }',
		});
		await loadJQuery(page);
		await page.evaluate(() => {
			Object.assign(window.VPData.settingsPopupGallery, {
				show_thumbs: true,
				show_share_button: true,
			});
			window
				.jQuery(document)
				.on('beforeInitPopup.vpf', (event, gallery, options) => {
					Object.assign(options.controls, {
						arrows: true,
						close: true,
						download: true,
						fullscreen: true,
						slideshow: true,
						zoom: true,
					});
					options.loop = false;
				});
		});

		const trigger = page.locator(TRIGGER).first();
		await trigger.click();
		const viewer = page.locator(REUSE);
		await expect(viewer).toHaveAttribute('data-phase', 'open');
		const previous = viewer.getByRole('button', { name: /^Previous/ });
		const next = viewer.getByRole('button', { name: /^Next/ });
		const close = viewer.getByRole('button', { name: /^Close/ });
		await expect(previous).toBeVisible();
		await expect(previous).toBeDisabled();
		await expect(previous).toHaveCSS('opacity', '0.3');
		await expect(next).toBeEnabled();
		await close.focus();
		await page.keyboard.press('Tab');
		await expect(next).toBeFocused();
		const disabled = await previous.boundingBox();
		await page.mouse.click(
			disabled.x + disabled.width / 2,
			disabled.y + disabled.height / 2
		);
		await expectPosition(page, 1, 2);
		await next.click();
		await expectPosition(page, 2, 2);
		await expect(next).toBeVisible();
		await expect(next).toBeDisabled();
		await expect(next).toHaveCSS('opacity', '0.3');
		await expect(previous).toBeEnabled();
		await previous.click();
		await expectPosition(page, 1, 2);

		const toolbar = viewer.locator('.re-lightbox-toolbar-end');
		const controls = toolbar.locator('.re-lightbox-button');
		const geometry = () =>
			controls.evaluateAll((nodes) =>
				nodes.map((node) => {
					const { x, y, width } = node.getBoundingClientRect();
					const { visibility, pointerEvents } =
						getComputedStyle(node);
					return { x, y, width, visibility, pointerEvents };
				})
			);
		const beforeZoom = await geometry();
		expect(beforeZoom).toHaveLength(7);
		const zoom = toolbar.locator('.re-lightbox-zoom');
		await zoom.focus();
		await page.keyboard.press('Enter');
		await expect(viewer).toHaveAttribute('data-zoomed', 'true');
		await expect(zoom).toBeFocused();
		await expect.poll(geometry).toEqual(beforeZoom);

		await page.setViewportSize({ width: 320, height: 240 });
		await expect(trigger).toBeInViewport();
		const share = toolbar.getByRole('button', {
			name: 'Share',
			exact: true,
		});
		await share.click();
		const panel = viewer.locator('.vp-loop-lightbox-share-links');
		await expect(panel).toBeVisible();
		const { x, y, width, height } = await panel.boundingBox();
		expect(width).toBeGreaterThanOrEqual(176);
		expect(x).toBeGreaterThanOrEqual(0);
		expect(x + width).toBeLessThanOrEqual(320);
		expect(y + height).toBeLessThanOrEqual(240);
		await page.keyboard.press('Tab');
		const facebook = panel.getByRole('link', { name: 'Facebook' });
		await expect(facebook).toBeFocused();
		await expect(facebook).toHaveCSS('outline-style', 'solid');
		await page.keyboard.press('Escape');
		await expect(share).toBeFocused();
		await expect(panel).toBeHidden();
		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);
		await expect(trigger).toBeFocused();
	});

	test('opened with a pointer the photo takes the focus, not the close button', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - pointer focus',
			blockId: 'e2e-popup-pointer-focus',
			queryId: 1,
			images: [
				...images.slice(0, 2),
				{ ...images[2], videoUrl: VIDEO_URL },
				images[3],
			],
			clickAction: 'popup',
		});
		test.skip(!(await usesReuse(page)), 'Requires the Reuse viewer.');

		await page.locator(TRIGGER).first().click();
		const viewer = page.locator(REUSE);
		const close = viewer.locator('.re-lightbox-close');
		await expect(viewer).toHaveAttribute('data-phase', 'open');
		await expect(viewer.locator('.re-lightbox-viewport')).toBeFocused();

		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 2, IMAGES_COUNT);
		await page.keyboard.press('Tab');
		await expect(viewer.locator('button:focus-visible')).toHaveCount(1);
		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);

		// Past the photo, Tab would enter the frame of a player, where Escape
		// no longer closes the viewer.
		await page.locator(TRIGGER).nth(2).click();
		await expect(viewer).toHaveAttribute('data-phase', 'open');
		await expect(close).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);

		await page.locator(TRIGGER).nth(1).click();
		await expect(viewer).toHaveAttribute('data-phase', 'open');
		await expect(viewer.locator('.re-lightbox-viewport')).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(close).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);
	});

	for (const cover of [false, true]) {
		test(`the Elementor styles keep the shape of ${cover ? 'a cover' : 'an image'}`, async ({
			page,
			requestUtils,
		}) => {
			await publishLoop(requestUtils, page, {
				pageTitle: 'Popup - Elementor styles',
				blockId: 'e2e-popup-elementor-styles',
				queryId: 1,
				images,
				clickAction: 'popup',
				cover,
			});

			const image = page.locator(`${ITEM} img`).first();
			const shape = () =>
				image.evaluate((node) => {
					const { width, height } = node.getBoundingClientRect();
					const { borderRadius } = window.getComputedStyle(node);
					return { width, height, borderRadius };
				});
			await image.evaluate((node) => {
				document.body.classList.add('elementor');
				const figure = node.closest('figure');
				if (figure) {
					figure.style.borderRadius = '12px';
				}
			});
			const before = await shape();

			// The rule as Elementor 4.4 prints it.
			await page.addStyleTag({
				content:
					'.elementor img { border: none; border-radius: 0; box-shadow: none; height: auto; max-width: 100%; }',
			});
			expect(await shape()).not.toEqual(before);

			await page.addStyleTag({
				path: path.join(
					__dirname,
					'../../../build/assets/css/3rd/plugin-elementor.css'
				),
			});
			expect(await shape()).toEqual(before);
		});
	}

	test('a slide sharing a cover shows its own preview while loading', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - shared cover',
			blockId: 'e2e-popup-shared-cover',
			queryId: 1,
			images,
			clickAction: 'popup',
			title: true,
		});
		test.skip(!(await usesReuse(page)), 'Requires the Reuse viewer.');
		const cover = page.locator(ITEM).first();
		await cover.locator('img').evaluate((img) => img.decode());
		const trigger = cover.locator(TRIGGER).last();
		await trigger.focus();
		const full = new URL('/album-full.png', page.url()).href;
		const pending = Promise.withResolvers();
		await page.route(full, pending.resolve);
		const fromCover = await trigger.evaluate(
			async (link, { src, srcSmall, selector }) => {
				const api = window.VPPopupAPI;
				const gallery = api.getLoopGallery(
					link.closest('.vp-block-loop')
				);
				const item = {
					type: 'image',
					el: link.closest(selector),
					linkEl: link,
					isAlbumImage: true,
					width: 800,
					height: 600,
				};
				const picture = item.el.querySelector('img');
				const tile = picture.currentSrc;
				const first = {
					...item,
					src: `${tile}?full`,
					srcset: `${tile} 800w`,
				};
				await api.openReuse(
					[first, { ...item, src, srcSmall }],
					0,
					gallery
				);
				return api.instance.getState().item.origin() === picture;
			},
			{ src: full, srcSmall: images[1].url, selector: ITEM }
		);
		expect(fromCover).toBe(true);
		await expect(page.locator(REUSE)).toHaveAttribute('data-phase', 'open');
		// Nor does a slide without a caption borrow the one of the cover.
		await expect(page.locator(POPUP_CAPTION)).toBeHidden();
		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 2, 2);
		const route = await pending.promise;
		await expect(page.locator(POPUP_IMAGE)).toHaveAttribute(
			'src',
			images[1].url
		);
		await route.fulfill({ path: getFixturePath('image-800x600.png') });
		await expect(page.locator(POPUP_IMAGE)).toHaveAttribute('src', full);
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
	});

	test('Free closes into the cropped picture and returns focus to its title', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - picture origin',
			blockId: 'e2e-popup-picture-origin',
			queryId: 1,
			images,
			clickAction: 'popup',
			title: true,
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		const first = page.locator(ITEM).first();
		const picture = first.locator('img');
		const title = first.locator(TRIGGER).last();
		await picture.evaluate((node) => {
			node.style.objectPosition = '100% 50%';
		});
		await title.focus();
		await page.keyboard.press('Enter');
		await expect(page.locator(REUSE)).toHaveAttribute('data-phase', 'open');
		await page.evaluate(() => void window.VPPopupAPI.close());
		const landing = page.locator('.re-lightbox-landing');
		const clip = await landing.evaluate((node) =>
			node
				.getAnimations()
				.map(
					(animation) =>
						animation.effect.getKeyframes().at(-1).clipPath
				)
				.find(Boolean)
		);
		expect(clip).toMatch(/^inset\(0px 0px 0px [1-9][\d.]*px/);
		await expect(page.locator(REUSE)).toHaveCount(0);
		await expect(title).toBeFocused();
	});

	test('Reuse keeps the stage below the admin bar when closing after paging', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - admin bar',
			blockId: 'e2e-popup-admin-bar',
			queryId: 1,
			images,
			clickAction: 'popup',
		});
		test.skip(!(await usesReuse(page)), 'Requires the Reuse viewer.');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await page.addStyleTag({
			content: 'html { --wp-admin--admin-bar--height: 32px; }',
		});
		await page.locator(TRIGGER).first().click();
		await expect(page.locator(REUSE)).toHaveAttribute('data-phase', 'open');
		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 2, IMAGES_COUNT);
		const heights = await page
			.locator('.re-lightbox-stage')
			.evaluate((stage) => {
				const open = stage.clientHeight;
				window.VPPopupAPI.close();
				return [open, stage.clientHeight];
			});
		expect(heights[1]).toBe(heights[0]);
	});

	test('Reuse returns visible keyboard focus to the current cover after paging', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - current cover focus',
			blockId: 'e2e-popup-current-cover-focus',
			queryId: 1,
			images,
			clickAction: 'popup',
			cover: true,
		});
		test.skip(!(await usesReuse(page)), 'Requires the Reuse viewer.');
		const covers = page.locator(
			'.wp-block-visual-portfolio-item-cover__link[data-vp-popup]'
		);
		await covers.first().focus();
		await page.keyboard.press('Enter');
		await expect(page.locator(REUSE)).toHaveAttribute('data-phase', 'open');
		await page.keyboard.press('ArrowRight');
		await expectPosition(page, 2, IMAGES_COUNT);
		await page.keyboard.press('Escape');
		await expect(page.locator(REUSE)).toHaveCount(0);
		await expect(covers.nth(1)).toBeFocused();
		await expect(
			covers.nth(1).and(page.locator(':focus-visible'))
		).toHaveCount(1);
	});

	test('Free Share uses the open image when no extension supplies an address', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - share original photo',
			blockId: 'e2e-popup-share-original',
			queryId: 1,
			images,
			clickAction: 'popup',
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');
		await page.evaluate(() => {
			window.VPData.settingsPopupGallery.show_share_button = true;
		});
		await page.locator(TRIGGER).first().click();
		const dialog = page.locator(REUSE);
		await dialog.getByRole('button', { name: 'Share' }).click();
		const address = await dialog
			.getByRole('link', { name: 'Facebook' })
			.getAttribute('href');
		expect(new URL(address).searchParams.get('u')).toBe(images[0].url);
	});

	test('Free stops a non-looping slideshow at the last picture', async ({
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - finite slideshow',
			blockId: 'e2e-popup-finite-slideshow',
			queryId: 1,
			images,
			clickAction: 'popup',
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');
		await loadJQuery(page);
		await page.evaluate(() => {
			window
				.jQuery(document)
				.on('beforeInitPopup.vpf', (event, self, options) => {
					options.loop = false;
					options.slideshow = { interval: 100 };
				});
		});
		await page.locator(TRIGGER).first().click();
		await expect(page.locator(REUSE)).toHaveAttribute('data-phase', 'open');
		await page.evaluate(() => {
			window.VPPopupAPI.instance.goTo(2);
			window.VPPopupAPI.instance.play();
		});
		await expect
			.poll(() =>
				page.evaluate(() => {
					const { index, isPlaying } =
						window.VPPopupAPI.instance.getState();
					return { index, isPlaying };
				})
			)
			.toEqual({ index: 3, isPlaying: false });
	});

	for (const vendor of ['reuse', 'fancybox', 'photoswipe']) {
		test(`Reuse loads only what the page needs with ${vendor} selected`, async ({
			admin,
			page,
			requestUtils,
		}) => {
			test.skip(
				!!process.env.CORE,
				'This test supplies the Pro viewer hooks.'
			);
			const loader = 'wp-content/mu-plugins/vpf-loop-vendor-assets.php';
			const runPHP = (code) =>
				execFileSync('npm', [
					'run',
					'wp-env',
					'--',
					'run',
					'tests-cli',
					'php',
					'-r',
					code,
				]);
			const proViewer = `<?php
add_action( 'template_redirect', static function () {
	define( 'VISUAL_PORTFOLIO_PRO', true );
} );
add_filter( 'vpf_global_data', static function ( $data ) {
	$data['loopLightbox'] = 'reuse';
	return $data;
} );
add_action( 'vpf_loop_popup_enqueue', static function () {
	wp_enqueue_style( 'visual-portfolio-loop-popup' );
} );
`;
			const legacy = `<!-- wp:visual-portfolio/block ${JSON.stringify({
				block_id: 'e2e-legacy-vendor',
				setup_wizard: 'false',
				content_source: 'images',
				images: images.slice(0, 2).map(({ id }) => ({ id })),
				items_click_action: 'popup_gallery',
				layout: 'grid',
			})} /-->`;
			const loop = getLoopMarkup({
				blockId: 'e2e-reuse-vendor',
				queryId: 1,
				images,
				clickAction: 'popup',
			});

			await setVendor(admin, page, vendor);
			try {
				runPHP(
					`if (!is_dir('wp-content/mu-plugins')) mkdir('wp-content/mu-plugins'); file_put_contents('${loader}', base64_decode('${Buffer.from(proViewer).toString('base64')}'));`
				);

				let classicUrl;
				for (const [name, content] of [
					['legacy', legacy],
					[
						'mixed',
						vendor === 'fancybox' ? loop + legacy : legacy + loop,
					],
					['reuse', loop],
				]) {
					const created = await requestUtils.rest({
						path: '/wp/v2/pages',
						method: 'POST',
						data: {
							title: `Popup assets - ${vendor} - ${name}`,
							status: 'publish',
							content,
						},
					});
					pageIds.push(created.id);
					if (name === 'legacy') {
						classicUrl = created.link;
					}
					await page.goto(created.link);
					expect(await isPro(page)).toBe(true);

					const hasClassic = name !== 'reuse';
					await expect(
						page.locator('script[id="jquery-core-js"]')
					).toHaveCount(Number(hasClassic));
					for (const candidate of ['fancybox', 'photoswipe']) {
						await expect(
							page.locator(
								`script[id="visual-portfolio-plugin-${candidate}-js"]`
							)
						).toHaveCount(
							Number(hasClassic && vendor === candidate)
						);
					}
					expect(
						await page.evaluate(() => typeof window.jQuery)
					).toBe(hasClassic ? 'function' : 'undefined');

					if (name !== 'legacy') {
						await page.locator(TRIGGER).first().click();
						await expect(page.locator(REUSE)).toBeVisible();
						await page.keyboard.press('Escape');
						await expect(page.locator(REUSE)).toHaveCount(0);
					}
					if (hasClassic) {
						await page
							.locator(
								'.vp-portfolio__item a.vp-portfolio__item-meta'
							)
							.first()
							.click();
						await expect(
							page.locator(
								{
									reuse: REUSE,
									fancybox: '.fancybox-container',
									photoswipe: PHOTOSWIPE,
								}[vendor]
							),
							`Opens the classic gallery on the ${name} page`
						).toBeVisible();

						if (vendor === 'reuse') {
							await expectPosition(page, 1, 2);
							await page.keyboard.press('ArrowRight');
							await expectPosition(page, 2, 2);
							await page.keyboard.press('Escape');
							await expect(page.locator(REUSE)).toHaveCount(0);
							await expect(
								page
									.locator('.vp-portfolio__item-img > a')
									.nth(1)
							).toBeFocused();
						}
					}
				}
				if (vendor === 'reuse') {
					await page.route(LIGHTBOX_SCRIPT, (route) => route.abort());
					await page.goto(classicUrl);
					const link = page
						.locator(
							'.vp-portfolio__item a.vp-portfolio__item-meta'
						)
						.first();
					const href = await link.getAttribute('href');
					const opened = page.context().waitForEvent('page');
					await link.click({ modifiers: ['ControlOrMeta'] });
					const tab = await opened;
					await tab.waitForURL(href);
					await tab.close();
					await expect(page).toHaveURL(classicUrl);

					await link.click();
					await page.waitForURL(href);
				}
			} finally {
				runPHP(`if (is_file('${loader}')) unlink('${loader}');`);
				await setVendor(admin, page, 'fancybox');
			}
		});
	}

	test('Free opens a WordPress image with the configured vendor on the same page as Reuse', async ({
		admin,
		page,
		requestUtils,
	}) => {
		test.skip(!!process.env.CORE, 'Free uses the Reuse viewer.');
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - mixed galleries',
			blockId: 'e2e-popup-mixed',
			queryId: 1,
			images,
			clickAction: 'popup',
		});
		test.skip(await isPro(page), 'Free uses the Reuse viewer.');
		const loopUrl = page.url();

		const setWordPressImages = async (enabled) => {
			await admin.visitAdminPage(
				'edit.php',
				'post_type=portfolio&page=visual-portfolio-settings'
			);
			await page.locator('#vp_popup_gallery-tab').click();
			const form = page.locator('#vp_popup_gallery form');
			await form
				.locator('summary')
				.filter({ hasText: 'Advanced' })
				.click();
			const control = form.getByLabel('Lightbox for WordPress Images');
			if ((await control.isChecked()) !== enabled) {
				await control.click();
				await saveSettings(page, form);
			}
		};

		try {
			await setVendor(admin, page, 'fancybox');
			await setWordPressImages(true);
			await page.goto(loopUrl);
			await page.evaluate((url) => {
				const figure = document.createElement('figure');
				figure.className = 'wp-block-image';
				const link = document.createElement('a');
				link.href = url;
				const image = document.createElement('img');
				image.src = url;
				link.append(image);
				figure.append(link);
				document.querySelector('.vp-block-loop').after(figure);
			}, images[0].url);

			await page.locator(TRIGGER).first().click();
			await expect(page.locator(REUSE)).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(page.locator(REUSE)).toHaveCount(0);

			await page.locator('.wp-block-image > a').click();
			await expect(page.locator('.fancybox-container')).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(page.locator('.fancybox-container')).toBeHidden();

			await page.locator(TRIGGER).first().click();
			await expect(page.locator(REUSE)).toBeVisible();
		} finally {
			await setWordPressImages(false);
		}
	});

	for (const vendor of ['fancybox', 'photoswipe']) {
		test(`an image address stays an address in ${vendor}`, async ({
			admin,
			page,
			requestUtils,
		}) => {
			await setVendor(admin, page, vendor);

			const gallery = {
				block_id: `e2e-popup-address-${vendor}`,
				content_source: 'images',
				items_click_action: 'popup_gallery',
				images: images.map(({ id }) => ({ id })),
			};
			const created = await requestUtils.rest({
				path: '/wp/v2/pages',
				method: 'POST',
				data: {
					title: `Popup - image address in ${vendor}`,
					status: 'publish',
					content: `<!-- wp:visual-portfolio/block ${JSON.stringify(gallery)} /-->`,
				},
			});

			pageIds.push(created.id);
			await page.goto(created.link);

			// PhotoSwipe prints the address when the image is missing, Fancybox in a thumbnail.
			await page
				.locator('.vp-portfolio__item-popup')
				.evaluateAll((nodes) =>
					nodes.forEach(({ dataset }) => {
						const address = `/missing"><b class="e2e-mark"></b>.png`;

						dataset.vpPopupImg = address;
						dataset.vpPopupSmImg = address;
						dataset.vpPopupMdImg = address;
					})
				);
			await page.locator('.vp-portfolio__item').first().click();

			if (vendor === 'fancybox') {
				await page.locator('[data-fancybox-thumbs]').click();
				await expect(
					page.locator('.fancybox-thumbs__list a').first()
				).toBeVisible();
			} else {
				await expect(
					page.locator('.pswp__error-msg').first()
				).toBeVisible();
			}

			await expect(page.locator('.e2e-mark')).toHaveCount(0);

			if (vendor !== 'fancybox') {
				await setVendor(admin, page, 'fancybox');
			}
		});
	}

	test('Fancybox links keep the text formatting of their captions and a gallery keeps its markup', async ({
		admin,
		page,
		requestUtils,
	}) => {
		const caption = 'Tom & <b>Ann</b>';
		const escaped =
			'Tom &amp;amp; &lt;b onclick=alert()&gt;Ann&lt;/b&gt;&lt;script&gt;1&lt;/script&gt;';
		const gallery = {
			block_id: 'e2e-popup-fancybox-captions',
			content_source: 'images',
			items_click_action: 'popup_gallery',
			images: images.slice(0, 1).map(({ id }) => ({ id })),
		};
		const link = (attributes) =>
			`<a class="e2e-link" href="${images[0].url}" ${attributes}>Photo</a>`;

		await setVendor(admin, page, 'fancybox');

		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Popup - Fancybox captions',
				status: 'publish',
				content: [
					`<!-- wp:visual-portfolio/block ${JSON.stringify(gallery)} /-->`,
					'<!-- wp:html --><p>',
					link('data-fancybox="group" data-caption="First"'),
					link(`data-fancybox="group" data-caption="${escaped}"`),
					link(
						`data-fancybox data-options='{"caption":"${escaped}"}'`
					),
					link(`data-fancybox data-caption='{"Photo":"Ann"}'`),
					link('id="e2e-script" data-caption="<b>Ann</b>"'),
					'</p><!-- /wp:html -->',
				].join(''),
			},
		});

		pageIds.push(created.id);
		await page.goto(created.link);
		await page.waitForFunction(() => !!window.jQuery?.fancybox);

		const shown = page.locator('.fancybox-caption__body');
		const open = async (action) => {
			await action();
			await expect(page.locator('.fancybox-container')).toBeVisible();
			// Escape during the opening leaves the lightbox behind.
			await page.waitForFunction(
				() => window.jQuery.fancybox.getInstance()?.current.isComplete
			);
		};
		const close = async () => {
			await page.keyboard.press('Escape');
			await expect(page.locator('.fancybox-container')).toHaveCount(0);
		};
		const links = page.locator('.e2e-link');
		const isFormatted = async () => {
			await expect(shown).toHaveText('Tom & Ann');
			await expect(shown.locator('b')).toHaveText('Ann');
			await expect(shown.locator('[onclick], script')).toHaveCount(0);
		};

		await open(() => links.nth(0).click());
		await expect(shown).toHaveText('First');
		await page.keyboard.press('ArrowRight');
		await isFormatted();
		await close();

		// Opened again, a caption is still the same.
		await open(() => links.nth(1).click());
		await isFormatted();
		await close();
		await open(() => links.nth(1).click());
		await isFormatted();
		await close();

		await open(() => links.nth(2).click());
		await isFormatted();
		await close();

		await open(() => links.nth(3).click());
		await expect(shown).toHaveText('{"Photo":"Ann"}');
		await close();

		// A button that opens the group.
		await page.evaluate((src) => {
			document.body.insertAdjacentHTML(
				'afterbegin',
				`<p><button type="button" id="e2e-trigger" data-fancybox-trigger="group" data-fancybox-index="1"><img src="${src}" alt="" width="40"></button></p>`
			);
		}, images[0].url);
		await open(() => page.locator('#e2e-trigger').click());
		await isFormatted();
		await close();

		// A caption a script has changed, in a gallery a script starts.
		await page.evaluate(() => {
			window
				.jQuery('.e2e-link')
				.eq(0)
				.data('caption', 'Tom &amp; <b onclick="alert()">Ann</b>')
				.fancybox();
		});
		await open(() => links.nth(0).click());
		await isFormatted();
		await close();

		// A link a script opens keeps its markup.
		await open(() =>
			page.evaluate(() =>
				window.jQuery.fancybox.open(window.jQuery('#e2e-script'))
			)
		);
		await expect(shown.locator('b')).toHaveText('Ann');
		await close();

		// So does a caption a theme builds, around the caption of the link.
		await page.evaluate(() => {
			window.jQuery.fancybox.defaults.caption = function () {
				return `<em>Photo</em> ${window.jQuery(this).data('caption')}`;
			};
		});
		await open(() => links.nth(1).click());
		await expect(shown).toHaveText('Photo Tom & Ann');
		await expect(shown.locator('em')).toHaveText('Photo');
		await expect(shown.locator('[onclick], script')).toHaveCount(0);
		await close();
		await page.evaluate(() => {
			delete window.jQuery.fancybox.defaults.caption;
		});

		await open(() =>
			page.evaluate(
				([src, text]) => {
					window.VPPopupAPI.open(
						[{ type: 'image', src, caption: text }],
						0
					);
				},
				[images[0].url, caption]
			)
		);
		await expect(shown.locator('b')).toHaveText('Ann');

		// Optimizers load Fancybox later than the scripts after it.
		for (const [attribute, addScript] of [
			['defer', () => ''],
			['async', () => ''],
			// Before it, another script sets `$.fancybox` or loads its own jQuery.
			['defer', () => '<script>jQuery.fancybox = {};</script>'],
			[
				'defer',
				(body) =>
					body.match(
						/<script[^>]*id="jquery-core-js"[^>]*><\/script>/
					)[0],
			],
		]) {
			await page.unrouteAll();
			await page.route('**/*', async (route) => {
				const request = route.request();

				if (request.url().includes('/jquery.fancybox.')) {
					// Past the ready event of jQuery, for `async`.
					if ('async' === attribute) {
						await new Promise((resolve) =>
							setTimeout(resolve, 1000)
						);
					}

					return route.fallback();
				}

				if (!request.isNavigationRequest()) {
					return route.fallback();
				}

				const response = await route.fetch();
				const body = await response.text();

				expect(body).toContain('id="fancybox-js"');

				return route.fulfill({
					response,
					body: body
						.replace(
							'id="fancybox-js"',
							`${attribute} id="fancybox-js"`
						)
						.replace('</body>', () => `${addScript(body)}</body>`),
				});
			});
			await page.goto(created.link);
			await page.waitForFunction(() => !!window.jQuery?.fn.fancybox);
			await open(() => links.nth(1).click());
			await isFormatted();
			await close();
			await open(() => links.nth(0).click());
			await expect(shown).toHaveText('First');
			await page.keyboard.press('ArrowRight');
			await isFormatted();
			await close();
			await open(() => links.nth(3).click());
			await expect(shown).toHaveText('{"Photo":"Ann"}');
		}
	});

	test('Fancybox links open pictures, frames, blocks and pages, and HTML only from a script', async ({
		admin,
		page,
		requestUtils,
	}) => {
		const note = '&lt;p class=e2e-note&gt;Note&lt;/p&gt;';
		const link = (id, attributes) =>
			`<a id="e2e-${id}" href="#" ${attributes}>Open</a>`;

		await setVendor(admin, page, 'fancybox');

		const target = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Popup - page to load',
				status: 'publish',
				content:
					'<!-- wp:html --><p class="e2e-part">Part</p><!-- /wp:html -->',
			},
		});
		const created = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Popup - Fancybox links',
				status: 'publish',
				content: [
					`<!-- wp:visual-portfolio/block ${JSON.stringify({
						block_id: 'e2e-popup-fancybox-links',
						content_source: 'images',
						items_click_action: 'popup_gallery',
						images: images.slice(0, 1).map(({ id }) => ({ id })),
					})} /-->`,
					'<!-- wp:html --><div id="e2e-content" hidden>Block</div><p>',
					link(
						'image',
						`data-fancybox data-src="${images[0].url}" data-options='{"baseTpl":"${note}","btnTpl":{"close":"${note}"},"baseClass":"e2e-own"}'`
					),
					link(
						'frame',
						`data-fancybox data-type="iframe" data-src="${target.link}"`
					),
					link('block', 'data-fancybox data-src="#e2e-content"'),
					link(
						'page',
						`data-fancybox data-type="ajax" data-src="${target.link} .e2e-part"`
					),
					link(
						'html',
						`data-fancybox data-type="html" data-src="${note}"`
					),
					link(
						'inline',
						`data-fancybox data-type="inline" data-src="${note}"`
					),
					link(
						'script',
						'data-fancybox data-type="iframe" data-src="javascript:void 0"'
					),
					link(
						'file',
						`data-fancybox data-type="ajax" data-src="${images[0].url}"`
					),
					link('theme', `data-src="${note}"`),
					link(
						'group',
						`data-fancybox="a&quot;],#e2e-plain,[b=&quot;" data-src="${images[0].url}"`
					),
					link(
						'plain',
						`data-src="${images[0].url}" data-caption="&lt;b onclick=alert()&gt;Ann&lt;/b&gt;"`
					),
					'</p><!-- /wp:html -->',
				].join(''),
			},
		});

		pageIds.push(target.id, created.id);
		await page.goto(created.link);
		await page.waitForFunction(() => !!window.jQuery?.fancybox);

		const popup = page.locator('.fancybox-container');
		const open = async (id) => {
			await page.evaluate(() => window.jQuery.fancybox.close(true));
			await expect(popup).toHaveCount(0);
			await page.locator(`#e2e-${id}`).click();
			await expect(popup).toBeVisible();
		};

		await open('image');
		await expect(popup).toHaveClass(/e2e-own/);
		await expect(popup.locator('.fancybox-image')).toBeVisible();
		await expect(popup.locator('[data-fancybox-close]')).toBeVisible();
		await expect(page.locator('.e2e-note')).toHaveCount(0);

		await open('frame');
		await expect(
			popup.frameLocator('iframe').locator('.e2e-part')
		).toBeVisible();

		await open('block');
		await expect(popup.locator('#e2e-content')).toBeVisible();

		await open('page');
		await expect(popup.locator('.e2e-part')).toBeVisible();

		for (const id of ['html', 'inline', 'script', 'file']) {
			await open(id);
			await expect(popup.locator('.fancybox-error')).toBeVisible();
			await expect(page.locator('.e2e-note')).toHaveCount(0);
		}

		// A group name with a quote, which Fancybox reads as a selector.
		await open('group');
		await expect(popup.locator('.fancybox-caption b')).toHaveText('Ann');
		await expect(popup.locator('.fancybox-caption [onclick]')).toHaveCount(
			0
		);

		// The code of a theme shows its HTML.
		await page.evaluate(() =>
			window.jQuery('#e2e-theme').fancybox({ type: 'html' })
		);
		await open('theme');
		await expect(popup.locator('.e2e-note')).toHaveText('Note');
	});

	test('dragging a carousel slide leaves the lightbox closed', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - carousel drag',
			blockId: 'e2e-popup-carousel-drag',
			queryId: 1,
			images,
			clickAction: 'popup',
			layout: {
				layoutType: 'carousel',
				layoutColumnsMode: 'manual',
				layoutColumnCount: 2,
			},
		});

		await expect(page.locator(LIST)).toHaveClass(/\bre-carousel\b/);
		const trigger = page.locator(TRIGGER).first();
		await trigger.scrollIntoViewIfNeeded();
		const { x, y, width, height } = await trigger.boundingBox();

		await page.mouse.move(x + width * 0.75, y + height / 2);
		await page.mouse.down();
		await page.mouse.move(x + width * 0.25, y + height / 2, { steps: 12 });
		await page.mouse.up();

		await expect(page.locator(POPUP)).toHaveCount(0);
		// A click within 100 ms of the last movement only stops the carousel.
		await page.locator(LIST).evaluate(
			(list) =>
				new Promise((resolve) => {
					let timer = setTimeout(resolve, 200);
					list.addEventListener('scroll', () => {
						clearTimeout(timer);
						timer = setTimeout(resolve, 200);
					});
				})
		);
		await page.locator(TRIGGER).nth(1).click();
		await expect(page.locator(POPUP)).toBeVisible();
	});

	test('a video item is played in a frame', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - video',
			blockId: 'e2e-popup-video',
			queryId: 1,
			images: [
				images[0],
				{ ...images[1], videoUrl: VIDEO_URL },
				images[2],
			],
			clickAction: 'popup',
		});

		const popups = await getItemPopups(page);

		expect(popups[1].video).toBe(VIDEO_URL);

		// The video URL is also where a click goes without the script: a video
		// has no full size image to fall back to.
		await expect(page.locator(TRIGGER).nth(1)).toHaveAttribute(
			'href',
			VIDEO_URL
		);

		await page.locator(TRIGGER).nth(1).click();

		await expect(
			page.locator(`${REUSE} iframe, .fancybox-slide--current iframe`)
		).toHaveAttribute(
			'src',
			/youtube(?:-nocookie)?\.com\/embed\/aBcDeFgHiJk/
		);
	});

	test('each video plays with the settings of its own link', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - video settings',
			blockId: 'e2e-popup-video-settings',
			queryId: 1,
			images: [
				{ ...images[0], videoUrl: `${VIDEO_URL}&start=30` },
				{ ...images[1], videoUrl: VIDEO_URL },
				{
					...images[2],
					videoUrl: 'https://vimeo.com/76979871/8272103f6e',
				},
			],
			clickAction: 'popup',
		});

		// The players themselves are not loaded: the test reads where they point.
		await page.route(
			/^https:\/\/(www\.youtube|player\.vimeo)\.com\//,
			(route) => route.abort()
		);

		const frame = page.locator(
			`${REUSE} .re-lightbox-slide[aria-hidden="false"] iframe, .fancybox-slide--current iframe`
		);

		await page.locator(TRIGGER).nth(1).click();
		await expect(frame).toHaveAttribute('src', /\/embed\/aBcDeFgHiJk\?/);
		expect(await frame.getAttribute('src')).not.toContain('start=');

		await page.keyboard.press('Escape');
		await expect(page.locator(POPUP)).toHaveCount(0);

		// An unlisted Vimeo video is played by the hash in its address.
		await page.locator(TRIGGER).nth(2).click();
		await expect(frame).toHaveAttribute(
			'src',
			/^https:\/\/player\.vimeo\.com\/video\/76979871\?(.+&)?h=8272103f6e(&|$)/
		);
		// The poster under a transparent player shows around a wide video.
		expect(await frame.getAttribute('src')).toContain('transparent=0');
	});

	test('the lightbox holds the items a load more appended', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - load more',
			blockId: 'e2e-popup-load-more',
			queryId: 1,
			images,
			clickAction: 'popup',
			perPage: 2,
			controls: ['loop-pagination-trigger'],
		});

		await expect(page.locator(TRIGGER)).toHaveCount(2);

		await page.locator(LOAD_MORE).click();
		await expect(page.locator(TRIGGER)).toHaveCount(IMAGES_COUNT);

		// The appended trigger opens the lightbox as well: the gallery is read
		// off the page at the click.
		await page.locator(TRIGGER).last().click();

		await expect(page.locator(POPUP)).toBeVisible();
		await expectPosition(page, IMAGES_COUNT, IMAGES_COUNT);

		// A step back through a history of the hash alone - what a deep link
		// to each slide writes - leaves the page, appended items and all.
		await page.keyboard.press('Escape');
		await page.evaluate(() => {
			window.history.pushState(null, '', '#&gid=a&pid=1');
			window.history.back();
		});
		await expect.poll(() => new URL(page.url()).hash).toBe('');

		await expect(page.locator(TRIGGER)).toHaveCount(IMAGES_COUNT);
	});

	test('the lightbox holds the items a region swap brought', async ({
		page,
		requestUtils,
	}) => {
		const requests = [];
		await page.route('**/popup-credit-*.png', (route) => {
			requests.push(new URL(route.request().url()).pathname);
			return route.fulfill({ path: getFixturePath('image-800x600.png') });
		});
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - region swap',
			blockId: 'e2e-popup-swap',
			queryId: 1,
			images: images.map((image, i) => ({
				...image,
				description: `Credit ${i + 1}<img src='/popup-credit-${i + 1}.png' alt='Author' width='1' height='1'>`,
			})),
			lightbox: {
				titleSource: 'item_title',
				descriptionSource: 'item_description',
			},
			clickAction: 'popup',
			perPage: 2,
			controls: ['loop-pagination-numbers'],
		});

		const firstPage = await getItemPopups(page);

		await page.locator(PAGE_NUMBER).getByText('2').click();

		// The swap replaced the items rather than adding to them, so the
		// gallery is the second page and nothing else.
		await expect
			.poll(async () => (await getItemPopups(page))[0].img)
			.not.toBe(firstPage[0].img);

		const swapped = await getItemPopups(page);
		expect(requests).toEqual([]);

		await page.locator(TRIGGER).nth(1).click();

		await expect(page.locator(POPUP)).toBeVisible();
		if (await usesReuse(page)) {
			await expect(page.locator(REUSE)).toHaveAttribute(
				'data-phase',
				'open'
			);
			expect(
				await page
					.locator(REUSE)
					.evaluate((dialog) => dialog.getBoundingClientRect().width)
			).toBe(page.viewportSize().width);
		}
		await expectPosition(page, 2, 2);
		await expect(page.locator(POPUP_CAPTION)).toContainText('Image 4');
		await expect(page.locator(POPUP_CAPTION)).toContainText('Credit 4');
		await expect(
			page.locator(POPUP_CAPTION).locator('img')
		).toHaveAttribute('src', '/popup-credit-4.png');
		await expect.poll(() => requests).toContain('/popup-credit-4.png');
		// The picture on screen is the one of the page that was swapped in, in
		// whichever of its sizes the vendor picked.
		const file = swapped[1].img
			.split('/')
			.pop()
			.replace(/\.\w+$/, '');

		await expect(page.locator(POPUP_IMAGE).last()).toHaveAttribute(
			'src',
			new RegExp(file)
		);
	});

	test('a video address stays one attribute of its player', async ({
		page,
		requestUtils,
	}) => {
		await publishLoop(requestUtils, page, {
			pageTitle: 'Popup - video address',
			blockId: 'e2e-popup-video-address',
			queryId: 1,
			images,
			clickAction: 'popup',
		});

		const parse = (url) =>
			page.evaluate((address) => {
				const video = window.VPPopupAPI.parseVideo(address);

				if (!video) {
					return video;
				}

				const template = document.createElement('template');

				template.innerHTML = video.embed;

				const player = template.content.firstElementChild;

				return {
					matches: player.getAttribute('src') === video.embedUrl,
					names: player.getAttributeNames().join(' '),
					title: new URL(video.embedUrl).searchParams.get('title'),
				};
			}, url);
		const plain = await parse('https://youtu.be/aaaaaaaaaaa?title=A');

		expect(plain).toMatchObject({ matches: true, title: 'A' });
		expect(
			await parse('https://youtu.be/aaaaaaaaaaa?title=%22A%22%20b')
		).toEqual({ ...plain, title: '"A" b' });
		expect(await parse('https://example.com/video?a=1&b=2')).toMatchObject({
			matches: true,
			names: plain.names,
		});
		expect(await parse('about:blank')).toBe(false);
	});

	test.describe('with PhotoSwipe chosen in Settings', () => {
		test.beforeEach(async ({ admin, page }) => {
			await setVendor(admin, page, 'photoswipe');
		});

		test.afterEach(async ({ admin, page }) => {
			await setVendor(admin, page, 'fancybox');
		});

		test('one slide per item with PhotoSwipe chosen for legacy galleries', async ({
			page,
			requestUtils,
		}) => {
			await publishLoop(requestUtils, page, {
				pageTitle: 'Popup - photoswipe',
				blockId: 'e2e-popup-photoswipe',
				queryId: 1,
				images,
				clickAction: 'popup',
				title: true,
			});

			await page.locator(TRIGGER).first().click();

			if (await usesReuse(page)) {
				await expect(page.locator(REUSE)).toBeVisible();
				await expectPosition(page, 1, IMAGES_COUNT);
				await page.keyboard.press('ArrowRight');
				await expectPosition(page, 2, IMAGES_COUNT);
				await page.keyboard.press('Escape');
				await expect(page.locator(REUSE)).toBeHidden();
				return;
			}

			await expect(page.locator(PHOTOSWIPE)).toBeVisible();
			await expect(page.locator(PHOTOSWIPE_COUNTER)).toHaveText(
				`1 / ${IMAGES_COUNT}`
			);

			await page.keyboard.press('ArrowRight');
			await expect(page.locator(PHOTOSWIPE_COUNTER)).toHaveText(
				`2 / ${IMAGES_COUNT}`
			);

			await page.keyboard.press('Escape');
			await expect(page.locator(PHOTOSWIPE)).toBeHidden();

			await expect
				.poll(() =>
					page.evaluate(
						(selector) =>
							document.activeElement?.closest(selector) ===
							document.querySelectorAll(selector)[1],
						ITEM
					)
				)
				.toBe(true);
		});
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('a trigger is a link to the full size image', async ({
			page,
			requestUtils,
		}) => {
			await publishLoop(requestUtils, page, {
				pageTitle: 'Popup - no js',
				blockId: 'e2e-popup-nojs',
				queryId: 1,
				images,
				clickAction: 'popup',
			});

			const trigger = page.locator(TRIGGER).first();

			await expect(trigger).toHaveAttribute('href', images[0].url);

			await trigger.click();
			await page.waitForURL(images[0].url);

			// Nothing was lost by the script not being there: the page the
			// click led to is the picture the lightbox would have shown.
			expect(page.url()).toBe(images[0].url);
		});
	});
});
