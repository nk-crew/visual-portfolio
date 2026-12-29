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
});
