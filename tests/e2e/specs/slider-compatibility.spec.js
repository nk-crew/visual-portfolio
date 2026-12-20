import { execFileSync } from 'node:child_process';
import { createRegularPosts } from '../utils/create-posts';
import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const withReuse = test.extend({
	reusePopup: [
		async ({ page }, use) => {
			await page.emulateMedia({ reducedMotion: 'no-preference' });
			const wpEval = (code) =>
				execFileSync(
					'npm',
					[
						'run',
						'--silent',
						'wp-env',
						'--',
						'run',
						'tests-cli',
						'wp',
						'eval',
						code,
					],
					{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
				);
			const settings = wpEval(
				"printf( 'VP_POPUP_SETTINGS=%s', base64_encode( wp_json_encode( get_option( 'vp_popup_gallery' ) ) ) );"
			).match(/^VP_POPUP_SETTINGS=([A-Za-z0-9+/=]+)$/m)?.[1];
			expect(settings).toBeTruthy();

			try {
				wpEval(`
					$options = (array) get_option( 'vp_popup_gallery', array() );
					$options['vendor'] = 'reuse';
					$options['restore_focus'] = 'on';
					$options['show_close_button'] = 'on';
					$options['show_counter'] = 'on';
					update_option( 'vp_popup_gallery', $options );
				`);
				await use();
			} finally {
				wpEval(`
					$settings = json_decode( base64_decode( '${settings}' ), true );
					false === $settings ? delete_option( 'vp_popup_gallery' ) : update_option( 'vp_popup_gallery', $settings );
				`);
			}
		},
		{ auto: true },
	],
});

const checkLightboxFocus =
	(media) =>
	async ({ page, requestUtils }) => {
		const images = [];
		let created;
		try {
			for (let index = 0; index < 5; index += 1) {
				const { id } = await requestUtils.uploadMedia(
					getFixturePath('image-300x200.jpeg')
				);
				images.push({ id });
			}
			if (media === 'video') {
				Object.assign(images[2], {
					format: 'video',
					video_url: 'https://example.com/fixture.mp4',
				});
			}
			const attributes = {
				block_id: 'sliderLightboxFocus',
				content_source: 'images',
				images,
				layout: 'slider',
				items_style: 'default',
				slider_slides_per_view_type: 'custom',
				slider_slides_per_view_custom: 1,
				slider_items_height_type: 'auto',
				slider_autoplay: 0,
				slider_loop: true,
				items_click_action: 'popup_gallery',
			};
			created = await requestUtils.createPage({
				title: 'Classic slider lightbox focus',
				status: 'publish',
				content: `<!-- wp:visual-portfolio/block ${JSON.stringify(attributes)} /-->`,
			});
			await page.goto(created.link);
			if (media === 'video') {
				await page.setViewportSize({ width: 1100, height: 800 });
				await page.addStyleTag({
					content: '.vp-portfolio { max-width: 580px; }',
				});
				await page.evaluate(() => {
					window.VPPopupAPI.vendors.unshift({
						pattern: /(https:\/\/example\.com\/fixture\.mp4)/,
						patternIndex: 1,
						embedCallback: () => ({
							embed: '<video controls style="width: 660px; height: 460px"></video>',
							width: 660,
							height: 460,
						}),
					});
				});
			}
			const root = page.locator('.vp-portfolio__items-wrap.swiper');
			const activeLink = root.locator(
				'.swiper-slide-active .vp-portfolio__item-img > a'
			);
			const lightbox = page.locator('.vp-loop-lightbox');
			const expectActiveSlide = async (index) => {
				await expect(
					root.locator('.swiper-slide-active')
				).toHaveAttribute('data-swiper-slide-index', String(index));
			};
			const moveClassicSlider = async (index) => {
				await root.evaluate((el, slide) => {
					el.swiper.slideToLoop(slide, 0);
					return new Promise((resolve) =>
						requestAnimationFrame(resolve)
					);
				}, index);
				await expectActiveSlide(index);
			};

			await expectActiveSlide(0);
			if (media === 'video') {
				// Give the native dialog an opener to restore during dismissal.
				await activeLink.evaluate((link) => {
					const gallery = link.closest('.vp-portfolio');
					const api = window.VPPopupAPI;
					const items = api.parseGallery(gallery);
					items[0].linkEl = link;
					link.focus();
					return api.open(items, 0, gallery.vpf);
				});
			} else {
				await activeLink.click();
			}
			for (const [index, closeWithKeyboard] of [
				[2, false],
				[4, true],
			]) {
				await expect(lightbox).toHaveAttribute('data-phase', 'open');
				for (const position of [index, index + 1]) {
					await page.keyboard.press('ArrowRight');
					await expect(
						lightbox.locator('.re-lightbox-counter')
					).toHaveText(`${position} / 5`);
				}

				if (media === 'video' && index === 2) {
					await expect(
						lightbox.locator(
							'.re-lightbox-slide[aria-hidden="false"] video'
						)
					).toBeVisible();
				}
				// The Pro sync option moves the Classic slider behind the viewer.
				await moveClassicSlider(index);
				const lastLink = root.locator(
					`[data-swiper-slide-index="${index}"] .vp-portfolio__item-img > a`
				);
				if (closeWithKeyboard) {
					await page.keyboard.press('Escape');
				} else {
					await lightbox
						.getByRole('button', { name: 'Close' })
						.click();
				}
				await expect(lightbox).toHaveCount(0);
				await expect(lastLink).toBeFocused();
				// Swiper schedules focus scrolling across two animation frames.
				await page.evaluate(
					() =>
						new Promise((resolve) =>
							requestAnimationFrame(() =>
								requestAnimationFrame(resolve)
							)
						)
				);
				await expectActiveSlide(index);
				await expect(lastLink).toBeInViewport();

				if (!closeWithKeyboard) {
					await page.keyboard.press('Enter');
				}
			}

			const firstLink = root.locator(
				'[data-swiper-slide-index="0"] .vp-portfolio__item-img > a'
			);
			await firstLink.focus();
			await expectActiveSlide(0);
			await expect(firstLink).toBeInViewport();

			const fallbackCases =
				media === 'photo' ? ['hidden'] : ['unsynced', 'inert'];
			const finalIndex = media === 'photo' ? 1 : 2;
			for (const fallback of fallbackCases) {
				await page.keyboard.press('Enter');
				await expect(lightbox).toHaveAttribute('data-phase', 'open');
				for (let index = 1; index <= finalIndex; index += 1) {
					await page.keyboard.press('ArrowRight');
					await expect(
						lightbox.locator('.re-lightbox-counter')
					).toHaveText(`${index + 1} / 5`);
				}

				if (fallback === 'unsynced') {
					await moveClassicSlider(0);
				} else {
					await moveClassicSlider(finalIndex);
					await activeLink.evaluate((link, reason) => {
						if (reason === 'inert') {
							link.inert = true;
						} else {
							link.style.visibility = 'hidden';
						}
					}, fallback);
				}
				if (fallback === 'inert') {
					await lightbox
						.getByRole('button', { name: 'Close' })
						.click();
				} else {
					await page.keyboard.press('Escape');
				}
				await expect(lightbox).toHaveCount(0);
				if (fallback !== 'inert') {
					await expect(firstLink).toBeFocused();
				}
				await expectActiveSlide(0);
			}
		} finally {
			if (created) {
				await requestUtils.rest({
					path: `/wp/v2/pages/${created.id}`,
					method: 'DELETE',
					params: { force: true },
				});
			}
			for (const { id } of images) {
				await requestUtils.deleteMedia(id);
			}
		}
	};

withReuse(
	'legacy slider stays on the last lightbox photo after repeated closes',
	checkLightboxFocus('photo')
);

withReuse(
	'legacy slider stays on the last lightbox video after mixed navigation',
	checkLightboxFocus('video')
);

test('short legacy slider keeps logical thumbnails and popup order', async ({
	page,
	requestUtils,
}) => {
	await requestUtils.activatePlugin(getPluginSlug());
	await createRegularPosts({ requestUtils, count: 3 });
	const attributes = {
		block_id: 'swiperCompatibility',
		content_source: 'post-based',
		posts_source: 'post',
		layout: 'slider',
		items_count: 3,
		items_gap: 20,
		slider_slides_per_view_type: 'custom',
		slider_slides_per_view_custom: 3,
		slider_effect: 'slide',
		slider_loop: true,
		slider_centered_slides: true,
		slider_arrows: true,
		slider_bullets: true,
		slider_autoplay: 0,
		slider_speed: 0.2,
		slider_thumbnails: true,
		slider_thumbnails_per_view_type: 'custom',
		slider_thumbnails_per_view_custom: 3,
		items_click_action: 'popup_gallery',
	};
	const created = await requestUtils.rest({
		path: '/wp/v2/pages',
		method: 'POST',
		data: {
			title: 'Slider compatibility',
			status: 'publish',
			content: `<!-- wp:visual-portfolio/block ${JSON.stringify(attributes)} /-->`,
		},
	});
	const pages = [created.id];
	try {
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await page.goto(created.link);
		const root = page.locator('.vp-portfolio__items-wrap.swiper');
		await expect
			.poll(() => root.evaluate((el) => Boolean(el.swiper?.initialized)))
			.toBe(true);
		expect(
			await root.evaluate(
				(el) => el.swiper.constructor === window.VisualPortfolioSwiper
			)
		).toBe(true);
		await expect
			.poll(() =>
				root.evaluate((el) => Number(el.swiper.params.slidesPerView))
			)
			.toBe(3);
		expect(
			await root.evaluate((el) => {
				const swiper = el.swiper;
				const active = swiper.slides[swiper.activeIndex];
				return Math.abs(
					active.getBoundingClientRect().width -
						(swiper.width - 2 * swiper.params.spaceBetween) / 3
				);
			})
		).toBeLessThan(1);
		const sources = await page.evaluate(() =>
			window.VPPopupAPI.parseGallery(window.jQuery('.vp-portfolio')).map(
				(item) => item.src
			)
		);
		expect(sources).toHaveLength(3);
		await expect(
			page.locator(
				'.vp-portfolio__items-bullets > .swiper-pagination-bullet'
			)
		).toHaveCount(3);
		for (let index = 1; index <= 7; index += 1) {
			await expect
				.poll(() => root.evaluate((el) => el.swiper.animating))
				.toBe(false);
			await page.locator('.vp-portfolio__items-arrow-next').click();
			await expect
				.poll(() => root.evaluate((el) => el.swiper.realIndex))
				.toBe(index % 3);
		}
		expect(
			await page.evaluate(() =>
				window.VPPopupAPI.parseGallery(
					window.jQuery('.vp-portfolio')
				).map((item) => item.src)
			)
		).toEqual(sources);
		await expect
			.poll(() => root.evaluate((el) => el.swiper.animating))
			.toBe(false);
		const thumbPage = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Thumbnail compatibility',
				status: 'publish',
				content: `<!-- wp:visual-portfolio/block ${JSON.stringify({ ...attributes, block_id: 'thumbCompatibility', slider_slides_per_view_custom: 1 })} /-->`,
			},
		});
		pages.push(thumbPage.id);
		await page.goto(thumbPage.link);
		await expect
			.poll(() =>
				root.evaluate((el) => Number(el.swiper?.params.slidesPerView))
			)
			.toBe(1);
		await page
			.locator('.vp-portfolio__thumbnails > .swiper-slide')
			.nth(2)
			.click();
		await expect
			.poll(() => root.evaluate((el) => el.swiper.realIndex))
			.toBe(2);
	} finally {
		for (const id of pages)
			await requestUtils.rest({
				path: `/wp/v2/pages/${id}`,
				method: 'DELETE',
				params: { force: true },
			});
		await requestUtils.deleteAllPosts();
	}
});

