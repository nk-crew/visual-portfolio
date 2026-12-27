/**
 * Internal dependencies
 */
import { deleteAllSavedLayouts } from '../utils/delete-all-saved-layouts';
import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const LIBRARY = ['admin.php', 'page=vpf-saved-layouts'];

/**
 * Serialized Gallery Loop.
 *
 * @param {Object} attributes Loop attributes.
 * @param {Object} template   Item template attributes.
 * @return {string} Markup.
 */
function loopMarkup(attributes, template) {
	return `<!-- wp:visual-portfolio/loop ${JSON.stringify(attributes)} --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template ${JSON.stringify(template)} --><!-- wp:visual-portfolio/item-title /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->`;
}

test.describe('Saved Layouts library', () => {
	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());
	});

	test.beforeEach(async ({ requestUtils, admin, page }) => {
		await deleteAllSavedLayouts({ requestUtils });

		const layout = await requestUtils.rest({
			method: 'POST',
			path: '/wp/v2/vp_lists',
			data: {
				title: 'Library Masonry',
				status: 'publish',
				content: loopMarkup(
					{ queryType: 'images' },
					{ layoutType: 'masonry' }
				),
			},
		});

		await requestUtils.rest({
			method: 'POST',
			path: '/wp/v2/vp_lists',
			data: {
				title: 'Library Legacy',
				status: 'publish',
				content: '<!-- wp:visual-portfolio/saved-editor /-->',
			},
		});

		await requestUtils.rest({
			method: 'POST',
			path: '/wp/v2/pages',
			data: {
				title: 'Library usage page',
				status: 'publish',
				content: loopMarkup(
					{
						queryType: 'images',
						savedLayout: { id: layout.id, overrides: {} },
					},
					{}
				),
			},
		});

		// Start every test from the table view.
		await admin.visitAdminPage(...LIBRARY);
		await page.evaluate(() =>
			window.localStorage.setItem(
				'vpf-saved-layouts-view-v1',
				JSON.stringify({ type: 'table' })
			)
		);
		await admin.visitAdminPage(...LIBRARY);
	});

	test.afterAll(async ({ requestUtils }) => {
		await deleteAllSavedLayouts({ requestUtils });
	});

	test('the post type list opens the library', async ({ admin, page }) => {
		await admin.visitAdminPage('edit.php', 'post_type=vp_lists');

		await expect(page).toHaveURL(/page=vpf-saved-layouts/);
		await expect(
			page.getByRole('heading', { name: 'Saved Layouts', level: 1 })
		).toBeVisible();
	});

	test('lists layouts with their kind and usage', async ({ page }) => {
		const masonry = page.getByRole('row', { name: /Library Masonry/ });
		const legacy = page.getByRole('row', { name: /Library Legacy/ });

		await expect(
			masonry.getByRole('cell', { name: 'Media' })
		).toBeVisible();
		await expect(masonry).toContainText('Masonry');
		await expect(masonry).toContainText('1 page · 1 synced');
		await expect(legacy).toContainText('Legacy');
		await expect(legacy).toContainText('Not used yet');
	});

	test('carousel previews use the full gallery width', async ({
		admin,
		page,
		requestUtils,
	}) => {
		const images = [];
		for (const fixture of [
			'image-800x600.png',
			'image-1200x600.png',
			'image-600x600.png',
		]) {
			const { id } = await requestUtils.uploadMedia(
				getFixturePath(fixture)
			);
			images.push({ id });
		}

		const carousels = [
			['Centered Carousel', { carouselSnapAlign: 'center' }],
			[
				'Carousel with Container',
				{
					carouselContainer: 'custom',
					carouselContainerWidth: '650px',
				},
			],
		];
		for (const [title, options] of carousels) {
			await requestUtils.rest({
				method: 'POST',
				path: '/wp/v2/vp_lists',
				data: {
					title,
					status: 'publish',
					content: loopMarkup(
						{ queryType: 'images', imagesQuery: { images } },
						{
							layoutType: 'carousel',
							layoutColumnsMode: 'manual',
							layoutColumnCount: 3,
							...options,
						}
					).replace(
						'<!-- wp:visual-portfolio/item-title /-->',
						'<!-- wp:visual-portfolio/item-image {"aspectRatio":"4/3"} /-->'
					),
				},
			});
		}

		await page.evaluate(() =>
			window.localStorage.setItem(
				'vpf-saved-layouts-view-v1',
				JSON.stringify({ type: 'grid' })
			)
		);
		await admin.visitAdminPage(...LIBRARY);

		for (const [title] of carousels) {
			const card = page
				.locator('.dataviews-view-grid__card')
				.filter({ has: page.getByText(title, { exact: true }) });
			await card.scrollIntoViewIfNeeded();
			await expect(
				card.locator('.vpf-library-preview.is-ready')
			).toBeVisible();
			const carousel = card
				.frameLocator('.vpf-library-preview__frame')
				.locator('.vp-layout-carousel');
			await expect(carousel.locator('li')).toHaveCount(images.length);
			const edges = await carousel.evaluate((list) => {
				const { left, right } = list.getBoundingClientRect();
				return [
					Math.round(
						list.firstElementChild.getBoundingClientRect().left -
							left
					),
					Math.round(
						right -
							list.lastElementChild.getBoundingClientRect().right
					),
				];
			});
			expect.soft(edges, title).toEqual([0, 0]);
		}
	});

	test('previews a layout as a page renders it', async ({
		admin,
		page,
		requestUtils,
	}) => {
		const image = await requestUtils.uploadMedia(
			getFixturePath('image-800x600.png')
		);

		await requestUtils.rest({
			method: 'POST',
			path: '/wp/v2/vp_lists',
			data: {
				title: 'Library Photos',
				status: 'publish',
				content: loopMarkup(
					{
						queryType: 'images',
						imagesQuery: { images: [{ id: image.id }] },
					},
					{ layoutType: 'grid' }
				).replace(
					'<!-- wp:visual-portfolio/item-title /-->',
					'<!-- wp:visual-portfolio/item-image /-->'
				),
			},
		});

		// A table row is too small for a gallery, so it keeps the schematic.
		await admin.visitAdminPage(...LIBRARY);
		await expect(page.locator('.vpf-library-preview__frame')).toHaveCount(
			0
		);

		await page.evaluate(() =>
			window.localStorage.setItem(
				'vpf-saved-layouts-view-v1',
				JSON.stringify({ type: 'grid' })
			)
		);
		await admin.visitAdminPage(...LIBRARY);

		const card = page
			.locator('.dataviews-view-grid__card')
			.filter({ hasText: 'Library Photos' });
		const frame = card.locator('.vpf-library-preview__frame');

		await expect(
			card.locator('.vpf-library-preview.is-ready')
		).toBeVisible();
		await expect(
			card
				.frameLocator('.vpf-library-preview__frame')
				.locator('.wp-block-visual-portfolio-item-template__item img')
		).toHaveCount(1);

		// Select all and the bulk actions sit in the row of the search.
		const selectAll = page.getByRole('checkbox', { name: 'Select all' });
		const middle = async (locator) => {
			const box = await locator.boundingBox();

			return box.y + box.height / 2;
		};

		await selectAll.check();
		await expect(page.getByText('3 items selected')).toBeVisible();
		expect(
			Math.abs(
				(await middle(page.getByRole('searchbox'))) -
					(await middle(
						page.getByRole('button', { name: 'Move to trash' })
					))
			)
		).toBeLessThan(4);
		await page.getByRole('checkbox', { name: 'Deselect all' }).uncheck();

		// A layout with no items keeps the schematic.
		await expect(
			page
				.locator('.dataviews-view-grid__card')
				.filter({ hasText: 'Library Masonry' })
				.locator('.vpf-library-preview.is-empty')
		).toBeVisible();

		// The preview URL is the user's own.
		const url = new URL(await frame.getAttribute('src'));

		url.searchParams.set('_wpnonce', 'invalid');

		expect((await page.request.get(url.href)).status()).toBe(403);
	});

	test('the view options check the properties shown', async ({ page }) => {
		await page.getByRole('button', { name: 'View options' }).click();

		// A filled check is the stroke of the icon drawn as a wedge.
		const fills = await page
			.locator('.components-popover [role="listitem"] svg[stroke] path')
			.evaluateAll((paths) =>
				paths.map((path) => window.getComputedStyle(path).fill)
			);

		expect(fills.length).toBeGreaterThan(0);
		expect(new Set(fills)).toEqual(new Set(['none']));
	});

	test('duplicates a layout', async ({ page }) => {
		await page
			.getByRole('row', { name: /Library Masonry/ })
			.getByRole('button', { name: 'Actions' })
			.click();
		await page.getByRole('menuitem', { name: 'Duplicate' }).click();

		await expect(
			page.getByRole('row', { name: /Library Masonry \(copy\)/ })
		).toBeVisible();
	});

	test('names the layouts an import could not create', async ({ page }) => {
		const importLayouts = (name, layouts) =>
			page.locator('input[type="file"][accept*="json"]').setInputFiles({
				name,
				mimeType: 'application/json',
				buffer: Buffer.from(
					JSON.stringify({
						type: 'visual-portfolio/saved-layouts',
						version: 1,
						layouts,
					})
				),
			});
		const notices = page.getByTestId('snackbar');

		await importLayouts('partial.json', [
			null,
			{
				title: 'Library Imported',
				content: loopMarkup(
					{
						queryType: 'images',
						imagesQuery: { images: [{ id: 999999 }] },
					},
					{ layoutType: 'grid' }
				),
			},
		]);
		await page
			.getByRole('dialog', { name: 'Import without 1 image?' })
			.getByRole('button', { name: 'Import settings' })
			.click();

		await expect(
			notices.filter({ hasText: '1 layout was not imported:' })
		).toContainText(
			'“(no title)” from partial.json: The file has no data for this layout.'
		);
		await expect(
			notices.filter({ hasText: '1 layout imported.' })
		).toContainText('1 image is not on this site and was left out.');
		await expect(
			page.getByRole('row', { name: /Library Imported/ })
		).toBeVisible();

		await importLayouts('none.json', [null, null]);

		// The report of the last import replaces the one before, and stays
		// until it is dismissed.
		const report = notices.filter({
			hasText: '2 layouts were not imported:',
		});

		await expect(report).toContainText('from none.json');
		await expect(
			notices.filter({ hasText: '1 layout was not imported:' })
		).toHaveCount(0);
		await report
			.getByRole('button', { name: 'Dismiss this notice' })
			.click();
		await expect(report).toHaveCount(0);
	});

	test('checks incomplete usage again before deleting a layout', async ({
		page,
	}) => {
		let requests = 0;
		await page.route(
			/saved-layouts.*usage/,
			(route) => {
				requests++;
				if (requests === 2) {
					return route.fulfill({ status: 503 });
				}
				return route.fulfill({
					json: {
						ready: false,
						total: 1,
						items: [{ id: 1, title: 'Known page', inserted: true }],
					},
				});
			},
			{ times: 2 }
		);
		await page
			.getByRole('row', { name: /Library Legacy/ })
			.getByRole('button', { name: 'Actions' })
			.click();
		await page.getByRole('menuitem', { name: /Move to trash/ }).click();

		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('Still counting pages.');
		const retry = dialog.getByRole('button', { name: 'Check again' });
		await retry.press('Enter');
		await expect(dialog).toContainText('Could not check');
		await expect(dialog).toContainText('Known page');
		await expect(retry).toBeFocused();
		await retry.click();
		await expect(dialog).toContainText('No pages found.');
		await expect(dialog).toContainText(
			'Shortcodes stored in page builder settings may be missing.'
		);
	});

	test('names the pages before trashing, then restores from the trash', async ({
		page,
	}) => {
		await page
			.getByRole('row', { name: /Library Masonry/ })
			.getByRole('button', { name: 'Actions' })
			.click();
		await page.getByRole('menuitem', { name: /Move to trash/ }).click();

		const dialog = page.getByRole('dialog');

		await expect(dialog).toContainText('Library usage page');
		await expect(dialog).toContainText(
			'Synced galleries keep following it until it is deleted for good.'
		);
		await dialog.getByRole('button', { name: 'Move to trash' }).click();

		await expect(
			page.getByRole('row', { name: /Library Masonry/ })
		).toHaveCount(0);

		await page.getByRole('link', { name: 'Trash 1' }).click();
		await expect(page).toHaveURL(/status=trash/);

		const trashed = page.getByRole('row', { name: /Library Masonry/ });

		await expect(trashed).toBeVisible();
		await trashed.getByRole('button', { name: 'Restore' }).click();
		await expect(trashed).toHaveCount(0);
	});
});
