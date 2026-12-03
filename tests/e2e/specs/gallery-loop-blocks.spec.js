/**
 * Gallery Loop blocks: filter, sort and pagination.
 *
 * These blocks read the query from the loop context and resolve their links and
 * page counts on every request, so the assertions here deliberately check the
 * frontend markup rather than what the editor stored.
 */
import { expect, test } from '@wordpress/e2e-test-utils-playwright';

import { createRegularPosts } from '../utils/create-posts';
import { getLoopParamPattern } from '../utils/loop-query-params';
import { openPublishedPage } from '../utils/open-published-page';
import { getPluginSlug } from '../utils/plugin-slug';

const PER_PAGE = 3;
const POSTS_COUNT = 7;
const CATEGORIES = ['Loop Nature', 'Loop City'];

function isLoopItemsUrl(value) {
	const url = new URL(value);
	const route = url.searchParams.get('rest_route') ?? url.pathname;
	return route
		.replace(/\/$/, '')
		.endsWith('/visual-portfolio/v1/get_loop_items');
}

/**
 * Build a Gallery Loop block with the given pagination children.
 *
 * @param {Array} paginationBlocks - inner blocks of the pagination block.
 * @return {Object} block payload for `editor.insertBlock()`.
 */
function getLoopBlock(paginationBlocks) {
	return {
		name: 'visual-portfolio/loop',
		attributes: {
			queryType: 'posts',
			baseQuery: { perPage: PER_PAGE, maxPages: 1 },
			postsQuery: {
				source: 'post',
				order: 'desc',
				orderBy: 'post_date',
			},
		},
		innerBlocks: [
			{ name: 'visual-portfolio/loop-filter' },
			{
				name: 'visual-portfolio/item-template',
				innerBlocks: [
					{ name: 'visual-portfolio/item-image' },
					{ name: 'visual-portfolio/item-title' },
				],
			},
			{
				name: 'visual-portfolio/loop-pagination',
				innerBlocks: paginationBlocks,
			},
		],
	};
}

const PAGED_PAGINATION = [
	{ name: 'visual-portfolio/loop-pagination-previous' },
	{ name: 'visual-portfolio/loop-pagination-numbers' },
	{ name: 'visual-portfolio/loop-pagination-next' },
];

/**
 * Count the published posts the loop query will see.
 *
 * @param {Object} requestUtils - REST utils.
 * @return {Promise<number>} number of published posts.
 */
async function getPublishedPostCount(requestUtils) {
	const posts = await requestUtils.rest({
		path: '/wp/v2/posts',
		params: { per_page: 100, status: 'publish' },
	});

	return posts.length;
}