for (const count of [2, 3]) {
	test.describe(() => {
		test.beforeAll(async ({ requestUtils }) => {
			await createRegularPosts({ requestUtils, count });
		});
		test.afterAll(async ({ requestUtils }) => {
			await requestUtils.deleteAllPosts();
		});

		for (const autoplay of [false, true]) {
			test(`legacy fade with ${count} slides wraps and keeps ${autoplay ? 'autoplaying' : 'responding to arrows'}`, async ({
				page,
				requestUtils,
			}) => {
				const attributes = {
					block_id: 'fadeCompatibility',
					content_source: 'post-based',
					posts_source: 'post',
					layout: 'slider',
					items_count: count,
					slider_effect: 'fade',
					slider_loop: true,
					slider_centered_slides: true,
					slider_arrows: true,
					slider_bullets: true,
					slider_autoplay: autoplay ? 1 : 0,
					slider_speed: 0.3,
				};
				const created = await requestUtils.rest({
					path: '/wp/v2/pages',
					method: 'POST',
					data: {
						title: 'Fade slider compatibility',
						status: 'publish',
						content: `<!-- wp:visual-portfolio/block ${JSON.stringify(attributes)} /-->`,
					},
				});
				try {
					await page.emulateMedia({ reducedMotion: 'no-preference' });
					await page.goto(created.link, {
						waitUntil: 'domcontentloaded',
					});
					const root = page.locator(
						'.vp-portfolio__items-wrap.swiper-fade'
					);
					const bullets = page.locator(
						'.vp-portfolio__items-bullets > .swiper-pagination-bullet'
					);
					const activeBullet = bullets.and(
						page.locator('.swiper-pagination-bullet-active')
					);
					const next = page.locator(
						'.vp-portfolio__items-arrow-next'
					);

					await expect(bullets).toHaveCount(count);
					await expect(activeBullet).toHaveAttribute(
						'data-bullet-index',
						'0'
					);
					for (let step = 1; step <= count + 1; step += 1) {
						if (!autoplay) {
							await next.click();
						}
						await expect(activeBullet).toHaveAttribute(
							'data-bullet-index',
							String(step % count)
						);
						await expect
							.poll(() =>
								root.evaluate((el) => el.swiper.animating)
							)
							.toBe(false);
					}
				} finally {
					await requestUtils.rest({
						path: `/wp/v2/pages/${created.id}`,
						method: 'DELETE',
						params: { force: true },
					});
				}
			});
		}
	});
}
