import { expect, test } from '@wordpress/e2e-test-utils-playwright';

import { getFixturePath } from '../utils/fixture-path';

test('Classic Fade galleries use legacy colors only for missing current colors', async ({
	page,
	requestUtils,
}) => {
	const image = await requestUtils.uploadMedia(
		getFixturePath('image-800x600.png')
	);
	const legacyColors = {
		items_style_fade__bg_color: 'rgba(0,0,0,0.25)',
		items_style_fade__text_color: '#a4bf41',
	};
	const cases = [
		{
			colors: {},
			background: 'rgba(0, 0, 0, 0.25)',
			text: 'rgb(164, 191, 65)',
		},
		{
			colors: { items_style_fade__overlay_bg_color: '#123456' },
			background: 'rgb(18, 52, 86)',
			text: 'rgb(164, 191, 65)',
		},
		{
			colors: {
				items_style_fade__overlay_bg_color: '',
				items_style_fade__overlay_text_color: '#abcdef',
			},
			background: 'rgb(0, 0, 0)',
			text: 'rgb(171, 205, 239)',
		},
		{
			colors: { items_style_fade__overlay_text_color: '' },
			background: 'rgba(0, 0, 0, 0.25)',
			text: 'rgb(255, 255, 255)',
		},
	];
	let published;

	try {
		published = await requestUtils.createPage({
			title: 'Classic Fade colors',
			status: 'publish',
			content: cases
				.map(({ colors }, index) => {
					const attributes = {
						anchor: `fade-colors-${index}`,
						block_id: `fade-colors-${index}`,
						content_source: 'images',
						images: [{ id: image.id, title: 'Gallery photo' }],
						layout: 'tiles',
						items_style: 'fade',
						items_style_fade__show_overlay: 'always',
						...legacyColors,
						...colors,
					};

					return `<!-- wp:visual-portfolio/block ${JSON.stringify(attributes)} /-->`;
				})
				.join('\n'),
		});
		for (const theme of ['empty-theme', 'empty-theme-php']) {
			await test.step(theme, async () => {
				await requestUtils.activateTheme(theme);
				await page.goto(published.link);

				for (const [index, { background, text }] of cases.entries()) {
					const overlay = page.locator(
						`#fade-colors-${index} .vp-portfolio__item-overlay`
					);
					await expect(overlay).toHaveCSS(
						'background-color',
						background
					);
					await expect(overlay).toHaveCSS('color', text);
				}
			});
		}
	} finally {
		await requestUtils.activateTheme('empty-theme');
		if (published) {
			await requestUtils.rest({
				path: `/wp/v2/pages/${published.id}`,
				method: 'DELETE',
				params: { force: true },
			});
		}
		await requestUtils.deleteMedia(image.id);
	}
});
