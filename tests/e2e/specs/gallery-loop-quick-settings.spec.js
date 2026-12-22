/**
 * Gallery Loop: the settings of a locked gallery.
 *
 * A new gallery is a section: a click selects the whole of it, the sidebar
 * holds the settings people change most, and Edit pattern opens its blocks.
 * The settings change the blocks the gallery is made of, and say so when
 * those blocks were rearranged by hand.
 */
import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const PREFIX = 'visual-portfolio/';

/**
 * The inner blocks of the first loop, as an outline of names: the items and
 * the controls that list their own entries are left closed.
 *
 * @param {Object} page - Playwright page.
 * @return {Promise<Array>} outline.
 */
async function getOutline(page) {
	return page.evaluate((prefix) => {
		const outline = (blocks) =>
			blocks.map(({ name, innerBlocks }) => {
				const short = name.replace(prefix, '');

				return ['core/group', 'loop-pagination'].includes(short)
					? { [short]: outline(innerBlocks) }
					: short;
			});
		const [loop] = window.wp.data.select('core/block-editor').getBlocks();

		return outline(loop.innerBlocks);
	}, PREFIX);
}

/**
 * The first loop's block attributes.
 *
 * @param {Object} page - Playwright page.
 * @return {Promise<Object>} attributes.
 */
async function getLoopAttributes(page) {
	return page.evaluate(
		() =>
			window.wp.data.select('core/block-editor').getBlocks()[0].attributes
	);
}

/**
 * Select the first loop, as a click on it does.
 *
 * @param {Object} page - Playwright page.
 * @return {Promise<void>} resolves once selected.
 */
async function selectLoop(page) {
	await page.evaluate(() => {
		const [loop] = window.wp.data.select('core/block-editor').getBlocks();

		window.wp.data.dispatch('core/block-editor').selectBlock(loop.clientId);
	});
}

