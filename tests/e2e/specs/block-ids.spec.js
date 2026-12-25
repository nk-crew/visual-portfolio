/**
 * The ids a gallery is stored with, when its block is shown more than once.
 *
 * A synced pattern and a template part keep one stored block for all of their
 * copies, so the copies share its ids. A block a user copied is another block
 * and takes ids of its own, or both would answer to one `?vp-1-page`.
 */

import { createPatternViaAPI } from '../utils/create-pattern';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const GALLERY =
	'<!-- wp:visual-portfolio/loop {"block_id":"stored1","queryId":7} --><div class="wp-block-visual-portfolio-loop vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->';
const STORED = { blockId: 'stored1', queryId: 7 };
const LOOP = '[data-type="visual-portfolio/loop"]';

/**
 * Ids of every loop in the editor, inside the synced patterns included, once
 * they stopped changing.
 *
 * @param {Object} page Playwright page.
 *
 * @return {Object[]} `block_id` and `queryId` of the loops, in document order.
 */
async function getSettledIds(page) {
	const read = () =>
		page.evaluate(() => {
			const { getClientIdsWithDescendants, getBlock } =
				window.wp.data.select('core/block-editor');

			return getClientIdsWithDescendants()
				.map(getBlock)
				.filter(({ name }) => 'visual-portfolio/loop' === name)
				.map(({ attributes }) => ({
					blockId: attributes.block_id,
					queryId: attributes.queryId,
				}));
		});

	let previous;

	await expect(async () => {
		const ids = await read();
		const settled = JSON.stringify(ids) === JSON.stringify(previous);

		previous = ids;
		expect(ids.length).toBeGreaterThan(0);
		expect(settled).toBe(true);
	}).toPass({ intervals: [500], timeout: 15000 });

	return previous;
}

/**
 * Duplicate a gallery, as the item of the block menu does.
 *
 * @param {Object} page  Playwright page.
 * @param {number} index Place of the loop among the loops of the editor.
 *
 * @return {Promise} Resolves once the copy is in the editor.
 */
function duplicateGallery(page, index) {
	return page.evaluate((at) => {
		const { getClientIdsWithDescendants, getBlockName } =
			window.wp.data.select('core/block-editor');
		const loops = getClientIdsWithDescendants().filter(
			(clientId) => 'visual-portfolio/loop' === getBlockName(clientId)
		);

		return window.wp.data
			.dispatch('core/block-editor')
			.duplicateBlocks([loops[at]]);
	}, index);
}

test.describe('Block ids in synced patterns', () => {
	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());
	});

	test.afterAll(async ({ requestUtils }) => {
		await requestUtils.deleteAllBlocks();
		await requestUtils.deleteAllTemplates('wp_template_part');
	});

	test.beforeEach(async ({ admin }) => {
		await admin.createNewPost({ postType: 'page' });
	});

	test('two copies of a synced pattern keep the stored ids', async ({
		page,
		editor,
		requestUtils,
	}) => {
		const { id } = await createPatternViaAPI({
			requestUtils,
			title: 'Synced gallery',
			content: GALLERY,
		});

		await editor.setContent(
			`<!-- wp:block {"ref":${id}} /--><!-- wp:block {"ref":${id}} /-->`
		);
		await expect(editor.canvas.locator(LOOP)).toHaveCount(2);

		expect(await getSettledIds(page)).toEqual([STORED, STORED]);

		// What Detach does: the copy turns into blocks of the page.
		await page.evaluate(() => {
			const { getBlockOrder, getBlocks } =
				window.wp.data.select('core/block-editor');
			const copy = getBlockOrder()[1];

			return window.wp.data.dispatch('core/block-editor').replaceBlocks(
				copy,
				getBlocks(copy).map((block) =>
					window.wp.blocks.cloneBlock(block)
				)
			);
		});

		const [synced, detached] = await getSettledIds(page);

		expect(synced).toEqual(STORED);
		expect(detached.blockId).not.toBe(STORED.blockId);
		expect(detached.queryId).not.toBe(STORED.queryId);
	});

	test('opening the original of a synced pattern keeps its ids', async ({
		page,
		editor,
		requestUtils,
	}) => {
		const { id } = await createPatternViaAPI({
			requestUtils,
			title: 'Synced gallery',
			content: GALLERY,
		});

		await editor.setContent(`<!-- wp:block {"ref":${id}} /-->`);
		await expect(editor.canvas.locator(LOOP)).toHaveCount(1);

		await editor.selectBlocks(
			editor.canvas.locator('[data-type="core/block"]')
		);
		await page
			.getByRole('button', { name: 'Edit original' })
			.first()
			.click();
		await expect
			.poll(() =>
				page.evaluate(() =>
					window.wp.data.select('core/editor').getCurrentPostType()
				)
			)
			.toBe('wp_block');
		await expect(editor.canvas.locator(LOOP)).toHaveCount(1);

		expect(await getSettledIds(page)).toEqual([STORED]);
	});

	test('two copies of a template part share ids, and a block duplicated inside takes new ones', async ({
		page,
		editor,
		requestUtils,
	}) => {
		const { slug, theme } = await requestUtils.rest({
			path: '/wp/v2/template-parts',
			method: 'POST',
			data: { slug: 'gallery-part', title: 'Gallery', content: GALLERY },
		});
		const part = `<!-- wp:template-part {"slug":"${slug}","theme":"${theme}"} /-->`;

		// The theme is optional, both name the same part.
		await editor.setContent(
			`${part}<!-- wp:template-part {"slug":"${slug}"} /-->`
		);
		await expect(editor.canvas.locator(LOOP)).toHaveCount(2);

		expect(await getSettledIds(page)).toEqual([STORED, STORED]);

		// The editor opens a template part for its text only, until it is told
		// to edit the whole of it.
		await page.evaluate(() =>
			window.wp.data
				.dispatch('core/block-editor')
				.updateSettings({ disableContentOnlyForTemplateParts: true })
		);
		// In the second copy, which did not take the stored ids first.
		await duplicateGallery(page, 1);
		await expect(editor.canvas.locator(LOOP)).toHaveCount(4);

		const ids = await getSettledIds(page);

		expect(ids[0]).toEqual(STORED);
		expect(ids[1].blockId).not.toBe(STORED.blockId);
		expect(ids[1].queryId).not.toBe(STORED.queryId);
		expect(ids.slice(2)).toEqual(ids.slice(0, 2));
	});

	test('a duplicated and a pasted gallery take ids of their own', async ({
		page,
		pageUtils,
		editor,
	}) => {
		await editor.setContent(GALLERY);

		await duplicateGallery(page, 0);
		await expect(editor.canvas.locator(LOOP)).toHaveCount(2);

		await editor.selectBlocks(editor.canvas.locator(LOOP).first());
		await pageUtils.pressKeys('primary+c');
		await editor.insertBlock({ name: 'core/paragraph' });
		await pageUtils.pressKeys('primary+v');
		await expect(editor.canvas.locator(LOOP)).toHaveCount(3);

		const ids = await getSettledIds(page);

		expect(ids[0]).toEqual(STORED);
		expect(new Set(ids.map(({ blockId }) => blockId)).size).toBe(3);
		expect(new Set(ids.map(({ queryId }) => queryId)).size).toBe(3);
	});
});
