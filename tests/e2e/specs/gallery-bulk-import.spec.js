import { readFile } from 'node:fs/promises';
import { expect, test } from '@wordpress/e2e-test-utils-playwright';

import { closeProDesigns } from '../utils/close-pro-designs';
import { getFixturePath } from '../utils/fixture-path';
import { getPluginSlug } from '../utils/plugin-slug';

const SHOOT_TITLES = ['IMG_1', 'IMG_2', 'IMG_9', 'IMG_10', 'фото 1'];

const SHOOT_FILES = [
	'IMG_1.png',
	'IMG_10.jpeg',
	'IMG_2.jpeg',
	'IMG_9.jpeg',
	'notes.txt',
	'Вложенная/фото 1.jpeg',
];

function isMediaUpload(request) {
	return (
		'POST' === request.method() &&
		/wp\/v2\/media(?:$|[?&])/.test(decodeURIComponent(request.url()))
	);
}

async function getGalleryTitles(editor) {
	const [loop] = await editor.getBlocks();

	return (loop?.attributes.imagesQuery?.images || []).map(
		({ title }) => title
	);
}

async function expectGallery(editor, titles) {
	await expect
		.poll(() => getGalleryTitles(editor), { timeout: 30000 })
		.toEqual(titles);
}

/**
 * Pick a fixture through the menu of the ways to add images.
 *
 * @param {Object} page      - Playwright page.
 * @param {Object} container - editor canvas or sidebar.
 * @param {string} way       - menu item.
 * @param {string} fixture   - folder or file of the bulk import fixtures.
 */
async function pickFixture(page, container, way, fixture) {
	await container
		.getByRole('button', { name: 'More ways to add images' })
		.click();

	const chooser = page.waitForEvent('filechooser');

	await page.getByRole('menuitem', { name: way }).click();
	await (await chooser).setFiles(getFixturePath(`bulk-import/${fixture}`));
}

function pickShootFolder(page, container) {
	return pickFixture(page, container, 'Upload folder', 'shoot');
}

/**
 * Hold the media uploads until released, to see how many run at once.
 *
 * @param {Object} page - Playwright page.
 * @return {Promise<Object>} `{ pending, release }`.
 */
async function holdUploads(page) {
	const pending = [];
	let isHeld = true;

	await page.route(
		(url) => /wp\/v2\/media(?:$|[?&])/.test(decodeURIComponent(url.href)),
		(route) => {
			if (!isMediaUpload(route.request()) || !isHeld) {
				return route.continue();
			}

			pending.push(route);
		}
	);

	return {
		pending,
		release: () => {
			isHeld = false;

			return Promise.all(
				pending
					.splice(0)
					.reverse()
					.map((route) => route.continue())
			);
		},
	};
}

