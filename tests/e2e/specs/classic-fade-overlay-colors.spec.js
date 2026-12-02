import { expect, test } from '@wordpress/e2e-test-utils-playwright';

import { getFixturePath } from '../utils/fixture-path';

const blockName = 'visual-portfolio/block';
const legacyColors = {
	items_style_fade__bg_color: 'rgba(0,0,0,0.25)',
	items_style_fade__text_color: '#a4bf41',
};
const backgroundColor = 'items_style_fade__overlay_bg_color';
const textColor = 'items_style_fade__overlay_text_color';
const radius = 'items_style_fade__images_rounded_corners';
const cases = [
	{
		savedSettings: { [radius]: 6 },
		background: 'rgba(0, 0, 0, 0.25)',
		text: 'rgb(164, 191, 65)',
	},
	{
		savedSettings: {
			[backgroundColor]: '#123456',
			[textColor]: '',
			[radius]: '12px',
		},
		background: 'rgb(18, 52, 86)',
		text: 'rgb(255, 255, 255)',
	},
	{
		savedSettings: { [textColor]: '#abcdef' },
		background: 'rgba(0, 0, 0, 0.25)',
		text: 'rgb(171, 205, 239)',
	},
];

function galleryAttributes(imageId, id) {
	return {
		anchor: id,
		block_id: id,
		content_source: 'images',
		images: [{ id: imageId, title: 'Gallery photo' }],
		layout: 'tiles',
		items_style: 'fade',
		items_style_fade__show_overlay: 'always',
	};
}

function saveButton(page) {
	return page
		.getByRole('region', { name: 'Editor top bar' })
		.getByRole('button', { name: /^(Save|Update)$/ });
}

for (const theme of ['empty-theme', 'empty-theme-php']) {
	test(`resaving a legacy Classic Fade gallery restores its colors in ${theme}`, async ({
		admin,
		page,
		requestUtils,
	}) => {
		await requestUtils.activateTheme(theme);
		const image = await requestUtils.uploadMedia(
			getFixturePath('image-800x600.png')
		);
		let published;

		try {
			published = await requestUtils.createPage({
				title: 'Legacy Classic Fade colors',
				status: 'publish',
				content: cases
					.map(({ savedSettings }, index) => {
						const attributes = {
							...galleryAttributes(
								image.id,
								`fade-colors-${index}`
							),
							...legacyColors,
							...savedSettings,
						};

						return `<!-- wp:${blockName} ${JSON.stringify(attributes)} /-->`;
					})
					.join('\n'),
			});

			await admin.editPost(published.id);
			await expect(saveButton(page)).toBeEnabled();
			await saveButton(page).click();

			let savedContent;
			await expect
				.poll(async () => {
					const saved = await requestUtils.rest({
						path: `/wp/v2/pages/${published.id}`,
						params: { context: 'edit' },
					});
					savedContent = saved.content.raw;
					return savedContent;
				})
				.toContain(`"${backgroundColor}":"rgba(0,0,0,0.25)"`);
			expect(savedContent).not.toContain('items_style_fade__bg_color');
			expect(savedContent).not.toContain('items_style_fade__text_color');
			expect(savedContent).toContain(`"${textColor}":"#a4bf41"`);
			expect(savedContent).toContain(`"${radius}":"6px"`);
			expect(savedContent).toContain(`"${radius}":"12px"`);
			await expect(saveButton(page)).toBeDisabled();

			await admin.editPost(published.id);
			await expect
				.poll(() =>
					page.evaluate(
						([background, text]) =>
							window.wp.data
								.select('core/block-editor')
								.getBlocks()
								.map(({ attributes }) => [
									attributes[background],
									attributes[text],
								]),
						[backgroundColor, textColor]
					)
				)
				.toEqual([
					['rgba(0,0,0,0.25)', '#a4bf41'],
					['#123456', ''],
					['rgba(0,0,0,0.25)', '#abcdef'],
				]);
			await expect(saveButton(page)).toBeDisabled();

			await page.goto(published.link);
			for (const [index, { background, text }] of cases.entries()) {
				const overlay = page.locator(
					`#fade-colors-${index} .vp-portfolio__item-overlay`
				);
				await expect(overlay).toHaveCSS('background-color', background);
				await expect(overlay).toHaveCSS('color', text);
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
}

test('a newly created Classic Fade gallery opens without changes after publishing', async ({
	admin,
	editor,
	page,
	requestUtils,
}) => {
	const image = await requestUtils.uploadMedia(
		getFixturePath('image-800x600.png')
	);
	let postId;

	try {
		await admin.createNewPost({
			postType: 'page',
			title: 'Current Classic Fade colors',
		});
		await editor.insertBlock({
			name: blockName,
			attributes: {
				...galleryAttributes(image.id, 'current-fade-colors'),
				[backgroundColor]: '#123456',
				[textColor]: '#abcdef',
			},
		});
		postId = await editor.publishPost();
		const published = await requestUtils.rest({
			path: `/wp/v2/pages/${postId}`,
			params: { context: 'edit' },
		});
		expect(published.content.raw).toContain(
			`"${backgroundColor}":"#123456"`
		);
		expect(published.content.raw).toContain(`"${textColor}":"#abcdef"`);

		await admin.editPost(postId);
		await expect(
			editor.canvas.locator(`[data-type="${blockName}"]`)
		).toBeVisible();
		await expect(saveButton(page)).toBeDisabled();
	} finally {
		if (postId) {
			await requestUtils.rest({
				path: `/wp/v2/pages/${postId}`,
				method: 'DELETE',
				params: { force: true },
			});
		}
		await requestUtils.deleteMedia(image.id);
	}
});
