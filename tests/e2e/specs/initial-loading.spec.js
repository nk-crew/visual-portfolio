import { expect, test } from '@wordpress/e2e-test-utils-playwright';

import { getEditorCanvas } from '../utils/editor-canvas';
import { getPluginSlug } from '../utils/plugin-slug';

test.describe('initial loading', () => {
	test.beforeAll(async ({ requestUtils }) => {
		const pluginName = getPluginSlug();
		await requestUtils.activatePlugin(pluginName);
	});

	test('should have visual portfolio in admin menu', async ({
		page,
		admin,
	}) => {
		await admin.visitAdminPage('index.php');

		await expect(page.locator('#menu-posts-portfolio')).toBeVisible();
	});

	test('Skip Setup keeps the selected Legacy block source', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({ postType: 'page', legacyCanvas: true });
		await editor.insertBlock({ name: 'visual-portfolio/block' });

		const canvas = getEditorCanvas(page, editor);
		await canvas
			.getByRole('button', { name: 'Posts', exact: true })
			.click();
		const skip = canvas.getByRole('button', { name: 'Skip Setup' });
		await skip.click();
		await expect(skip).toHaveCount(0);

		const [block] = await editor.getBlocks();
		expect(block.attributes.content_source).toBe('post-based');
	});
});