test.describe('Gallery Loop quick settings', () => {
	let images = [];

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());

		const uploaded = await Promise.all(
			['image-1600x1200.jpeg', 'image-2000x2000.jpeg'].map((name) =>
				requestUtils.uploadMedia(getFixturePath(name))
			)
		);

		images = uploaded.map(({ id }, index) => ({
			id,
			title: `Photo ${index + 1}`,
			categories: [index ? 'Teens' : 'Kids'],
		}));
	});

	test.beforeEach(async ({ admin }) => {
		await admin.createNewPost({
			title: 'Gallery Loop - quick settings',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});
	});

	/**
	 * Insert a gallery of the two images.
	 *
	 * @param {Object} editor      - editor utils.
	 * @param {Object} attributes  - loop attributes over the defaults.
	 * @param {Array}  innerBlocks - blocks after the item template.
	 * @return {Promise<void>} resolves once inserted.
	 */
	async function insertGallery(editor, attributes = {}, innerBlocks = []) {
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				imagesQuery: { images, categories: ['Kids', 'Teens'] },
				baseQuery: { perPage: -1, maxPages: 1, maxPagesLimit: 0 },
				templateLock: 'contentOnly',
				...attributes,
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					innerBlocks: [
						{
							name: 'visual-portfolio/item-image',
							attributes: { clickAction: 'popup' },
						},
						{ name: 'visual-portfolio/item-title' },
					],
				},
				...innerBlocks,
			],
		});
	}

	test('a click on a picture selects the gallery and shows its settings', async ({
		editor,
		page,
	}) => {
		// One of the two images, without pages.
		await insertGallery(editor, {
			baseQuery: { perPage: 1, maxPages: 1, maxPagesLimit: 0 },
		});
		// The locked gallery makes its items inert, so Playwright would wait
		// for them forever; force sends the mouse there as a visitor would.
		await editor.canvas
			.locator('.wp-block-visual-portfolio-item-image')
			.first()
			.click({ force: true });

		await expect
			.poll(() =>
				page.evaluate(() => {
					const { getSelectedBlockClientId, getBlockName } =
						window.wp.data.select('core/block-editor');

					return getBlockName(getSelectedBlockClientId());
				})
			)
			.toBe('visual-portfolio/loop');

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		for (const title of [
			'Layout',
			'Filters and sort for visitors',
			'On click',
		]) {
			await expect(
				sidebar.getByRole('button', { name: title, exact: true })
			).toBeVisible();
		}

		await expect(sidebar.getByText('Content Source')).toHaveCount(0);
		await expect(sidebar.getByLabel('Pagination')).toHaveValue('none');
		// The Pagination select is the one place to add pages.
		await expect(
			sidebar.getByRole('button', { name: 'Add Load More' })
		).toHaveCount(0);
	});

	test('filters line up at the start of a row and sort at its end', async ({
		editor,
		page,
	}) => {
		// A slow preview assigns the default image size after the controls change.
		const { promise: previewReady, resolve: releasePreview } =
			Promise.withResolvers();
		await page.route(/get_loop_items/, async (route) => {
			await previewReady;
			await route.continue();
		});
		await insertGallery(editor);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await sidebar.getByLabel('Sort', { exact: true }).check();
		await sidebar.getByLabel('Category filter', { exact: true }).check();

		expect(await getOutline(page)).toEqual([
			{
				'core/group': [
					{ 'core/group': ['loop-filter'] },
					{ 'core/group': ['loop-sort'] },
				],
			},
			'item-template',
		]);

		const row = await page.evaluate(
			() =>
				window.wp.data.select('core/block-editor').getBlocks()[0]
					.innerBlocks[0].attributes.layout
		);

		expect(row).toMatchObject({
			type: 'flex',
			flexWrap: 'wrap',
			justifyContent: 'space-between',
		});

		// One side left: its controls stay in the row, at the end of it.
		await sidebar.getByLabel('Category filter', { exact: true }).uncheck();

		expect(await getOutline(page)).toEqual([
			{ 'core/group': ['loop-sort'] },
			'item-template',
		]);

		await sidebar.getByLabel('Sort', { exact: true }).uncheck();

		expect(await getOutline(page)).toEqual(['item-template']);

		const getImageSize = async () =>
			(await editor.getBlocks())[0].innerBlocks.at(-1).innerBlocks[0]
				.attributes.sizeSlug;
		expect(await getImageSize()).toBe('large');
		releasePreview();
		await expect.poll(getImageSize).toBe('vp_lg');

		// One step to undo, one control back.
		await page.evaluate(() =>
			window.wp.data.dispatch('core/editor').undo()
		);

		await expect
			.poll(() => getOutline(page))
			.toEqual([{ 'core/group': ['loop-sort'] }, 'item-template']);
	});

	test('a side styled by hand keeps its group when the other side goes', async ({
		editor,
		page,
	}) => {
		await insertGallery(editor);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await sidebar.getByLabel('Category filter', { exact: true }).check();
		await sidebar.getByLabel('Sort', { exact: true }).check();

		// As Edit pattern would: an anchor on the group around Sort.
		await page.evaluate(() => {
			const { getBlocks, updateBlockAttributes } = {
				...window.wp.data.select('core/block-editor'),
				...window.wp.data.dispatch('core/block-editor'),
			};
			const [, end] = getBlocks()[0].innerBlocks[0].innerBlocks;

			updateBlockAttributes(end.clientId, { anchor: 'sort-tools' });
		});

		await sidebar.getByLabel('Category filter', { exact: true }).uncheck();

		expect(await getOutline(page)).toEqual([
			{ 'core/group': [{ 'core/group': ['loop-sort'] }] },
			'item-template',
		]);

		const anchor = await page.evaluate(
			() =>
				window.wp.data.select('core/block-editor').getBlocks()[0]
					.innerBlocks[0].innerBlocks[0].attributes.anchor
		);

		expect(anchor).toBe('sort-tools');

		// Back on the other side, the styled group stays at the end.
		await sidebar.getByLabel('Category filter', { exact: true }).check();

		expect(await getOutline(page)).toEqual([
			{
				'core/group': [
					{ 'core/group': ['loop-filter'] },
					{ 'core/group': ['loop-sort'] },
				],
			},
			'item-template',
		]);
		expect(
			await page.evaluate(
				() =>
					window.wp.data.select('core/block-editor').getBlocks()[0]
						.innerBlocks[0].innerBlocks[1].attributes.anchor
			)
		).toBe('sort-tools');
	});

	test('the pagination changes kind and keeps the trigger it had', async ({
		editor,
		page,
	}) => {
		await insertGallery(editor);
		await selectLoop(page);

		const pagination = page
			.getByRole('region', { name: 'Editor settings' })
			.getByLabel('Pagination');

		await pagination.selectOption('load-more');

		expect(await getOutline(page)).toEqual([
			'item-template',
			{
				'loop-pagination': [
					'loop-pagination-trigger',
					'loop-pagination-end',
				],
			},
		]);
		// Every item on one page left nothing to page through.
		expect((await getLoopAttributes(page)).baseQuery.perPage).toBe(6);

		// The pagination and its count are one step to undo.
		await page.evaluate(() =>
			window.wp.data.dispatch('core/editor').undo()
		);
		expect(await getOutline(page)).toEqual(['item-template']);
		expect((await getLoopAttributes(page)).baseQuery.perPage).toBe(-1);
		await page.evaluate(() =>
			window.wp.data.dispatch('core/editor').redo()
		);
		expect((await getLoopAttributes(page)).baseQuery.perPage).toBe(6);

		await page.evaluate(() => {
			const { getBlocks, updateBlockAttributes } = {
				...window.wp.data.select('core/block-editor'),
				...window.wp.data.dispatch('core/block-editor'),
			};
			const [trigger] = getBlocks()[0].innerBlocks[1].innerBlocks;

			updateBlockAttributes(trigger.clientId, { label: 'More photos' });
		});
		await pagination.selectOption('infinite');

		const trigger = await page.evaluate(
			() =>
				window.wp.data.select('core/block-editor').getBlocks()[0]
					.innerBlocks[1].innerBlocks[0].attributes
		);

		expect(trigger).toMatchObject({
			triggerType: 'infinite',
			label: 'More photos',
		});

		await pagination.selectOption('paged');

		expect(await getOutline(page)).toEqual([
			'item-template',
			{
				'loop-pagination': [
					'loop-pagination-previous',
					'loop-pagination-numbers',
					'loop-pagination-next',
				],
			},
		]);

		// A set of images without pages is shown whole.
		await pagination.selectOption('none');

		expect(await getOutline(page)).toEqual(['item-template']);
		expect((await getLoopAttributes(page)).baseQuery.perPage).toBe(-1);
	});

	test('a gallery with two paginations says where to change them', async ({
		editor,
		page,
	}) => {
		const pagination = {
			name: 'visual-portfolio/loop-pagination',
			innerBlocks: [{ name: 'visual-portfolio/loop-pagination-numbers' }],
		};

		await insertGallery(editor, {}, [
			pagination,
			{ name: 'core/group', innerBlocks: [pagination] },
		]);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await expect(
			sidebar.getByText(
				'The pagination of this gallery was changed by hand.',
				{ exact: false }
			)
		).toBeVisible();
		await expect(sidebar.getByLabel('Pagination')).toHaveCount(0);
		// What it pages stays in reach.
		await expect(sidebar.getByLabel('Display all items')).toBeVisible();
	});

	test('controls the user shaped are left alone', async ({
		editor,
		page,
	}) => {
		await insertGallery(editor, {}, [
			// A filter Pro points at tags is not the category filter.
			{
				name: 'visual-portfolio/loop-filter',
				attributes: { extensions: { facet: { by: 'post_tag' } } },
			},
			// Only a Next link: no page numbers to call Page numbers.
			{
				name: 'visual-portfolio/loop-pagination',
				innerBlocks: [
					{ name: 'visual-portfolio/loop-pagination-next' },
				],
			},
		]);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });
		const category = sidebar.getByLabel('Category filter', {
			exact: true,
		});

		await expect(category).not.toBeChecked();
		await expect(
			sidebar.getByText(
				'The pagination of this gallery was changed by hand.',
				{ exact: false }
			)
		).toBeVisible();

		await category.check();
		await category.uncheck();

		const filters = await page.evaluate(() => {
			const found = [];
			const visit = (blocks) =>
				blocks.forEach(({ name, attributes, innerBlocks }) => {
					if ('visual-portfolio/loop-filter' === name) {
						found.push(attributes.extensions);
					}

					visit(innerBlocks);
				});

			visit(window.wp.data.select('core/block-editor').getBlocks());

			return found;
		});

		expect(filters).toEqual([{ facet: { by: 'post_tag' } }]);
	});

	test('a row put together by hand keeps its groups', async ({
		editor,
		page,
	}) => {
		const group = (anchor, name) => ({
			name: 'core/group',
			attributes: { anchor },
			innerBlocks: [{ name }],
		});

		// Two groups of the end side: not a row the settings build.
		await insertGallery(editor, {}, [
			{
				name: 'core/group',
				innerBlocks: [
					group('tools-search', 'visual-portfolio/loop-search'),
					group('tools-sort', 'visual-portfolio/loop-sort'),
				],
			},
		]);
		await selectLoop(page);

		await page
			.getByRole('region', { name: 'Editor settings' })
			.getByLabel('Category filter', { exact: true })
			.check();

		const anchors = await page.evaluate(() =>
			window.wp.data
				.select('core/block-editor')
				.getBlocks()[0]
				.innerBlocks[2].innerBlocks.map(
					({ attributes }) => attributes.anchor
				)
		);

		expect(anchors).toEqual(['tools-search', 'tools-sort']);
		expect(await getOutline(page)).toEqual([
			'loop-filter',
			'item-template',
			{
				'core/group': [
					{ 'core/group': ['loop-search'] },
					{ 'core/group': ['loop-sort'] },
				],
			},
		]);
	});

	test('the layout settings shape the items and what a click opens', async ({
		editor,
		page,
	}) => {
		await insertGallery(editor);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });
		const template = () =>
			page.evaluate(
				() =>
					window.wp.data.select('core/block-editor').getBlocks()[0]
						.innerBlocks[0]
			);

		// Auto shows the maximum that caps it.
		await sidebar.getByRole('radio', { name: 'Auto', exact: true }).click();
		await sidebar
			.getByRole('spinbutton', { name: 'Max. columns' })
			.fill('5');
		await sidebar.getByLabel('Image shape').selectOption('1');

		expect((await template()).attributes).toMatchObject({
			layoutColumnsMode: 'auto',
			layoutColumnCount: 5,
		});
		expect((await template()).innerBlocks[0].attributes.aspectRatio).toBe(
			'1'
		);

		// A link opens in a new tab, and the lightbox has its captions here.
		await expect(
			sidebar.getByRole('heading', { name: 'Lightbox' })
		).toBeVisible();

		const click = sidebar.getByRole('combobox', { name: 'On click' });

		await click.selectOption('url');
		await expect(
			sidebar.getByRole('heading', { name: 'Lightbox' })
		).toHaveCount(0);
		await sidebar.getByLabel('Open in new tab').check();

		expect((await template()).innerBlocks[0].attributes).toMatchObject({
			clickAction: 'url',
			linkTarget: '_blank',
		});

		// The width of the gallery stays in its toolbar.
		await page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: 'Align' })
			.click();
		await page.getByRole('menuitemradio', { name: /Full width/ }).click();

		expect((await getLoopAttributes(page)).align).toBe('full');
	});

	test('Edit pattern opens the blocks and every setting', async ({
		editor,
		page,
	}) => {
		await insertGallery(editor);
		await selectLoop(page);
		await page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: 'Edit pattern' })
			.click();

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await expect(sidebar.getByText('Content Source')).toBeVisible();

		await editor.canvas
			.locator('.wp-block-visual-portfolio-item-image')
			.first()
			.click();

		await expect
			.poll(() =>
				page.evaluate(() => {
					const { getSelectedBlockClientId, getBlockName } =
						window.wp.data.select('core/block-editor');

					return getBlockName(getSelectedBlockClientId());
				})
			)
			.toBe('visual-portfolio/item-image');
	});

	test('a click action is left out where its source cannot open it', async ({
		editor,
		page,
	}) => {
		await page.evaluate(() =>
			window.wp.hooks.addFilter(
				'vpf.itemClickActions',
				'vpf-e2e/not-for-images',
				(actions) => [
					...actions,
					{
						label: 'Not for images',
						value: 'not-for-images',
						excludeSources: ['images'],
					},
					{
						label: 'Not for posts',
						value: 'not-for-posts',
						excludeSources: ['posts'],
					},
				]
			)
		);
		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'images',
				imagesQuery: { images },
			},
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					innerBlocks: [
						{ name: 'visual-portfolio/item-image' },
						{ name: 'visual-portfolio/item-title' },
						{ name: 'visual-portfolio/item-read-more' },
					],
				},
			],
		});

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		for (const name of ['item-image', 'item-title', 'item-read-more']) {
			await page.evaluate((blockName) => {
				const { getClientIdsWithDescendants, getBlockName } =
					window.wp.data.select('core/block-editor');

				window.wp.data
					.dispatch('core/block-editor')
					.selectBlock(
						getClientIdsWithDescendants().find(
							(id) => blockName === getBlockName(id)
						)
					);
			}, PREFIX + name);

			const select = sidebar.getByRole('combobox', { name: 'On click' });

			await expect(select).toBeVisible();
			await expect(
				select.locator('option[value="not-for-posts"]')
			).toHaveCount(1);
			await expect(
				select.locator('option[value="not-for-images"]')
			).toHaveCount(0);
		}
	});

	test('the content list names the text shown when nothing is found', async ({
		page,
	}) => {
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						!!window.wp.data
							.select('core/block-editor')
							.__experimentalGetAllowedPatterns()
							.find(
								({ name }) =>
									'visual-portfolio/gallery-grid-classic' ===
									name
							)
				)
			)
			.toBe(true);
		await page.evaluate(
			(query) => {
				const { select, dispatch } = window.wp.data;
				const pattern = select('core/block-editor')
					.__experimentalGetAllowedPatterns()
					.find(
						({ name }) =>
							'visual-portfolio/gallery-grid-classic' === name
					);
				const [loop] = window.wp.blocks.parse(pattern.content);

				loop.attributes = {
					...loop.attributes,
					...query,
					templateLock: 'contentOnly',
				};
				dispatch('core/block-editor').insertBlocks([loop]);
			},
			{
				imagesQuery: { images, categories: ['Kids', 'Teens'] },
			}
		);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await expect(
			sidebar.getByRole('button', { name: 'No results text' })
		).toBeVisible();
		await expect(
			sidebar.getByRole('button', { name: 'Paragraph', exact: true })
		).toHaveCount(0);
	});

	test('who may see the gallery is set beside the quick settings', async ({
		editor,
		page,
	}) => {
		await insertGallery(editor);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await expect(
			sidebar.getByRole('heading', { name: 'Protection' })
		).toBeVisible();

		await page
			.getByRole('toolbar', { name: 'Block tools' })
			.getByRole('button', { name: 'Edit pattern' })
			.click();
		await selectLoop(page);

		await expect(sidebar.getByText('Content Source')).toBeVisible();
		await expect(
			sidebar.getByRole('heading', { name: 'Protection' })
		).toHaveCount(1);
	});

	test('a gallery without the lock keeps its blocks and every setting', async ({
		editor,
		page,
	}) => {
		await insertGallery(editor, { templateLock: undefined });
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		await expect(sidebar.getByText('Content Source')).toBeVisible();
		await expect(
			page.getByRole('button', { name: 'Edit pattern' })
		).toHaveCount(0);
		await expect(sidebar.getByLabel('Pagination')).toHaveCount(0);
	});

	test('Pro filters are listed for a gallery without Pro', async ({
		editor,
		page,
	}) => {
		const isPro = await page.evaluate(
			() => !!window.VPGutenbergVariables.pro
		);

		test.skip(!!process.env.CORE || isPro, 'Pro has the real filters');

		await insertGallery(editor);
		await selectLoop(page);

		const sidebar = page.getByRole('region', { name: 'Editor settings' });

		// The page shows a search field only with Pro, which runs it.
		for (const label of ['Year filter (Pro)', 'Search (Pro)']) {
			await expect(sidebar.getByLabel(label)).toBeDisabled();
			await expect(sidebar.getByLabel(label)).not.toBeChecked();
		}
	});
});
