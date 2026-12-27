/**
 * Gallery Loop: setting up a new loop.
 *
 * An empty loop asks for its images, or another source, and then for a
 * layout previewed with that content. What the layout carries, set for the
 * source, ends up in the inner blocks.
 */
import { readFile } from 'node:fs/promises';
import { closeProDesigns } from '../utils/close-pro-designs';
import { getFixturePath } from '../utils/fixture-path';
import {
	confirmMediaLibrarySelection,
	openMediaLibrary,
	selectMediaLibraryImages,
} from '../utils/media-library';
import { test as blank, expect } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const PREFIX = 'visual-portfolio/';
const CAROUSEL = '.wp-block-visual-portfolio-item-template.vp-layout-carousel';
const SLIDE = '.wp-block-visual-portfolio-item-template__item';

/**
 * The names of a block tree, without the namespace and without the blocks
 * inside the item template and the pagination.
 *
 * @param {Array} blocks - editor blocks.
 * @return {string[]} names.
 */
function getNames(blocks) {
	return blocks.map(({ name }) => name.replace(PREFIX, ''));
}

/**
 * The click action of every item picture in a tree.
 *
 * @param {Array} blocks - editor blocks.
 * @return {string[]} click actions.
 */
function getClickActions(blocks) {
	return blocks.flatMap(({ name, attributes, innerBlocks }) => [
		...('visual-portfolio/item-image' === name
			? [attributes.clickAction]
			: []),
		...getClickActions(innerBlocks),
	]);
}

/**
 * Open the layouts of this plugin in the Patterns tab of the inserter.
 *
 * @param {Object} page - Playwright page.
 * @return {Promise<void>} resolves once they are listed.
 */
async function openLayoutPatterns(page) {
	await page.evaluate(() =>
		window.wp.data
			.dispatch('core/editor')
			.setIsInserterOpened({ tab: 'patterns' })
	);
	await page.locator('button', { hasText: /^Visual Portfolio$/ }).click();
}

/**
 * Search the block inserter.
 *
 * @param {Object} page - Playwright page.
 * @param {string} term - what to search for.
 * @return {Promise<Object>} locator of the results.
 */
async function searchInserter(page, term) {
	await page.evaluate(() =>
		window.wp.data.dispatch('core/editor').setIsInserterOpened(true)
	);
	await page.getByRole('searchbox').first().fill(term);

	return page.getByRole('listbox', { name: 'Blocks' });
}

/**
 * Blocks with the attributes that make their design, as they are saved: no
 * ids, nor the image size an insert sets by its columns.
 *
 * @param {Array} blocks - editor or parsed blocks.
 * @return {Array} `[ name, attributes, blocks ]` of each block.
 */
function getShape(blocks) {
	return blocks.map(({ name, attributes, innerBlocks }) => {
		const { block_id: _id, sizeSlug: _size, ...design } = attributes;

		return [name, design, getShape(innerBlocks)];
	});
}

/**
 * The blocks of a layout of this plugin, parsed from its pattern.
 *
 * @param {Object} page - Playwright page.
 * @param {string} slug - pattern slug, without the namespace.
 * @return {Promise<Array>} blocks inside its loop.
 */
async function getPatternBlocks(page, slug) {
	return page.evaluate(async (name) => {
		const patterns = await window.wp.data
			.resolveSelect('core')
			.getBlockPatterns();
		const { content } = patterns.find(
			(pattern) => `visual-portfolio/${name}` === pattern.name
		);
		const clean = ({ name: blockName, attributes, innerBlocks }) => ({
			name: blockName,
			attributes: JSON.parse(JSON.stringify(attributes)),
			innerBlocks: innerBlocks.map(clean),
		});

		return window.wp.blocks.parse(content)[0].innerBlocks.map(clean);
	}, slug);
}

/**
 * Insert a grid of posts from the inserter, with its items read anew.
 *
 * The server answers the same query from a cache for a minute, which another
 * test may have filled.
 *
 * @param {Object} editor - editor utils.
 * @param {Object} page   - Playwright page.
 * @param {string} name   - title of the entry.
 * @return {Promise<void>} resolves once the grid is inserted.
 */
async function insertPostsGrid(editor, page, name) {
	const blocks = await searchInserter(page, name);

	await blocks.getByRole('option', { name, exact: true }).click();
	await expect(
		editor.canvas.locator('.wp-block-visual-portfolio-item-template')
	).toBeVisible();
	await page.evaluate(() =>
		window.wp.hooks.doAction('vpf.loopItems.refresh')
	);
}

/**
 * Check the first loop of the post is a section: one block to select, with
 * its blocks behind Edit pattern, and no pattern name core would look up.
 *
 * @param {Object} editor - editor utils.
 * @param {Object} page   - Playwright page.
 * @return {Promise<void>} resolves once checked.
 */
