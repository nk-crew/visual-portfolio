/**
 * Project pages: a new project starts from a ready page, asks for its images,
 * and links to the projects that share its category.
 */
import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';

const RELATED = '.wp-block-visual-portfolio-item-title a';

/**
 * Create a published project over the REST API.
 *
 * @param {Object}   requestUtils - REST utilities.
 * @param {string}   title        - project title.
 * @param {number[]} categories   - category ids.
 * @return {Promise<Object>} the project.
 */
function createProject(requestUtils, title, categories) {
	return requestUtils.rest({
		path: '/wp/v2/portfolio',
		method: 'POST',
		data: {
			title,
			status: 'publish',
			portfolio_category: categories,
		},
	});
}

test('a new project is filled from a ready page and links to a related one', async ({
	page,
	admin,
	editor,
	requestUtils,
}) => {
	const [shared, other] = await Promise.all(
		['Interiors', 'Objects'].map((name) =>
			requestUtils.rest({
				path: '/wp/v2/portfolio_category',
				method: 'POST',
				data: { name: `${name} ${Date.now()}` },
			})
		)
	);

	await createProject(requestUtils, 'Canal House', [shared.id]);
	await createProject(requestUtils, 'Studio Glass', [other.id]);

	await admin.visitAdminPage('post-new.php', 'post_type=portfolio');
	await admin.editor.setPreferences('core/edit-post', {
		welcomeGuide: false,
	});

	await page
		.getByRole('dialog', { name: 'Choose a pattern' })
		.getByRole('option', { name: 'Story and Gallery' })
		.click();

	const { canvas } = editor;

	await canvas
		.locator('.vpf-loop-start input[type="file"]')
		.setInputFiles([
			getFixturePath('image-600x600.png'),
			getFixturePath('image-800x600.png'),
		]);

	// The item being edited also has a hidden copy.
	const images = canvas
		.locator('.wp-block-visual-portfolio-item-image img')
		.filter({ visible: true });

	await expect(images).toHaveCount(2);

	// Undo goes back to the step that asks for images, and Redo returns them.
	const history = page.getByRole('region', { name: 'Editor top bar' });
	const redo = history.getByRole('button', { name: 'Redo' });
	let steps = 0;

	await expect(async () => {
		steps++;
		await history.getByRole('button', { name: 'Undo' }).click();
		await expect(canvas.locator('.vpf-loop-start')).toBeVisible({
			timeout: 1000,
		});
	}).toPass({ timeout: 15000 });

	while (steps--) {
		await redo.click();
	}

	await expect(images).toHaveCount(2);

	// Nothing is related until the project has a category.
	await expect(
		canvas.getByText('Nothing shares a category with this one yet')
	).toBeVisible();

	await page.evaluate(
		(id) =>
			window.wp.data.dispatch('core/editor').editPost({
				title: 'Linden Street',
				portfolio_category: [id],
			}),
		shared.id
	);
	await expect(
		canvas.getByText('Canal House').filter({ visible: true })
	).toHaveCount(1);

	const project = await editor.publishPost();

	await page.goto(`/?post_type=portfolio&p=${project}`);
	await expect(page.locator(RELATED)).toHaveText(['Canal House']);

	await page.locator(RELATED).click();
	await expect(page).toHaveTitle(/Canal House/);
});