test.describe('Gallery Loop blocks', () => {
	// Resetting posts globally is `global-setup.js`'s job, so this spec works
	// with whatever else is published and cleans up only what it created.
	let createdPostIds = [];
	let totalPosts = 0;
	let expectedPages = 0;

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());

		createdPostIds = await createRegularPosts({
			requestUtils,
			count: POSTS_COUNT,
			categories: CATEGORIES,
		});

		totalPosts = await getPublishedPostCount(requestUtils);
		expectedPages = Math.ceil(totalPosts / PER_PAGE);
	});

	test.afterAll(async ({ requestUtils }) => {
		await requestUtils.deleteAllPages();

		await Promise.all(
			createdPostIds.map((id) =>
				requestUtils.rest({
					path: `/wp/v2/posts/${id}`,
					method: 'DELETE',
					params: { force: true },
				})
			)
		);
	});

	test('filter items are fetched when the loop is inserted', async ({
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - filter items',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));

		// The filter block asks the REST API for the terms behind the query, so a
		// freshly inserted loop must end up with more than just the "All" item.
		// Other posts on the site may contribute terms too, so this checks that
		// the categories are there rather than an exact total.
		await expect
			.poll(async () => getFilterItemLabels(await editor.getBlocks()), {
				timeout: 20000,
			})
			.toEqual(expect.arrayContaining(['All', ...CATEGORIES]));
	});

	test('editor previews share pending POSTs for the same query', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		const pageSizes = [2, 3];
		const requestedPageSizes = [];
		page.on('request', (request) => {
			if (request.method() === 'POST' && isLoopItemsUrl(request.url())) {
				requestedPageSizes.push(
					request.postDataJSON().baseQuery.perPage
				);
			}
		});

		await page.evaluate((sizes) => {
			const { blocks, data } = window.wp;
			data.dispatch('core/block-editor').insertBlocks(
				sizes.map((perPage) =>
					blocks.createBlock(
						'visual-portfolio/loop',
						{
							queryType: 'posts',
							baseQuery: { perPage },
							postsQuery: { source: 'post' },
						},
						[
							blocks.createBlock(
								'visual-portfolio/loop-query-total',
								{
									displayType: 'range-display',
								}
							),
							blocks.createBlock(
								'visual-portfolio/item-template',
								{},
								[
									blocks.createBlock(
										'visual-portfolio/item-title'
									),
								]
							),
						]
					)
				)
			);
		}, pageSizes);

		await expect(
			editor.canvas.locator('.vp-block-loop-query-total')
		).toHaveText(
			pageSizes.map((size) => `Displaying 1 – ${size} of ${totalPosts}`)
		);
		await expect(
			editor.canvas.locator(
				'.wp-block-visual-portfolio-item-template__item:visible'
			)
		).toHaveCount(5);
		expect(requestedPageSizes.sort()).toEqual(pageSizes);
	});

	test('a later refresh starts a fresh POST while the first refresh is pending', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		const first = Promise.withResolvers();
		let freshPosts = 0;
		await page.route(isLoopItemsUrl, async (route) => {
			const { fresh } = route.request().postDataJSON();
			if (!fresh) {
				return route.continue();
			}

			const count = ++freshPosts;
			if (count === 1) {
				await first.promise;
			}

			return route.fulfill({
				json: {
					success: true,
					response: { items: [], found_items: count },
				},
			});
		});

		await editor.insertBlock({
			name: 'visual-portfolio/loop',
			attributes: {
				queryType: 'posts',
				baseQuery: { perPage: 3 },
				postsQuery: { source: 'post' },
			},
			innerBlocks: [{ name: 'visual-portfolio/loop-query-total' }],
		});

		const total = editor.canvas.locator('.vp-block-loop-query-total');
		await expect(total).toHaveText(`${totalPosts} items`);

		try {
			await page.evaluate(() =>
				window.wp.hooks.doAction('vpf.loopItems.refresh')
			);
			await expect.poll(() => freshPosts).toBe(1);
			await page.evaluate(() =>
				window.wp.hooks.doAction('vpf.loopItems.refresh')
			);
			await expect.poll(() => freshPosts).toBe(2);
			await expect(total).toHaveText('2 items');
		} finally {
			first.resolve();
		}
	});

	test('Twenty Twenty shares gallery defaults between the editor and the page', async ({
		admin,
		editor,
		page,
		requestUtils,
	}) => {
		await requestUtils.activateTheme('twentytwenty');

		try {
			await admin.createNewPost({
				title: 'Gallery Loop - shared styles',
				postType: 'page',
				showWelcomeGuide: false,
			});

			const loop = getLoopBlock(PAGED_PAGINATION);
			const [filter, template, pagination] = loop.innerBlocks;
			template.innerBlocks.push({
				name: 'visual-portfolio/item-description',
				attributes: {
					style: {
						typography: { fontSize: '23px', lineHeight: '1.6' },
						spacing: { margin: { top: '17px' } },
					},
				},
			});

			await editor.insertBlock({
				...loop,
				innerBlocks: [
					filter,
					{ name: 'visual-portfolio/loop-search' },
					{
						name: 'visual-portfolio/loop-sort',
						attributes: {
							labels: {
								'': 'Default sorting by original publication date and gallery order',
							},
						},
					},
					template,
					pagination,
				],
			});

			await editor.publishPost();
			const published = await page.evaluate(() =>
				window.wp.data.select('core/editor').getPermalink()
			);
			const frontend = await page.context().newPage();
			await frontend.goto(published);

			for (const surface of [frontend, editor.canvas]) {
				const item = surface
					.locator(
						'.wp-block-visual-portfolio-item-template__item:visible'
					)
					.first();
				const title = item.locator(
					'.wp-block-visual-portfolio-item-title'
				);
				const description = item.locator(
					'.wp-block-visual-portfolio-item-description'
				);
				const sort = surface.locator('.vp-block-loop-sort select');
				const activeFilter = surface.locator(
					'.vp-block-loop-filter-item.is-active'
				);
				const otherFilter = surface
					.locator('a.vp-block-loop-filter-item:not(.is-active)')
					.first();
				const currentPage = surface.locator(
					'.vp-block-loop-pagination-numbers .is-active'
				);

				await expect.soft(item).toHaveCSS('margin-inline-start', '0px');
				await expect.soft(title).toHaveCSS('margin-block-end', '0px');
				await expect.soft(description).toHaveCSS('font-size', '23px');
				await expect
					.soft(description)
					.toHaveCSS('line-height', '36.8px');
				await expect
					.soft(description)
					.toHaveCSS('margin-block-start', '17px');
				await expect
					.soft(activeFilter)
					.toHaveCSS('text-decoration-line', 'underline');
				await expect
					.soft(otherFilter)
					.toHaveCSS('text-decoration-line', 'none');
				await expect
					.soft(currentPage)
					.toHaveCSS('text-decoration-line', 'underline');
				await expect.soft(sort).toHaveCSS('border-radius', '4px');
				await expect.soft(sort).toHaveCSS('appearance', 'none');
			}

			await expect(
				editor.canvas.locator('.vp-block-loop-search__input')
			).toHaveCSS('border-radius', '4px');

			const submit = frontend.locator('.vp-block-loop-sort__submit');
			await expect(submit).toHaveAttribute('hidden', '');
			await expect(submit).toBeHidden();

			const sortGap = await frontend
				.locator('.vp-block-loop-sort')
				.evaluate((sort) => getComputedStyle(sort).marginBlockStart);
			expect(Number.parseFloat(sortGap)).toBeGreaterThan(0);
			await expect(
				frontend.locator('.wp-block-visual-portfolio-item-template')
			).toHaveCSS('margin-block-start', sortGap);

			await frontend.setViewportSize({ width: 375, height: 740 });
			const field = frontend.getByRole('combobox', {
				name: 'Sort items',
			});
			await field.focus();
			await expect.soft(field).toHaveCSS('outline-width', '2px');
			await expect.soft(field).toHaveCSS('transition-duration', '0s');
			expect(
				await field.evaluate(
					(select) =>
						select.offsetWidth <= select.closest('form').offsetWidth
				)
			).toBe(true);
			const nextPage = frontend.getByRole('link', {
				name: 'Page 2',
				exact: true,
			});
			await nextPage.focus();
			await expect.soft(nextPage).toHaveCSS('outline-width', '2px');
			await frontend.close();
		} finally {
			await requestUtils.activateTheme('empty-theme');
		}
	});

	test('category links point at the published page and filter its items', async ({
		page,
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - filtering',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));
		await editor.publishPost();

		const frontend = await openPublishedPage(page);
		const pageUrl = new URL(frontend.url());

		const items = frontend.locator('.vp-block-loop-filter-item');
		await expect(items.first()).toBeVisible();

		// "All" is rendered as a non-link span while it is the active item.
		await expect(
			frontend.locator('span.vp-block-loop-filter-item.is-active')
		).toHaveCount(1);

		// Only the categories are links while "All" is active.
		const categoryLink = frontend
			.locator('a.vp-block-loop-filter-item')
			.first();
		const href = await categoryLink.getAttribute('href');
		const label = (await categoryLink.innerText()).trim();

		// The URL is built at render time from the page being viewed, and posts
		// are filtered by `taxonomy:slug` under the parameter of this loop.
		expect(href).toContain(pageUrl.pathname);

		const filterParams = [...new URL(href, pageUrl).searchParams.entries()];

		expect(
			filterParams.filter(
				([name, value]) =>
					getLoopParamPattern('filter').test(name) &&
					value.startsWith('category:')
			)
		).toHaveLength(1);

		await categoryLink.click();

		// The filter markup is replaced with the one of the filtered page, where
		// the clicked category became the active item.
		await expect(
			frontend.locator('span.vp-block-loop-filter-item.is-active')
		).toHaveText(label, { timeout: 15000 });
	});

	test('paged pagination walks the pages and hides its edge links', async ({
		page,
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - paged',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));
		await editor.publishPost();

		const frontend = await openPublishedPage(page);

		const numbers = frontend.locator(
			'.vp-block-loop-pagination-numbers > *'
		);

		await expect(numbers.first()).toBeVisible();
		await expect(numbers).toHaveCount(expectedPages);

		// No "previous" link on the first page.
		await expect(
			frontend.locator('.vp-block-loop-pagination-previous')
		).toHaveCount(0);

		await frontend.locator('.vp-block-loop-pagination-next').click();

		// The pagination markup is replaced with the one of the loaded page.
		await expect(
			frontend.locator('.vp-block-loop-pagination-previous')
		).toHaveCount(1);

		// Walk to the last page - "next" must be gone there.
		for (let i = 2; i < expectedPages; i++) {
			await frontend.locator('.vp-block-loop-pagination-next').click();
			await expect(
				frontend.locator('.vp-block-loop-pagination-numbers .is-active')
			).toHaveText(String(i + 1));
		}

		await expect(
			frontend.locator('.vp-block-loop-pagination-next')
		).toHaveCount(0);

		// The Next that was followed is gone, and the focus went on to the
		// items that arrived rather than back to the page.
		await expect
			.poll(() =>
				frontend.evaluate(() =>
					document
						.querySelector(
							'ul.wp-block-visual-portfolio-item-template'
						)
						?.contains(document.activeElement)
				)
			)
			.toBe(true);
	});

	test('load more disappears once the last page is loaded', async ({
		page,
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - load more',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(
			getLoopBlock([{ name: 'visual-portfolio/loop-pagination-trigger' }])
		);
		await editor.publishPost();

		const frontend = await openPublishedPage(page);

		const loadMore = frontend.locator('.vp-block-loop-pagination-trigger');
		const items = frontend.locator(
			'.wp-block-visual-portfolio-item-template__item'
		);

		await expect(loadMore).toHaveCount(1);
		await expect(items).toHaveCount(PER_PAGE);

		for (let i = 1; i <= expectedPages - 1; i++) {
			// The last page is asked for from the keyboard. The trigger goes
			// with it, and the focus it held must land somewhere useful.
			if (i === expectedPages - 1) {
				await loadMore.focus();
				await frontend.keyboard.press('Enter');
			} else {
				await loadMore.click();
			}

			await expect(items).toHaveCount(
				Math.min(totalPosts, PER_PAGE * (i + 1))
			);
		}

		// Everything is loaded, so there is nothing left to click.
		await expect(loadMore).toHaveCount(0);

		// The items hold no link, so the first of those that arrived last takes
		// the focus itself.
		await expect(items.nth(PER_PAGE * (expectedPages - 1))).toBeFocused();
	});

	test('query total follows Load More and a filter', async ({
		page,
		admin,
		editor,
		requestUtils,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - query total',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		const loop = getLoopBlock([
			{ name: 'visual-portfolio/loop-pagination-trigger' },
		]);

		loop.innerBlocks.splice(
			1,
			0,
			{ name: 'visual-portfolio/loop-query-total' },
			{
				name: 'visual-portfolio/loop-query-total',
				attributes: { displayType: 'range-display' },
			}
		);

		await editor.insertBlock(loop);

		const total = await getPublishedPostCount(requestUtils);

		// The editor counts the query itself, instead of a sample, so what it
		// shows is what the page shows.
		await expect(
			editor.canvas.locator('.vp-block-loop-query-total')
		).toHaveText([
			`${total} items`,
			`Displaying 1 – ${PER_PAGE} of ${total}`,
		]);

		await editor.publishPost();

		const [nature] = await requestUtils.rest({
			path: '/wp/v2/categories',
			params: { slug: 'loop-nature' },
		});

		const frontend = await openPublishedPage(page);
		const totals = frontend.locator('.vp-block-loop-query-total');

		await expect(totals).toHaveText([
			`${total} items`,
			`Displaying 1 – ${PER_PAGE} of ${total}`,
		]);

		await frontend.locator('.vp-block-loop-pagination-trigger').click();

		await expect(totals).toHaveText([
			`${total} items`,
			`Displaying 1 – ${2 * PER_PAGE} of ${total}`,
		]);

		await frontend
			.locator('a.vp-block-loop-filter-item', { hasText: 'Loop Nature' })
			.click();

		await expect(totals).toHaveText(
			[
				`${nature.count} items`,
				`Displaying 1 – ${Math.min(PER_PAGE, nature.count)} of ${nature.count}`,
			],
			{ timeout: 15000 }
		);
	});

	test('page count follows the content without re-saving the page', async ({
		page,
		admin,
		editor,
		requestUtils,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - stale max pages',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));
		await editor.publishPost();

		const frontend = await openPublishedPage(page);
		const publishedUrl = frontend.url();

		const numbers = frontend.locator(
			'.vp-block-loop-pagination-numbers > *'
		);
		await expect(numbers).toHaveCount(expectedPages);

		// Publishing more posts must add a page, even though the page itself was
		// not touched - the count is calculated per request, not stored.
		const extraIds = await createRegularPosts({
			requestUtils,
			count: PER_PAGE,
		});
		createdPostIds = createdPostIds.concat(extraIds);

		await frontend.goto(publishedUrl);

		await expect(numbers).toHaveCount(expectedPages + 1);
	});

	test('an inserted image takes the size its gallery wants', async ({
		admin,
		editor,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - image size default',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));

		// Three columns is the default of the item template. The size is
		// written once the preview of the items has mounted the image block.
		await expect
			.poll(async () => getItemImageSize(await editor.getBlocks()))
			.toBe('vp_lg');
	});

	test('a control the source leaves out says so in the inspector', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - unsupported controls',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		const cases = [
			{
				queryType: 'taxonomies',
				control: 'visual-portfolio/loop-sort',
				note: 'Sorting is not available for this source, so the page shows no sort control.',
			},
			{
				queryType: 'social-stream',
				control: 'visual-portfolio/loop-filter',
				note: 'Filtering is not available for this source, so the page shows no filter.',
			},
		];

		for (const { queryType, control, note } of cases) {
			await editor.insertBlock({
				name: 'visual-portfolio/loop',
				attributes: {
					queryType,
					baseQuery: { perPage: PER_PAGE, maxPages: 1 },
				},
				innerBlocks: [
					{ name: control },
					{
						name: 'visual-portfolio/item-template',
						innerBlocks: [{ name: 'visual-portfolio/item-title' }],
					},
				],
			});

			await editor.selectBlocks(
				editor.canvas.locator(`[data-type="${control}"]`).last()
			);
			await editor.openDocumentSettingsSidebar();

			// A filter opens on its List tab, and the note is in Settings.
			const settingsTab = page.getByRole('tab', { name: 'Settings' });

			if (await settingsTab.count()) {
				await settingsTab.click();
			}

			await expect(page.getByText(note, { exact: true })).toBeVisible();
		}

		// A source that supports the control says nothing.
		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));
		await editor.selectBlocks(
			editor.canvas
				.locator('[data-type="visual-portfolio/loop-filter"]')
				.last()
		);

		await expect(page.getByText(cases[1].note)).toBeHidden();
	});

	test('the Filters panel offers authors, formats and sticky posts', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - core filters',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));
		await editor.selectBlocks(
			editor.canvas.locator('[data-type="visual-portfolio/loop"]')
		);
		await editor.openDocumentSettingsSidebar();

		const filters = page.locator('.components-tools-panel', {
			has: page.getByRole('heading', { name: 'Filters' }),
		});
		// The panel menu names an item it would show as `Show {label}`, and
		// as `{label}, show` from WordPress 7.2.
		const menuItem = (label) =>
			page.getByRole('menuitemcheckbox', {
				name: new RegExp(`^(Show ${label}|${label}, show)$`),
			});

		await filters.getByRole('button', { name: /options/i }).click();

		for (const name of ['Authors', 'Formats', 'Sticky posts']) {
			await expect(menuItem(name)).toBeVisible();
		}

		await menuItem('Sticky posts').click();
		await page.keyboard.press('Escape');
		await filters
			.getByRole('combobox', { name: 'Sticky posts' })
			.selectOption('exclude');

		const [loop] = await editor.getBlocks();

		expect(loop.attributes.postsQuery.sticky).toBe('exclude');

		// Pages are never sticky and take no format.
		await page
			.locator('.components-tools-panel', {
				has: page.getByRole('heading', { name: 'Settings' }),
			})
			.getByRole('combobox', { name: 'Source' })
			.selectOption('page');

		await expect(
			filters.getByRole('combobox', { name: 'Sticky posts' })
		).toHaveCount(0);

		await filters.getByRole('button', { name: /options/i }).click();

		await expect(menuItem('Authors')).toBeVisible();
		await expect(menuItem('Formats')).toHaveCount(0);
		await expect(menuItem('Sticky posts')).toHaveCount(0);

		const [pageLoop] = await editor.getBlocks();

		expect(pageLoop.attributes.postsQuery.sticky).toBe('');
	});

	test('a post types set offers sticky posts while it includes posts', async ({
		admin,
		editor,
		page,
	}) => {
		await admin.createNewPost({
			title: 'Gallery Loop - sticky posts of a set',
			postType: 'page',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});

		await editor.insertBlock(getLoopBlock(PAGED_PAGINATION));
		await editor.selectBlocks(
			editor.canvas.locator('[data-type="visual-portfolio/loop"]')
		);
		await editor.openDocumentSettingsSidebar();

		const settings = page.locator('.components-tools-panel', {
			has: page.getByRole('heading', { name: 'Settings' }),
		});
		const filters = page.locator('.components-tools-panel', {
			has: page.getByRole('heading', { name: 'Filters' }),
		});
		const sticky = filters.getByRole('combobox', { name: 'Sticky posts' });
		// The panel menu names an item it would show as `Show {label}`, and
		// as `{label}, show` from WordPress 7.2.
		const stickyMenuItem = page.getByRole('menuitemcheckbox', {
			name: /^(Show Sticky posts|Sticky posts, show)$/,
		});

		await filters.getByRole('button', { name: /options/i }).click();
		await stickyMenuItem.click();
		await page.keyboard.press('Escape');
		await sticky.selectOption('exclude');

		// A new set holds posts alone, so the choice stays.
		await settings
			.getByRole('combobox', { name: 'Source' })
			.selectOption('post_types_set');
		await settings
			.getByRole('checkbox', { name: 'Page', exact: true })
			.check();

		await expect(sticky).toHaveValue('exclude');

		let [loop] = await editor.getBlocks();

		expect(loop.attributes.postsQuery.sticky).toBe('exclude');

		// Without posts nothing in the set is ever pinned.
		await settings
			.getByRole('checkbox', { name: 'Post', exact: true })
			.uncheck();

		await expect(sticky).toHaveCount(0);

		await filters.getByRole('button', { name: /options/i }).click();

		await expect(stickyMenuItem).toHaveCount(0);

		[loop] = await editor.getBlocks();

		expect(loop.attributes.postsQuery.sticky).toBe('');
	});
});

/**
 * The image size the item image of the inserted loop was given.
 *
 * @param {Array} blocks - editor blocks.
 * @return {string|undefined} size slug.
 */
function getItemImageSize(blocks) {
	const loop = blocks.find((block) => 'visual-portfolio/loop' === block.name);
	const template = loop?.innerBlocks?.find(
		(block) => 'visual-portfolio/item-template' === block.name
	);
	const image = template?.innerBlocks?.find(
		(block) => 'visual-portfolio/item-image' === block.name
	);

	return image?.attributes?.sizeSlug;
}

/**
 * Read the filter item labels inside the inserted loop block.
 *
 * @param {Array} blocks - editor blocks.
 * @return {string[]} filter item labels.
 */
function getFilterItemLabels(blocks) {
	const loop = blocks.find((block) => 'visual-portfolio/loop' === block.name);
	const filter = loop?.innerBlocks?.find(
		(block) => 'visual-portfolio/loop-filter' === block.name
	);

	return (filter?.innerBlocks ?? []).map((block) => block.attributes.text);
}