test.describe('Gallery Loop bulk import', () => {
	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());
	});

	test.afterEach(async ({ requestUtils }) => {
		await requestUtils.deleteAllMedia();
	});

	test.beforeEach(async ({ admin, editor, page }) => {
		await closeProDesigns(page);
		await admin.createNewPost({
			title: 'Gallery Loop - bulk import',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock({ name: 'visual-portfolio/loop' });
	});

	test('a folder uploads three files at a time, in the order of their names', async ({
		editor,
		page,
	}) => {
		const uploads = await holdUploads(page);

		await pickShootFolder(page, editor.canvas);

		await expect.poll(() => uploads.pending.length).toBe(3);
		await page.waitForTimeout(1000);
		expect(uploads.pending).toHaveLength(3);

		const isLeavingGuarded = () =>
			page.evaluate(() => {
				const event = new Event('beforeunload', { cancelable: true });

				window.dispatchEvent(event);

				return event.defaultPrevented;
			});

		expect(await isLeavingGuarded()).toBe(true);

		await uploads.release();

		await expectGallery(editor, SHOOT_TITLES);
		expect(await isLeavingGuarded()).toBe(false);
		await expect(
			editor.canvas.locator('.vpf-gallery-import[role="status"]')
		).toContainText('5 files added. 1 unsupported file skipped.');
	});

	test('a dropped folder brings the files of its subfolders', async ({
		editor,
		page,
	}) => {
		const files = await Promise.all(
			SHOOT_FILES.map(async (path) => ({
				path,
				bytes: Array.from(
					await readFile(getFixturePath(`bulk-import/shoot/${path}`))
				),
			}))
		);

		// A browser cannot be told to drag a folder, so the drop is built from
		// the file system entries a real one carries.
		await editor.canvas
			.locator('.vpf-loop-start .components-drop-zone')
			.evaluate((zone, entries) => {
				const toFile = ({ path, bytes }) =>
					new File([new Uint8Array(bytes)], path.split('/').pop());

				const directory = (fullPath, children) => ({
					isFile: false,
					isDirectory: true,
					fullPath,
					createReader: () => {
						let isRead = false;

						return {
							readEntries: (resolve) => {
								resolve(isRead ? [] : children);
								isRead = true;
							},
						};
					},
				});
				const file = (entry, fullPath) => ({
					isFile: true,
					isDirectory: false,
					fullPath,
					file: (resolve) => resolve(toFile(entry)),
				});

				const nested = entries.filter(({ path }) => path.includes('/'));
				const root = directory('/shoot', [
					...entries
						.filter(({ path }) => !path.includes('/'))
						.map((entry) => file(entry, `/shoot/${entry.path}`)),
					file({ path: '.DS_Store', bytes: [0] }, '/shoot/.DS_Store'),
					directory(
						'/shoot/Вложенная',
						nested.map((entry) =>
							file(entry, `/shoot/${entry.path}`)
						)
					),
				]);

				const event = new Event('drop', {
					bubbles: true,
					cancelable: true,
				});

				Object.defineProperty(event, 'dataTransfer', {
					value: {
						// What a browser lists for a dropped folder: an empty file.
						files: [new File([], 'shoot')],
						items: [
							{
								kind: 'file',
								getAsFile: () => null,
								webkitGetAsEntry: () => root,
							},
						],
						types: ['Files'],
						getData: () => '',
					},
				});

				zone.dispatchEvent(event);
			}, files);

		await expectGallery(editor, SHOOT_TITLES);
	});

	test('a ZIP with a footer signature in its comment is unpacked', async ({
		editor,
		page,
	}) => {
		const uploaded = [];

		page.on('request', (request) => {
			if (isMediaUpload(request)) {
				uploaded.push(request.postDataBuffer()?.toString('latin1'));
			}
		});

		const archive = await readFile(getFixturePath('bulk-import/shoot.zip'));
		const comment = Buffer.alloc(22);
		comment.writeUInt32LE(0x06054b50);
		archive.writeUInt16LE(comment.length, archive.length - 2);

		await editor.canvas
			.locator('.vpf-loop-start input[type="file"]')
			.setInputFiles({
				name: 'shoot.zip',
				mimeType: 'application/zip',
				buffer: Buffer.concat([archive, comment]),
			});

		await expectGallery(editor, SHOOT_TITLES);
		expect(uploaded).toHaveLength(5);
		expect(uploaded.join()).not.toMatch(/shoot\.zip|__MACOSX|DS_Store/);
		await expect(
			editor.canvas.locator('.vpf-gallery-import[role="status"]')
		).toContainText('5 files added. 1 unsupported file skipped.');
	});

	test('importing the same folder again adds nothing', async ({
		editor,
		page,
	}) => {
		await pickShootFolder(page, editor.canvas);
		await expectGallery(editor, SHOOT_TITLES);

		await editor.canvas
			.getByRole('option', { name: 'Masonry Clean', exact: true })
			.click();
		await editor.selectBlocks(
			editor.canvas.locator('[data-type="visual-portfolio/loop"]')
		);

		const status = page.locator('.vpf-gallery-import[role="status"]');

		await status.getByRole('button', { name: 'Dismiss' }).click();
		await pickShootFolder(
			page,
			page.locator('.vpf-gallery-manager__actions')
		);

		await expect(status).toContainText(
			'0 files added. 5 duplicates skipped. 1 unsupported file skipped.'
		);
		expect(await getGalleryTitles(editor)).toEqual(SHOOT_TITLES);
	});

	test('different photos of one name and size are all imported, and once', async ({
		editor,
		page,
	}) => {
		// `A` and `B` hold different photos, `C` a copy of the one in `A`.
		const uploads = await holdUploads(page);

		await pickFixture(page, editor.canvas, 'Upload folder', 'same-names');

		// WordPress can save two files of one name at a time as one.
		await expect.poll(() => uploads.pending.length).toBe(1);
		await page.waitForTimeout(1000);
		expect(uploads.pending).toHaveLength(1);

		await uploads.release();
		await expectGallery(editor, ['001', '001']);
		await expect(
			editor.canvas.locator('.vpf-gallery-import[role="status"]')
		).toContainText('2 files added. 1 duplicate skipped.');

		await editor.canvas
			.getByRole('option', { name: 'Masonry Clean', exact: true })
			.click();
		await editor.selectBlocks(
			editor.canvas.locator('[data-type="visual-portfolio/loop"]')
		);

		const status = page.locator('.vpf-gallery-import[role="status"]');
		const actions = page.locator('.vpf-gallery-manager__actions');

		await status.getByRole('button', { name: 'Dismiss' }).click();
		await pickFixture(page, actions, 'Upload folder', 'same-names');
		await expect(status).toContainText(
			'0 files added. 3 duplicates skipped.'
		);

		await status.getByRole('button', { name: 'Dismiss' }).click();
		await pickFixture(
			page,
			actions,
			'Upload files or ZIP',
			'same-names.zip'
		);
		await expect(status).toContainText(
			'0 files added. 3 duplicates skipped.'
		);
		expect(await getGalleryTitles(editor)).toEqual(['001', '001']);
	});

	test('an emptied gallery takes a folder from its sidebar', async ({
		editor,
		page,
	}) => {
		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: { queryType: 'images' },
			innerBlocks: [{ name: 'visual-portfolio/item-template' }],
		});
		await editor.openDocumentSettingsSidebar();

		await pickShootFolder(
			page,
			page.getByRole('region', { name: 'Editor settings' })
		);

		await expectGallery(editor, SHOOT_TITLES);
	});

	test('a file the server refuses is listed, and Retry sends it again', async ({
		editor,
		page,
	}) => {
		// The editor refuses a file over the site's upload limit with the
		// message the server would answer.
		const setUploadLimit = (bytes) =>
			page.evaluate(
				(maxUploadFileSize) =>
					window.wp.data
						.dispatch('core/editor')
						.updateEditorSettings({ maxUploadFileSize }),
				bytes
			);

		await setUploadLimit(5000);
		await pickShootFolder(page, editor.canvas);

		const status = editor.canvas.locator(
			'.vpf-gallery-import[role="status"]'
		);

		await expect(status).toContainText('1 file failed:');
		await expect(status).toContainText('shoot/IMG_1.png');
		await expect(status).toContainText('exceeds the maximum upload size');
		expect(await getGalleryTitles(editor)).toEqual(SHOOT_TITLES.slice(1));

		await setUploadLimit(0);
		await status.getByRole('button', { name: 'Retry failed' }).click();

		await expectGallery(editor, SHOOT_TITLES);
	});
});
