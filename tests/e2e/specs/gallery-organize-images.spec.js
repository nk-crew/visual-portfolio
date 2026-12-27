/**
 * Gallery Loop: the window that changes many images of the Media source at once.
 *
 * What it promises is checked against the images the block stores: a change
 * reaches the selected images only, keeps the rest of what they hold, and is
 * taken back by one undo.
 */

import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { openPublishedPage } from '../utils/open-published-page';
import { getPluginSlug } from '../utils/plugin-slug';

const NAMES = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const CATEGORIES = {
	Two: ['Nature', 'City'],
	Three: ['City'],
	Six: ['Nature'],
};

test.describe('Gallery Loop organize images', () => {
	let images;

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());

		const { source_url: url } = await requestUtils.uploadMedia(
			getFixturePath('image-800x600.png')
		);

		// Told apart by their addresses, so one upload is enough.
		images = NAMES.map((title) => ({
			imgUrl: `${url}?${title}`,
			imgThumbnailUrl: `${url}?${title}`,
			title,
			...(CATEGORIES[title] ? { categories: CATEGORIES[title] } : {}),
		}));
	});

	test.afterAll(async ({ requestUtils }) => {
		await requestUtils.deleteAllPages();
	});

	test.beforeEach(async ({ admin, editor, page }) => {
		await admin.createNewPost({
			postType: 'page',
			title: 'Organize images',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				baseQuery: { perPage: -1 },
				imagesQuery: {
					images,
					categories: ['Nature', 'City'],
					titlesSource: 'custom',
				},
			},
			innerBlocks: [
				{ name: 'visual-portfolio/loop-filter' },
				{
					name: 'visual-portfolio/item-template',
					innerBlocks: [{ name: 'visual-portfolio/item-title' }],
				},
			],
		});
		await editor.openDocumentSettingsSidebar();
		await page
			.getByRole('button', { name: 'Organize', exact: true })
			.click();
	});

	/**
	 * The gallery the loop stores, as `title: categories` lines.
	 *
	 * @param {Object} editor - editor utils.
	 * @return {Promise<Array>} lines.
	 */
	async function getGallery(editor) {
		const loop = (await editor.getBlocks()).find(
			({ name }) => 'visual-portfolio/loop' === name
		);

		return loop.attributes.imagesQuery.images.map(
			({ title, categories = [] }) => `${title}: ${categories.join()}`
		);
	}

	const START = [
		'One: ',
		'Two: Nature,City',
		'Three: City',
		'Four: ',
		'Five: ',
		'Six: Nature',
	];

	test('changes the selected images only, one undo at a time', async ({
		editor,
		page,
	}) => {
		const dialog = page.getByRole('dialog', { name: 'Organize images' });
		// The filter is a list of options too.
		const grid = dialog.getByRole('listbox', { name: 'Gallery images' });
		const getImage = (name) =>
			grid.getByRole('option', { name: new RegExp(`^${name}(,|$)`) });
		const undo = dialog.getByRole('button', { name: 'Undo' });
		const nature = dialog.getByRole('checkbox', { name: /^Nature/ });

		await expect(undo).toBeDisabled();

		await getImage('Two').click();
		await getImage('Four').click({ modifiers: ['Shift'] });
		await expect(grid.getByRole('option', { selected: true })).toHaveCount(
			3
		);

		// Only one of the three has it.
		await expect(nature).toBeChecked({ indeterminate: true });
		await nature.click();

		const withNature = [
			'One: ',
			'Two: Nature,City',
			'Three: City,Nature',
			'Four: Nature',
			'Five: ',
			'Six: Nature',
		];

		expect(await getGallery(editor)).toEqual(withNature);

		await nature.click();
		expect(await getGallery(editor)).toEqual([
			'One: ',
			'Two: City',
			'Three: City',
			'Four: ',
			'Five: ',
			'Six: Nature',
		]);

		await undo.click();
		expect(await getGallery(editor)).toEqual(withNature);
		await undo.click();
		expect(await getGallery(editor)).toEqual(START);
		await expect(undo).toBeDisabled();

		// A selection from different places keeps its order.
		await getImage('Three').click();
		await getImage('Six').click();
		await dialog.getByRole('button', { name: 'To the start' }).click();

		const moved = [
			START[1],
			START[3],
			START[5],
			START[0],
			START[2],
			START[4],
		];

		expect(await getGallery(editor)).toEqual(moved);

		await dialog
			.getByRole('button', { name: 'Remove from gallery' })
			.click();
		expect(await getGallery(editor)).toEqual(moved.slice(3));

		await undo.click();
		expect(await getGallery(editor)).toEqual(moved);
		await expect(grid.getByRole('option', { selected: true })).toHaveCount(
			3
		);

		await dialog.getByRole('button', { name: 'Close' }).click();
		await editor.publishPost();

		const frontend = await openPublishedPage(page);

		await expect(
			frontend.locator('.wp-block-visual-portfolio-item-title')
		).toHaveText(['Two', 'Four', 'Six', 'One', 'Three', 'Five']);
	});

	test('works from the keyboard and keeps the focus', async ({
		editor,
		page,
	}) => {
		const dialog = page.getByRole('dialog', { name: 'Organize images' });
		// The filter is a list of options too.
		const grid = dialog.getByRole('listbox', { name: 'Gallery images' });
		const options = grid.getByRole('option');
		const choosePlace = dialog.getByRole('button', {
			name: 'Choose a place',
		});

		await options.first().focus();
		await page.keyboard.press('Space');
		await page.keyboard.press('Shift+ArrowRight');
		await expect(grid.getByRole('option', { selected: true })).toHaveCount(
			2
		);

		// Escape leaves the choice of a place, then the window.
		await choosePlace.press('Enter');
		await expect(choosePlace).toBeHidden();
		await page.keyboard.press('Escape');
		await expect(choosePlace).toBeVisible();

		await choosePlace.press('Enter');
		await expect(choosePlace).toBeHidden();
		await page.keyboard.press('End');
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('Enter');
		expect(await getGallery(editor)).toEqual([
			START[2],
			START[3],
			START[4],
			START[0],
			START[1],
			START[5],
		]);
		await expect(options.nth(3)).toBeFocused();

		// An emptied gallery is still one undo away.
		await page.keyboard.press('ControlOrMeta+a');
		await dialog
			.getByRole('button', { name: 'Remove from gallery' })
			.press('Enter');
		await expect(options).toHaveCount(0);
		await page.keyboard.press('ControlOrMeta+z');
		await expect(options).toHaveCount(NAMES.length);

		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(
			page.getByRole('button', { name: 'Organize', exact: true })
		).toBeFocused();
	});

	test('takes back its own changes and nothing else', async ({
		editor,
		page,
	}) => {
		const dialog = page.getByRole('dialog', { name: 'Organize images' });
		const undo = dialog.getByRole('button', { name: 'Undo' });
		const search = dialog.getByRole('searchbox');
		const expectFilterItem = (count) =>
			expect(
				editor.canvas
					.locator('.vp-block-loop-filter')
					.getByText('Wedding', { exact: true })
			).toHaveCount(count);

		await dialog.getByRole('option', { name: 'One' }).click();
		await search.fill('Wedding');
		await search.press('Enter');

		const changed = ['One: Wedding', ...START.slice(1)];

		expect(await getGallery(editor)).toEqual(changed);

		// The filter block lists the category a moment later, which is not a
		// change to undo.
		await expectFilterItem(1);
		await undo.click();
		expect(await getGallery(editor)).toEqual(START);
		await expect(undo).toBeDisabled();
		await expectFilterItem(0);

		await dialog.getByRole('button', { name: 'Redo' }).click();
		expect(await getGallery(editor)).toEqual(changed);

		// In the field, the keys undo the typing.
		await search.pressSequentially('Nat');
		await search.press('ControlOrMeta+z');
		await expect(search).not.toHaveValue('Nat');
		expect(await getGallery(editor)).toEqual(changed);
	});
});