async function expectSection(editor, page) {
	await expect
		.poll(async () => (await editor.getBlocks())[0].attributes.metadata)
		.not.toHaveProperty('patternName');
	expect((await editor.getBlocks())[0].attributes.templateLock).toBe(
		'contentOnly'
	);

	const mode = await page.evaluate(() => {
		const { getBlocks, getBlockEditingMode } =
			window.wp.data.select('core/block-editor');
		const [loop] = getBlocks();

		window.wp.data.dispatch('core/block-editor').selectBlock(loop.clientId);

		return getBlockEditingMode(loop.innerBlocks[0].clientId);
	});

	expect(mode).toBe('disabled');
	await expect(
		page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: 'Edit pattern' })
	).toBeVisible();
}

const test = blank.extend({
	startLoop: [
		async ({ admin, editor, page }, use) => {
			await closeProDesigns(page);
			await admin.createNewPost({
				title: 'Gallery Loop - setup',
				postType: 'page',
				showWelcomeGuide: false,
				legacyCanvas: true,
			});
			await editor.insertBlock({ name: 'visual-portfolio/loop' });
			await use();
		},
		{ auto: true },
	],
});

test.describe('Gallery Loop setup', () => {
	// Among the longest files. No test here needs another, so they can be split.
	test.describe.configure({ mode: 'parallel' });

	const uploaded = [];

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());
	});

	test.afterAll(async ({ requestUtils }) => {
		// A worker that runs another part of this file comes here again.
		await Promise.all(
			uploaded.splice(0).map((id) =>
				requestUtils.rest({
					path: `/wp/v2/media/${id}`,
					method: 'DELETE',
					params: { force: true },
				})
			)
		);
	});

	test('a masonry preview leads to the layout chooser after upload', async ({
		editor,
	}) => {
		const { canvas } = editor;

		await expect(
			canvas.locator('.vpf-loop-start .components-placeholder')
		).toContainText('Add images');

		const shapes = canvas.locator('.vpf-loop-start__shapes li');
		await expect(shapes.first()).toBeVisible();
		await expect
			.poll(async () => {
				const first = await shapes.nth(0).boundingBox();
				const second = await shapes.nth(1).boundingBox();
				return first.height > second.height;
			})
			.toBe(true);

		await canvas
			.locator('.vpf-loop-start input[type="file"]')
			.setInputFiles([
				getFixturePath('image-1600x1200.jpeg'),
				getFixturePath('image-2000x2000.jpeg'),
			]);

		await expect(
			canvas.getByRole('heading', { name: 'Choose a layout' })
		).toBeVisible();
		// Each image joins the gallery once the server has saved it.
		await expect
			.poll(
				async () =>
					(await editor.getBlocks())[0].attributes.imagesQuery.images
						.length,
				{ timeout: 20000 }
			)
			.toBe(2);

		const [{ attributes: added }] = await editor.getBlocks();

		uploaded.push(...added.imagesQuery.images.map(({ id }) => id));

		await canvas
			.getByRole('option', { name: 'Masonry Clean', exact: true })
			.click();

		const [loop] = await editor.getBlocks();

		expect(loop.attributes.queryType).toBe('images');
		expect(loop.attributes.metadata).toMatchObject({
			name: 'Masonry Clean',
		});
		// A gallery of images shows all of them on one page, and a picture
		// opens larger.
		expect(loop.attributes.baseQuery.perPage).toBe(-1);
		expect(getNames(loop.innerBlocks)).not.toContain('loop-pagination');
		expect(getClickActions(loop.innerBlocks)).toEqual(['popup']);
	});

	test('the Media Library button beside Upload starts a gallery', async ({
		editor,
		page,
		requestUtils,
	}) => {
		const { id } = await requestUtils.uploadMedia(
			getFixturePath('image-800x600.png')
		);

		uploaded.push(id);

		const { canvas } = editor;
		const start = canvas.locator('.vpf-loop-start');

		await start
			.getByRole('button', { name: 'More ways to add images' })
			.click();
		await expect(
			page.getByRole('menuitem', { name: 'Upload folder' })
		).toBeVisible();
		await expect(
			page.getByRole('menuitem', { name: 'Media Library' })
		).toHaveCount(0);
		await page.keyboard.press('Escape');

		await start.getByRole('button', { name: 'Media Library' }).click();
		await openMediaLibrary(page);
		await selectMediaLibraryImages(page, [id]);
		await confirmMediaLibrarySelection(page);

		await expect(
			canvas.getByRole('heading', { name: 'Choose a layout' })
		).toBeVisible();

		const [loop] = await editor.getBlocks();

		expect(
			loop.attributes.imagesQuery.images.map((image) => image.id)
		).toEqual([id]);
	});

	test('another source picks from every layout, and changes it later', async ({
		editor,
		page,
	}) => {
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(() => window.VPGutenbergVariables.pro)),
			'Pro lists the layouts in a window of its own.'
		);

		const { canvas } = editor;

		await canvas.getByRole('button', { name: 'Other sources' }).click();
		await page.getByRole('menuitem', { name: /^Posts/ }).click();

		await canvas.getByRole('button', { name: 'All layouts' }).click();

		const chooser = page.getByRole('dialog', { name: 'Choose a layout' });

		await chooser
			.getByRole('option', { name: 'Paged Posts Grid', exact: true })
			.click();

		await expect(chooser).toHaveCount(0);

		let [loop] = await editor.getBlocks();

		expect(loop.attributes.queryType).toBe('posts');
		expect(loop.attributes.metadata).toMatchObject({
			name: 'Paged Posts Grid',
		});
		// Posts keep what the layout carries, and a picture opens its post.
		expect(getNames(loop.innerBlocks)).toContain('loop-pagination');
		expect(getClickActions(loop.innerBlocks)).toEqual(['url']);

		await editor.selectBlocks(canvas.locator('.vp-block-loop').first());
		await page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: 'Change layout' })
			.click();
		await chooser
			.getByRole('option', { name: 'Posts Cards', exact: true })
			.click();

		[loop] = await editor.getBlocks();

		expect(loop.attributes.queryType).toBe('posts');
		expect(loop.attributes.metadata).toMatchObject({
			name: 'Posts Cards',
		});
		// The gallery keeps the pagination it has.
		expect(getNames(loop.innerBlocks)).toContain('loop-pagination');
	});

	test('undo takes a chosen layout back in one step', async ({
		editor,
		page,
	}) => {
		const { canvas } = editor;
		const getLoop = async () => (await editor.getBlocks())[0];

		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				imagesQuery: {
					images: [{ imgUrl: 'https://example.com/image.png' }],
				},
			},
		});
		await canvas
			.getByRole('option', { name: 'Grid Classic', exact: true })
			.click();
		await expect
			.poll(async () => (await getLoop()).innerBlocks.length)
			.toBeGreaterThan(0);

		await page.evaluate(() =>
			window.wp.data.dispatch('core/editor').undo()
		);

		await expect(
			canvas.getByRole('heading', { name: 'Choose a layout' })
		).toBeVisible();

		const { attributes, innerBlocks } = await getLoop();

		expect(innerBlocks).toHaveLength(0);
		expect(attributes.metadata).toBeUndefined();
		expect(attributes.templateLock).toBeUndefined();
	});

	test('the layout step points to the demos of the Pro designs', async ({
		editor,
		page,
	}) => {
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(() => window.VPGutenbergVariables.pro)),
			'Pro has the designs.'
		);

		const { canvas } = editor;
		const demos = canvas.getByRole('link', { name: 'See the demos' });

		await expect(
			canvas.getByRole('button', { name: 'Other sources' })
		).toBeVisible();
		await expect(demos).toHaveCount(0);

		await canvas.getByRole('button', { name: 'Other sources' }).click();
		await page.getByRole('menuitem', { name: /^Posts/ }).click();

		await expect(demos).toHaveAttribute(
			'href',
			/^https:\/\/www\.visualportfolio\.com\/demos\/\?.*utm_campaign=loop_layouts_demos/
		);
	});

	test('a Pro source preview ignores a photo dropped over the card', async ({
		editor,
		page,
	}) => {
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(() => window.VPGutenbergVariables.pro)),
			'Pro can use the source.'
		);

		const start = editor.canvas.locator('.vpf-loop-start');
		const dropZone = start.locator('.components-drop-zone');
		await start.getByRole('button', { name: 'Other sources' }).click();
		await page.getByRole('menuitem', { name: /^Taxonomies/ }).click();

		const photo = await readFile(
			getFixturePath('image-300x200.jpeg'),
			'base64'
		);
		const transfer = await start.evaluateHandle((node, data) => {
			const view = node.ownerDocument.defaultView;
			const files = new view.DataTransfer();
			const bytes = view.Uint8Array.from(view.atob(data), (character) =>
				character.charCodeAt(0)
			);
			files.items.add(
				new view.File([bytes], 'photo.jpeg', { type: 'image/jpeg' })
			);
			return files;
		}, photo);
		await start.dispatchEvent('dragenter', { dataTransfer: transfer });
		await expect(dropZone).toBeVisible();
		await expect(
			dropZone.getByText('Drop images to add them')
		).toBeHidden();
		const consumed = await start.evaluate((node, files) => {
			const doc = node.ownerDocument;
			const view = doc.defaultView;
			const card = node.querySelector('.vpf-loop-start__card');
			const { left, top, width, height } = card.getBoundingClientRect();
			const x = left + width / 2;
			const y = top + height / 2;
			const target = doc.elementFromPoint(x, y);
			return !target.dispatchEvent(
				new view.DragEvent('drop', {
					bubbles: true,
					cancelable: true,
					clientX: x,
					clientY: y,
					dataTransfer: files,
				})
			);
		}, transfer);
		await transfer.dispose();
		expect(consumed).toBe(true);
		expect((await editor.getBlocks()).map(({ name }) => name)).toEqual([
			'visual-portfolio/loop',
		]);

		await start.getByRole('button', { name: 'Back' }).click();
		await expect(
			start.getByRole('button', { name: 'Upload', exact: true })
		).toBeVisible();
	});

	test('a new layout keeps what the gallery was set to', async ({
		editor,
		page,
	}) => {
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(() => window.VPGutenbergVariables.pro)),
			'Pro lists the layouts in a window of its own.'
		);

		const gallery = {
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				baseQuery: { perPage: 8, maxPages: 1, maxPagesLimit: 0 },
				metadata: {
					name: 'Summer trip',
					blockVisibility: { viewport: { mobile: false } },
				},
			},
			innerBlocks: [
				{
					name: 'core/group',
					attributes: { anchor: 'gallery-tools' },
					innerBlocks: [
						{ name: 'visual-portfolio/loop-filter' },
						{ name: 'visual-portfolio/loop-sort' },
					],
				},
				{
					name: 'visual-portfolio/item-template',
					attributes: { layoutType: 'grid' },
					innerBlocks: [
						{
							name: 'visual-portfolio/item-image',
							attributes: {
								clickAction: 'url',
								linkTarget: '_blank',
								rel: 'noopener',
							},
						},
					],
				},
				{
					name: 'core/group',
					innerBlocks: [
						{
							name: 'visual-portfolio/loop-pagination',
							attributes: { showArrow: false },
							innerBlocks: [
								{
									name: 'visual-portfolio/loop-pagination-trigger',
									attributes: { triggerType: 'infinite' },
								},
							],
						},
					],
				},
			],
		};

		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);
		await editor.insertBlock(gallery);
		await editor.insertBlock(gallery);

		const chooser = page.getByRole('dialog', { name: 'Choose a layout' });

		for (const index of [0, 1]) {
			await editor.selectBlocks(
				editor.canvas.locator('.vp-block-loop').nth(index)
			);
			await page
				.getByRole('toolbar', { name: 'Block tools' })
				.getByRole('button', { name: 'Change layout' })
				.click();
			await expect(chooser).toContainText(
				'Items per page, pagination, filters and sort, and what a click opens stay as they are.'
			);
			await chooser
				.getByRole('option', { name: 'Tiles Mosaic', exact: true })
				.click();
		}

		const loops = await editor.getBlocks();

		for (const loop of loops) {
			const template = loop.innerBlocks.find(
				({ name }) => 'visual-portfolio/item-template' === name
			);

			// The row of filters goes along, above the items.
			expect(loop.innerBlocks[0]).toMatchObject({
				name: 'core/group',
				attributes: { anchor: 'gallery-tools' },
				innerBlocks: [
					{ name: 'visual-portfolio/loop-filter' },
					{ name: 'visual-portfolio/loop-sort' },
				],
			});
			expect(template.attributes.layoutType).toBe('tiles');
			expect(loop.attributes.baseQuery.perPage).toBe(8);
			expect(loop.innerBlocks).toContainEqual(
				expect.objectContaining({
					name: 'visual-portfolio/loop-pagination',
					attributes: expect.objectContaining({ showArrow: false }),
					innerBlocks: [
						expect.objectContaining({
							name: 'visual-portfolio/loop-pagination-trigger',
							attributes: expect.objectContaining({
								triggerType: 'infinite',
							}),
						}),
					],
				})
			);
			expect(template.innerBlocks[0].attributes).toMatchObject({
				clickAction: 'url',
				linkTarget: '_blank',
				rel: 'noopener',
			});
			expect(loop.attributes.metadata).toEqual(
				gallery.attributes.metadata
			);
		}

		// Two galleries of one layout have blocks of their own.
		const ids = await page.evaluate(() =>
			window.wp.data
				.select('core/block-editor')
				.getBlocks()
				.map(
					({ innerBlocks }) =>
						innerBlocks.find(
							({ name }) =>
								'visual-portfolio/item-template' === name
						).clientId
				)
		);

		expect(ids[0]).not.toBe(ids[1]);
	});

	test('a layout picked in the chooser is a section', async ({
		editor,
		page,
	}) => {
		const { canvas } = editor;

		await canvas.getByRole('button', { name: 'Other sources' }).click();
		await page.getByRole('menuitem', { name: /^Posts/ }).click();
		await canvas
			.getByRole('option', { name: 'Posts Cards', exact: true })
			.click();

		await expectSection(editor, page);
	});

	test('a layout inserted as a pattern is a section', async ({
		editor,
		page,
	}) => {
		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);

		await openLayoutPatterns(page);
		await page
			.getByRole('option', { name: 'Tiles Mosaic', exact: true })
			.click();

		await expectSection(editor, page);
	});

	test('a loop built by hand can change its layout', async ({
		editor,
		page,
	}) => {
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(() => window.VPGutenbergVariables.pro)),
			'Pro lists the layouts in a window of its own.'
		);

		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				baseQuery: { perPage: 8, maxPages: 1, maxPagesLimit: 0 },
				// A posts-only layout's name, which the chooser of an images
				// gallery does not offer.
				metadata: { name: 'Blog Roll' },
			},
			innerBlocks: [
				{ name: 'visual-portfolio/item-template' },
				{ name: 'visual-portfolio/loop-pagination' },
			],
		});
		await editor.selectBlocks(
			editor.canvas.locator('.vp-block-loop').first()
		);

		await page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: 'Change layout' })
			.click();
		await page
			.getByRole('dialog', { name: 'Choose a layout' })
			.getByRole('option', { name: 'Tiles Mosaic', exact: true })
			.click();

		const [loop] = await editor.getBlocks();

		expect(loop.innerBlocks[0].attributes.layoutType).toBe('tiles');
		// With no pictures to read, the pictures open as the source has them;
		// the pages stay reachable.
		expect(getClickActions(loop.innerBlocks)).toEqual(['popup']);
		expect(loop.attributes.baseQuery.perPage).toBe(8);
		expect(getNames(loop.innerBlocks)).toContain('loop-pagination');
		expect(loop.attributes.metadata).toMatchObject({
			name: 'Tiles Mosaic',
		});
	});

	test('the chooser of a gallery previews its own page of items', async ({
		editor,
		page,
	}) => {
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(() => window.VPGutenbergVariables.pro)),
			'Pro lists the layouts in a window of its own.'
		);

		const { canvas } = editor;

		await canvas
			.locator('.vpf-loop-start input[type="file"]')
			.setInputFiles([
				getFixturePath('image-1600x1200.jpeg'),
				getFixturePath('image-2000x2000.jpeg'),
				getFixturePath('image-600x600.png'),
			]);
		await expect
			.poll(
				async () =>
					(await editor.getBlocks())[0].attributes.imagesQuery.images
						.length,
				{ timeout: 20000 }
			)
			.toBe(3);
		await canvas
			.getByRole('option', { name: 'Masonry Clean', exact: true })
			.click();

		const [{ attributes }] = await editor.getBlocks();

		uploaded.push(...attributes.imagesQuery.images.map(({ id }) => id));

		await page.evaluate(() => {
			const [loop] = window.wp.data
				.select('core/block-editor')
				.getBlocks();

			window.wp.data
				.dispatch('core/block-editor')
				.updateBlockAttributes(loop.clientId, {
					baseQuery: { ...loop.attributes.baseQuery, perPage: 2 },
				});
		});
		await editor.selectBlocks(canvas.locator('.vp-block-loop').first());
		await page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: 'Change layout' })
			.click();

		const preview = page
			.getByRole('dialog', { name: 'Choose a layout' })
			.getByRole('option', { name: 'Grid Classic', exact: true })
			.locator('iframe')
			.contentFrame();

		await expect(
			preview.locator('.wp-block-visual-portfolio-item-template__item')
		).toHaveCount(2, { timeout: 20000 });
	});

	test('the chooser previews the items, without the No Results text', async ({
		editor,
	}) => {
		const { canvas } = editor;

		await canvas
			.locator('.vpf-loop-start input[type="file"]')
			.setInputFiles([getFixturePath('image-1600x1200.jpeg')]);

		const preview = canvas
			.getByRole('option', { name: 'Masonry Clean', exact: true })
			.locator('iframe')
			.contentFrame();

		await expect(
			preview.locator('.wp-block-visual-portfolio-item-template__item')
		).toHaveCount(1, { timeout: 20000 });
		await expect(preview.locator('body')).not.toContainText(
			'No items were found'
		);

		const [{ attributes }] = await editor.getBlocks();

		uploaded.push(...attributes.imagesQuery.images.map(({ id }) => id));
	});

	test('the chooser previews every image the gallery will show', async ({
		editor,
	}) => {
		const files = [
			'image-1600x1200.jpeg',
			'image-2000x2000.jpeg',
			'image-600x900.png',
			'image-800x600.png',
			'image-600x600.png',
			'image-1200x600.png',
			'image-300x200.jpeg',
			'image-1920x1080.jpeg',
		];
		const { canvas } = editor;

		await canvas
			.locator('.vpf-loop-start input[type="file"]')
			.setInputFiles(files.map((name) => getFixturePath(name)));

		await expect
			.poll(
				async () =>
					(await editor.getBlocks())[0].attributes.imagesQuery.images
						.length,
				{ timeout: 30000 }
			)
			.toBe(files.length);

		const [{ attributes }] = await editor.getBlocks();

		uploaded.push(...attributes.imagesQuery.images.map(({ id }) => id));

		// A gallery of images shows all of them once its layout is picked, so
		// the preview does too, not the six a new loop starts with.
		const preview = canvas
			.getByRole('option', { name: 'Justified Photo Wall', exact: true })
			.locator('iframe')
			.contentFrame();

		await expect(
			preview.locator('.wp-block-visual-portfolio-item-template__item')
		).toHaveCount(files.length, { timeout: 20000 });
	});

	test('Carousel Showcase fits its preview and starts at the first slide', async ({
		editor,
		page,
	}) => {
		const fixtures = [
			'image-800x600.png',
			'image-1200x600.png',
			'image-600x600.png',
		];

		await editor.canvas
			.locator('.vpf-loop-start input[type="file"]')
			.setInputFiles(fixtures.map((fixture) => getFixturePath(fixture)));

		const option = editor.canvas.getByRole('option', {
			name: 'Carousel Showcase',
			exact: true,
		});
		const frame = option.locator('iframe');
		const card = option.locator('.block-editor-block-preview__container');
		const preview = frame.contentFrame().locator(CAROUSEL);

		await option.scrollIntoViewIfNeeded();
		await expect(preview.locator(SLIDE)).toHaveCount(fixtures.length, {
			timeout: 20000,
		});
		const [{ attributes }] = await editor.getBlocks();
		uploaded.push(...attributes.imagesQuery.images.map(({ id }) => id));
		await expect
			.configure({ soft: true })
			.poll(async () => {
				const cardBox = await card.boundingBox();
				const frameBox = await frame.boundingBox();
				return Math.abs(cardBox.height - frameBox.height);
			})
			.toBeLessThan(2);

		await option.click();
		await editor.publishPost();
		await page.goto(
			await page.evaluate(() =>
				window.wp.data.select('core/editor').getPermalink()
			)
		);

		const carousel = page.locator(CAROUSEL);
		await expect(carousel.locator(SLIDE)).toHaveCount(fixtures.length);
		await expect
			.poll(() =>
				carousel.evaluate((list, slide) => {
					const first = list
						.querySelector(slide)
						.getBoundingClientRect();
					return Math.abs(
						first.left - list.getBoundingClientRect().left
					);
				}, SLIDE)
			)
			.toBeLessThan(2);
	});

	test('the thumbnails of a carousel show the pictures of the gallery', async ({
		editor,
		page,
		requestUtils,
	}) => {
		const media = [];

		for (const name of ['image-800x600.png', 'image-600x900.png']) {
			media.push(await requestUtils.uploadMedia(getFixturePath(name)));
		}

		uploaded.push(...media.map(({ id }) => id));

		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				imagesQuery: { images: media.map(({ id }) => ({ id })) },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					attributes: { layoutType: 'carousel' },
					innerBlocks: [{ name: 'visual-portfolio/item-image' }],
				},
				{ name: 'visual-portfolio/loop-carousel-thumbnails' },
			],
		});

		const thumbs = editor.canvas.locator(
			'.vp-block-loop-carousel-thumb img'
		);

		await expect(thumbs).toHaveCount(media.length);
		await expect(thumbs.first()).toHaveAttribute(
			'src',
			/image-800x600.*\.png/
		);
		await expect(thumbs.last()).toHaveAttribute(
			'src',
			/image-600x900.*\.png/
		);
	});

	test('the layout step counts the images its previews show', async ({
		editor,
		page,
	}) => {
		const shown = () =>
			editor.canvas.getByText(
				/in each layout\. You can change it later\./
			);
		const insertGallery = async (count) => {
			await page.evaluate(() =>
				window.wp.data.dispatch('core/block-editor').resetBlocks([])
			);
			await editor.insertBlock({
				name: 'visual-portfolio/loop',
				attributes: {
					queryType: 'images',
					imagesQuery: {
						images: Array.from({ length: count }, (value, i) => ({
							id: 900000 + i,
							imgUrl: `https://example.com/image-${i}.png`,
							imgThumbnailUrl: `https://example.com/image-${i}.png`,
						})),
					},
				},
			});
		};

		// A preview draws twelve items at most.
		await insertGallery(40);
		await expect(shown()).toHaveText(
			'12 of your 40 images in each layout. You can change it later.'
		);

		await insertGallery(1);
		await expect(shown()).toHaveText(
			'Your 1 image in each layout. You can change it later.'
		);
	});

	test('the inserter previews a pattern by the shapes of its layout', async ({
		page,
	}) => {
		await openLayoutPatterns(page);

		const preview = page
			.getByRole('option', { name: 'Tiles Mosaic', exact: true })
			.locator('iframe')
			.contentFrame();

		// The pattern holds ten items and no images to fill them with.
		await expect(
			preview.locator(
				'.vp-layout-tiles > .wp-block-visual-portfolio-item-template__skeleton'
			)
		).toHaveCount(10, { timeout: 20000 });
		await expect(preview.locator('body')).not.toContainText('No results');
		await expect(preview.locator('body')).not.toContainText(
			'No items were found'
		);
	});

	test('the inserter offers a gallery of each layout, not the legacy ones', async ({
		page,
	}) => {
		const blocks = await searchInserter(page, 'gallery');

		for (const name of [
			'Gallery Loop',
			'Grid Gallery',
			'Masonry Gallery',
			'Tiles Gallery',
			'Justified Gallery',
			'Carousel Gallery',
			'Posts Grid',
			'Portfolio Grid',
			'Visual Portfolio (Legacy)',
		]) {
			await expect(
				blocks.getByRole('option', { name, exact: true })
			).toBeVisible();
		}

		// The legacy block's own layouts are left to the Gallery Loop's.
		for (const name of [
			'Tiles',
			'Masonry',
			'Grid',
			'Justified',
			'Slider',
		]) {
			await expect(
				blocks.getByRole('option', { name, exact: true })
			).toHaveCount(0);
		}
	});

	test('every gallery entry of the inserter starts at the wide width', async ({
		editor,
		page,
	}) => {
		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);

		const names = [
			'Gallery Loop',
			'Grid Gallery',
			'Masonry Gallery',
			'Tiles Gallery',
			'Justified Gallery',
			'Carousel Gallery',
			'Posts Grid',
			'Portfolio Grid',
			'Visual Portfolio (Legacy)',
			'Visual Portfolio Saved Layout (Legacy)',
		];

		for (const name of names) {
			const blocks = await searchInserter(page, name);

			await blocks.getByRole('option', { name, exact: true }).click();

			await expect
				.poll(async () => (await editor.getBlocks()).length)
				.toBe(names.indexOf(name) + 1);
		}

		const aligns = () =>
			editor
				.getBlocks()
				.then((blocks) =>
					blocks.map(({ attributes }, i) => [
						names[i],
						attributes.align,
					])
				);

		await expect.poll(aligns).toEqual(names.map((name) => [name, 'wide']));

		// The editor counts each use, which the inserter orders blocks by.
		const used = await page.evaluate(() =>
			window.wp.data
				.select('core/block-editor')
				.getInserterItems()
				.filter(({ frecency }) => frecency > 0)
				.map(({ title }) => title)
		);

		// A grid of posts is a Gallery Loop from the start, and counts as one.
		expect(used).toEqual(
			expect.arrayContaining(
				names.filter(
					(name) => !['Posts Grid', 'Portfolio Grid'].includes(name)
				)
			)
		);
	});

	for (const { name, type, endpoint } of [
		{ name: 'Posts Grid', type: 'post', endpoint: 'posts' },
		{ name: 'Portfolio Grid', type: 'portfolio', endpoint: 'portfolio' },
	]) {
		blank(
			`${name} inserts a finished grid, which one undo removes`,
			async ({ admin, editor, page, requestUtils }) => {
				const title = `${name} item ${Date.now()}`;
				const { id } = await requestUtils.rest({
					path: `/wp/v2/${endpoint}`,
					method: 'POST',
					data: { title, status: 'publish' },
				});

				try {
					// A post of its own, so the history holds only this loop.
					await admin.createNewPost({
						title: name,
						postType: 'page',
						showWelcomeGuide: false,
						legacyCanvas: true,
					});

					await insertPostsGrid(editor, page, name);

					const itemTitle = editor.canvas
						.locator('.wp-block-visual-portfolio-item-title')
						.filter({ visible: true, hasText: title });

					await expect(itemTitle).toBeVisible();

					const [loop] = await editor.getBlocks();

					expect(loop.name).toBe('visual-portfolio/loop');
					expect(loop.attributes).toMatchObject({
						align: 'wide',
						queryType: 'posts',
						postsQuery: { source: type },
						// A section, as every new gallery is.
						templateLock: 'contentOnly',
					});
					expect(getShape(loop.innerBlocks)).toEqual(
						getShape(
							await getPatternBlocks(
								page,
								'gallery-posts-classic'
							)
						)
					);

					await page.evaluate(() =>
						window.wp.data.dispatch('core/editor').undo()
					);
					await expect
						.poll(async () => (await editor.getBlocks()).length)
						.toBe(0);

					await page.evaluate(() =>
						window.wp.data.dispatch('core/editor').redo()
					);
					await expect(itemTitle).toBeVisible();

					const pageId = await editor.publishPost();

					await page.goto(`/?page_id=${pageId}`);
					await expect(
						page
							.locator('.vp-block-loop.alignwide')
							.getByRole('link', { name: title, exact: true })
							.first()
					).toBeVisible();
				} finally {
					await requestUtils.rest({
						path: `/wp/v2/${endpoint}/${id}`,
						method: 'DELETE',
						params: { force: true },
					});
				}
			}
		);
	}

	test('a grid with nothing to show says what to do, without asking for images', async ({
		editor,
		page,
		requestUtils,
	}) => {
		await requestUtils.deleteAllPosts();
		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);

		await insertPostsGrid(editor, page, 'Posts Grid');

		await expect(
			editor.canvas.getByText(
				'No items to show. Publish some, or change the source or the filters in the Gallery Loop settings.'
			)
		).toBeVisible();
		await expect(editor.canvas.locator('.vpf-loop-start')).toHaveCount(0);
	});

	blank(
		'Portfolio Grid is offered only with the portfolio post type',
		async ({ admin, page }) => {
			await admin.visitAdminPage(
				'edit.php?post_type=portfolio&page=visual-portfolio-settings#vp_general'
			);

			const settings = await page
				.locator('#vp_general form')
				.evaluate((form) => Object.fromEntries(new FormData(form)));
			const save = async (form) => {
				const response = await page.request.post(
					'/wp-admin/options.php',
					{
						form,
					}
				);

				expect(response.ok()).toBe(true);
			};

			await save({
				...settings,
				'vp_general[register_portfolio_post_type]': 'off',
			});

			try {
				await admin.createNewPost({
					postType: 'page',
					showWelcomeGuide: false,
					legacyCanvas: true,
				});

				const blocks = await searchInserter(page, 'grid');

				await expect(
					blocks.getByRole('option', {
						name: 'Posts Grid',
						exact: true,
					})
				).toBeVisible();
				await expect(
					blocks.getByRole('option', {
						name: 'Portfolio Grid',
						exact: true,
					})
				).toHaveCount(0);
			} finally {
				await save(settings);
			}
		}
	);

	test('a gallery set back to no alignment keeps the width of the content', async ({
		editor,
		page,
	}) => {
		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);

		const blocks = await searchInserter(page, 'Grid Gallery');

		await blocks
			.getByRole('option', { name: 'Grid Gallery', exact: true })
			.click();

		const loop = editor.canvas.locator('.vp-block-loop');

		await expect(loop).toHaveClass(/alignwide/);
		await editor.selectBlocks(loop);
		await page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: /^Align( block)?$/ })
			.click();
		await page.getByRole('menuitemradio', { name: /^None/ }).click();
		await loop.getByRole('button', { name: 'Other sources' }).click();
		await page.getByRole('menuitem', { name: /^Posts/ }).click();
		await expect(
			loop.locator('.wp-block-visual-portfolio-item-template')
		).toBeVisible();

		const pageId = await editor.publishPost();

		await page.reload();
		await expect(loop).not.toHaveClass(/alignwide/);

		await page.goto(`/?page_id=${pageId}`);
		await expect(page.locator('.vp-block-loop')).not.toHaveClass(
			/alignwide/
		);
	});

	for (const { pattern, count, title } of [
		{
			pattern: 'masonry-classic',
			count: 4,
			title: 'Masonry uses the four columns of its inserter entry',
		},
		{
			pattern: 'justified-wall',
			count: 3,
			title: 'Justified keeps three pictures in the first row of the preview',
		},
	]) {
		test(title, async ({ editor, page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await editor.insertBlock({
				name: 'visual-portfolio/loop',
				attributes: {
					startLayout: `visual-portfolio/gallery-${pattern}`,
				},
			});

			const shapes = editor.canvas
				.locator('.vpf-loop-start__shapes')
				.last()
				.locator('li');
			await expect(shapes.first()).toBeVisible();
			await expect
				.poll(() =>
					shapes.evaluateAll((items) => {
						const first = items[0].getBoundingClientRect().top;
						return items.filter(
							(item) => item.getBoundingClientRect().top === first
						).length;
					})
				)
				.toBe(count);
		});
	}

	test('the Tiles inserter entry previews and applies Tiles without the chooser', async ({
		editor,
		page,
	}) => {
		const { canvas } = editor;

		await page.evaluate(() =>
			window.wp.data.dispatch('core/block-editor').resetBlocks([])
		);

		const blocks = await searchInserter(page, 'Tiles Gallery');

		await blocks
			.getByRole('option', { name: 'Tiles Gallery', exact: true })
			.click();

		await expect(
			canvas.locator('.vpf-loop-start .components-placeholder')
		).toContainText('Add images');

		const shapes = canvas.locator('.vpf-loop-start__shapes li');
		await expect(shapes.first()).toBeVisible();
		await expect
			.poll(async () => {
				const first = await shapes.nth(0).boundingBox();
				const second = await shapes.nth(1).boundingBox();
				return second.width > first.width;
			})
			.toBe(true);

		await canvas
			.locator('.vpf-loop-start input[type="file"]')
			.setInputFiles([getFixturePath('image-1600x1200.jpeg')]);

		await expect
			.poll(
				async () =>
					(await editor.getBlocks())[0].innerBlocks[0]?.attributes
						.layoutType,
				{ timeout: 20000 }
			)
			.toBe('tiles');
		await expect(
			canvas.getByRole('heading', { name: 'Choose a layout' })
		).toHaveCount(0);

		const [loop] = await editor.getBlocks();

		uploaded.push(
			...loop.attributes.imagesQuery.images.map(({ id }) => id)
		);

		expect(loop.attributes.queryType).toBe('images');
		expect(loop.attributes.startLayout).toBeUndefined();
		expect(loop.attributes.metadata).toMatchObject({
			name: 'Tiles Mosaic',
		});
		// The same defaults as a layout picked in the chooser.
		expect(loop.attributes.baseQuery.perPage).toBe(-1);
		expect(getClickActions(loop.innerBlocks)).toEqual(['popup']);
	});

	blank(
		'undo walks back past the layout an inserter entry applied',
		async ({ admin, editor, page }) => {
			// A post of its own, so the history holds only this loop.
			await admin.createNewPost({
				postType: 'page',
				showWelcomeGuide: false,
				legacyCanvas: true,
			});
			await editor.insertBlock({
				name: 'visual-portfolio/loop',
				attributes: {
					startLayout: 'visual-portfolio/gallery-tiles-mosaic',
				},
			});
			await editor.canvas
				.locator('.vpf-loop-start input[type="file"]')
				.setInputFiles([getFixturePath('image-1600x1200.jpeg')]);
			await expect
				.poll(
					async () =>
						(await editor.getBlocks())[0].innerBlocks.length,
					{
						timeout: 20000,
					}
				)
				.toBeGreaterThan(0);

			const [{ attributes }] = await editor.getBlocks();

			uploaded.push(...attributes.imagesQuery.images.map(({ id }) => id));

			// Back, one step at a time, to the loop that names its layout and has
			// no blocks yet; the upload adds steps of its own on the way.
			const undoUntil = (read) =>
				expect.poll(async () => {
					await page.evaluate(() =>
						window.wp.data.dispatch('core/editor').undo()
					);

					return read((await editor.getBlocks())[0]);
				});

			await undoUntil(({ innerBlocks }) => innerBlocks.length).toBe(0);
			await undoUntil(
				({ attributes: { startLayout } }) => startLayout
			).toBe('visual-portfolio/gallery-tiles-mosaic');
			// The layout is not applied again over the undo.
			await page.waitForTimeout(1000);
			expect((await editor.getBlocks())[0].innerBlocks).toHaveLength(0);
		}
	);
});
