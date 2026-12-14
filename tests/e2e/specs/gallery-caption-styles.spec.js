import { expect, test } from '@wordpress/e2e-test-utils-playwright';

import { getFixturePath } from '../utils/fixture-path';
import { openPublishedPage } from '../utils/open-published-page';
import { getPluginSlug } from '../utils/plugin-slug';

test('gallery caption styles keep the source numbers after filtering', async ({
	admin,
	editor,
	page,
	requestUtils,
}) => {
	await requestUtils.activatePlugin(getPluginSlug());
	await admin.createNewPost({ postType: 'page', title: 'Caption styles' });
	const { id } = await requestUtils.uploadMedia(
		getFixturePath('image-800x600.png')
	);
	const images = ['Stone', 'Sand', 'Wave'].map((title, index) => ({
		title,
		id,
		categories: [index === 1 ? 'Land' : 'Sea'],
	}));
	await editor.insertBlock({
		name: 'visual-portfolio/loop',
		attributes: {
			queryType: 'images',
			imagesQuery: { images, orderBy: 'default' },
		},
		innerBlocks: [
			{
				name: 'visual-portfolio/item-template',
				innerBlocks: [
					{
						name: 'visual-portfolio/item-image',
						attributes: { clickAction: 'popup' },
					},
					{
						name: 'visual-portfolio/item-index',
						attributes: {
							style: { typography: { fontSize: '23px' } },
						},
					},
					{
						name: 'visual-portfolio/item-title',
						attributes: { className: 'is-style-vp-numbered' },
					},
					{
						name: 'visual-portfolio/item-title',
						attributes: {
							className: 'is-style-vp-underline',
							clickAction: 'popup',
						},
					},
					{
						name: 'visual-portfolio/item-categories',
						attributes: { className: 'is-style-vp-underline' },
					},
				],
			},
		],
	});
	const numbers = '.is-style-vp-numbered .vp-item-number';
	await expect(editor.canvas.locator(`${numbers}:visible`)).toHaveText([
		'01',
		'02',
		'03',
	]);
	const indexBlock = '.wp-block-visual-portfolio-item-index';
	const indices = editor.canvas.locator(`${indexBlock}:visible`);
	await expect(indices).toHaveText(['01', '02', '03']);
	await expect(indices.first()).toHaveCSS('font-size', '23px');
	await editor.publishPost();
	const frontend = await openPublishedPage(page);
	await expect(frontend.locator(numbers)).toHaveText(['01', '02', '03']);
	await expect(frontend.locator(indexBlock).first()).toHaveCSS(
		'font-size',
		'23px'
	);
	const item = frontend
		.locator('.wp-block-visual-portfolio-item-template__item')
		.first();
	const title = item.locator('h3.is-style-vp-underline .vp-item-title-text');
	const category = item.locator(
		'.wp-block-visual-portfolio-item-categories a'
	);
	await frontend.emulateMedia({ reducedMotion: 'reduce' });
	await item.locator('img').hover();
	await expect(title).toHaveCSS('background-size', '100% 1px');
	await expect(category).toHaveCSS('background-size', '0px 1px');
	await category.hover();
	await expect(category).toHaveCSS('background-size', '100% 1px');
	await expect(title).toHaveCSS('background-size', '0px 1px');
	await frontend.mouse.move(0, 0);
	await category.focus();
	await frontend.keyboard.press('Shift+Tab');
	await expect(title).toHaveCSS('background-size', '100% 1px');
	await frontend.keyboard.press('Tab');
	await expect(category).toHaveCSS('background-size', '100% 1px');
	await frontend.keyboard.press('Enter');
	await expect(frontend.locator(numbers)).toHaveText(['01', '03']);
	await expect(frontend.locator(indexBlock)).toHaveText(['01', '03']);
});
