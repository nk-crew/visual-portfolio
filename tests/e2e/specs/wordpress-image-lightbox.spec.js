import { execFileSync } from 'node:child_process';
import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';

const VIEWER = '.vp-loop-lightbox[data-phase="open"]';

function wpEval(code) {
	return execFileSync(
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
	).trim();
}

function imageBlock({ id, source_url: url }, caption) {
	return `<!-- wp:image {"id":${id},"linkDestination":"media"} -->
		<figure class="wp-block-image"><a href="${url}"><img src="${url}" alt="" class="wp-image-${id}"/></a>
		<figcaption class="wp-element-caption">${caption}</figcaption></figure><!-- /wp:image -->`;
}

test.describe('Lightbox for WordPress images', () => {
	test.use({ hasTouch: true });

	let pageId;
	let pageUrl;
	let images;
	let settings;

	test.beforeAll(async ({ requestUtils }) => {
		images = [];
		for (let index = 0; index < 3; index++) {
			images.push(
				await requestUtils.uploadMedia(
					getFixturePath('image-800x600.png')
				)
			);
		}
		const { id, link } = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'WordPress image lightbox',
				status: 'publish',
				content: [
					'<!-- wp:gallery {"linkTo":"media"} --><figure class="wp-block-gallery has-nested-images">',
					imageBlock(images[0], 'First gallery caption'),
					imageBlock(images[1], 'Second gallery caption'),
					'</figure><!-- /wp:gallery -->',
					imageBlock(images[2], 'Standalone caption'),
				].join('\n'),
			},
		});
		pageId = id;
		pageUrl = link;
		settings = wpEval(
			"printf( 'VP_POPUP_SETTINGS=%s', base64_encode( wp_json_encode( get_option( 'vp_popup_gallery' ) ) ) );"
		).match(/^VP_POPUP_SETTINGS=([A-Za-z0-9+/=]+)$/m)?.[1];
		expect(settings).toBeTruthy();
	});

	test.afterAll(async ({ requestUtils }) => {
		if (settings) {
			wpEval(`
				$settings = json_decode( base64_decode( '${settings}' ), true );
				false === $settings ? delete_option( 'vp_popup_gallery' ) : update_option( 'vp_popup_gallery', $settings );
			`);
		}
		await Promise.all(
			[
				...(pageId ? [`/wp/v2/pages/${pageId}`] : []),
				...images.map(({ id }) => `/wp/v2/media/${id}`),
			].map((path) =>
				requestUtils.rest({
					path,
					method: 'DELETE',
					params: { force: true },
				})
			)
		);
	});

	for (const [vendor, selector] of [
		['', VIEWER],
		['fancybox', '.fancybox-container.fancybox-is-open'],
		['photoswipe', '.pswp.pswp--open.pswp--animated-in'],
	]) {
		test(`opens a Gallery block and a standalone Image with ${vendor || 'Reuse even with Restore Focus off'}`, async ({
			page,
		}) => {
			wpEval(`
				$options = (array) get_option( 'vp_popup_gallery', array() );
				unset( $options['vendor'] );
				if ( '${vendor}' !== '' ) {
					$options['vendor'] = '${vendor}';
				}
				$options['enable_on_wordpress_images'] = 'on';
				$options['loop'] = 'off';
				$options['restore_focus'] = '${vendor ? 'on' : 'off'}';
				update_option( 'vp_popup_gallery', $options );
			`);
			await page.goto(pageUrl);
			const gallery = page.locator(
				'.wp-block-gallery .wp-block-image > a'
			);
			if (vendor) {
				await gallery.first().click();
			} else {
				await gallery.first().press('Enter');
			}
			const lightbox = page.locator(selector);
			await expect(lightbox).toBeVisible();

			if (!vendor) {
				await expect(
					page.locator(
						'script[id="visual-portfolio-plugin-fancybox-js"], script[id="visual-portfolio-plugin-photoswipe-js"]'
					)
				).toHaveCount(0);
				const counter = lightbox.locator('.re-lightbox-counter');
				await expect(counter).toHaveText('1 / 2');
				await expect(
					lightbox.locator('.vp-loop-lightbox-caption')
				).toHaveText('First gallery caption');
				await page.keyboard.press('ArrowRight');
				await expect(counter).toHaveText('2 / 2');
				await expect(
					lightbox.locator('.vp-loop-lightbox-caption')
				).toHaveText('Second gallery caption');
				await expect(
					lightbox.locator('.re-lightbox-next')
				).toBeDisabled();
				expect(await page.evaluate(() => typeof window.jQuery)).toBe(
					'undefined'
				);
			}

			await page.keyboard.press('Escape');
			await expect(lightbox).toBeHidden();
			if (!vendor) {
				await expect(gallery.nth(1)).toBeFocused();
			}

			const standalone = page.locator(
				'.wp-block-image > a:not(.wp-block-gallery a)'
			);
			if (vendor === 'fancybox') {
				// The thumbnails hold the address in CSS, where a bracket ends it.
				await standalone.evaluate((link) => {
					link.href = '/photo%20(1).jpg';
				});
			}
			await standalone.click();
			await expect(lightbox).toBeVisible();
			if (vendor === 'fancybox') {
				expect(
					await page.evaluate(
						() => window.jQuery.fancybox.getInstance().current.src
					)
				).toMatch(/\/photo%20%281%29\.jpg$/);
			}
			if (!vendor) {
				await expect(
					lightbox.locator('.re-lightbox-slide')
				).toHaveCount(1);
				await expect(
					lightbox.locator('.vp-loop-lightbox-caption')
				).toHaveText('Standalone caption');
			}
			if (vendor) {
				await page.keyboard.press('Escape');
			} else {
				await lightbox
					.getByRole('button', { name: 'Close (Esc)' })
					.tap();
			}
			await expect(lightbox).toBeHidden();
		});
	}

	test('opens a file smaller than the screen at its own size', async ({
		page,
		requestUtils,
	}) => {
		wpEval(`
			$options = (array) get_option( 'vp_popup_gallery', array() );
			unset( $options['vendor'] );
			$options['enable_on_wordpress_images'] = 'on';
			update_option( 'vp_popup_gallery', $options );
		`);
		const image = await requestUtils.uploadMedia(
			getFixturePath('image-600x600.png')
		);
		images.push(image);
		const { id, link } = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Small linked image',
				status: 'publish',
				content: imageBlock(image, '').replace(
					/src="[^"]+"/,
					`src="${image.media_details.sizes.medium.source_url}"`
				),
			},
		});

		// The file arrives once the photo has landed.
		await page.route(image.source_url, async (route) => {
			await new Promise((resolve) => setTimeout(resolve, 1000));
			await route.continue();
		});
		await page.setViewportSize({ width: 1600, height: 1000 });
		await page.goto(link);
		await page.evaluate(() => {
			window.widest = 0;
			const measure = () => {
				const photo = document.querySelector(
					'.vp-loop-lightbox .re-lightbox-image'
				);
				window.widest = Math.max(
					window.widest,
					photo?.getBoundingClientRect().width ?? 0
				);
				window.requestAnimationFrame(measure);
			};
			measure();
		});
		await page.locator('.wp-block-image > a').click();
		await expect(
			page.locator(`${VIEWER} .re-lightbox-image`)
		).toHaveAttribute('src', image.source_url);

		expect(Math.round(await page.evaluate(() => window.widest))).toBe(600);

		await requestUtils.rest({
			path: `/wp/v2/pages/${id}`,
			method: 'DELETE',
			params: { force: true },
		});
	});

	test('opens a file at its own proportions when the page shows others', async ({
		page,
		requestUtils,
	}) => {
		wpEval(`
			$options = (array) get_option( 'vp_popup_gallery', array() );
			unset( $options['vendor'] );
			$options['enable_on_wordpress_images'] = 'on';
			update_option( 'vp_popup_gallery', $options );
		`);
		const { id, link } = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title: 'Other proportions',
				status: 'publish',
				content: imageBlock(images[0], ''),
			},
		});
		const files = {
			'full.jpg': 'width="1200" height="800"',
			'thumb.jpg': 'width="300" height="200"',
			'crop.jpg': 'width="300" height="300"',
			'graphic.svg': 'viewBox="0 0 1200 800"',
		};

		await page.route(/\/vpf-sizes\//, (route) =>
			route.fulfill({
				contentType: 'image/svg+xml',
				body: `<svg xmlns="http://www.w3.org/2000/svg" ${files[route.request().url().split('/').pop()]}><rect width="100%" height="100%"/></svg>`,
			})
		);
		await page.setViewportSize({ width: 1600, height: 1000 });

		const placeholder =
			'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

		for (const [file, markup] of [
			[
				'full.jpg',
				'<picture><source srcset="/vpf-sizes/thumb.jpg 200w, /vpf-sizes/full.jpg 1200w" sizes="300px"><img src="/vpf-sizes/thumb.jpg"></picture>',
			],
			[
				'full.jpg',
				'<picture><source srcset="/vpf-sizes/crop.jpg"><img src="/vpf-sizes/thumb.jpg" srcset="/vpf-sizes/thumb.jpg 300w, /vpf-sizes/full.jpg 1200w"></picture>',
			],
			[
				'full.jpg',
				`<img src="${placeholder}" data-srcset="/vpf-sizes/thumb.jpg 300w, /vpf-sizes/full.jpg 1200w" width="300" height="200">`,
			],
			[
				'graphic.svg',
				'<img src="/vpf-sizes/graphic.svg" style="width:300px">',
			],
		]) {
			await page.goto(link);
			await page.locator('.wp-block-image > a').evaluate(
				async (element, [href, html]) => {
					element.href = href;
					element.innerHTML = html;
					await element.querySelector('img').decode();
				},
				[`/vpf-sizes/${file}`, markup]
			);
			await page.locator('.wp-block-image > a').click();
			await expect
				.poll(async () => {
					const box = await page
						.locator(`${VIEWER} .re-lightbox-image`)
						.boundingBox();
					return [Math.round(box.width), Math.round(box.height)];
				}, markup)
				.toEqual([1200, 800]);
		}

		await requestUtils.rest({
			path: `/wp/v2/pages/${id}`,
			method: 'DELETE',
			params: { force: true },
		});
	});
});
