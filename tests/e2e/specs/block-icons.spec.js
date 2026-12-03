/**
 * WordPress dependencies
 */
import { expect, test } from '@wordpress/e2e-test-utils-playwright';

/**
 * Internal dependencies
 */
import { getPluginSlug } from '../utils/plugin-slug';

test.describe('Block icons', () => {
	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());
	});

	// The editor keeps hidden copies of a block icon, such as the drag chip.
	// When the copies share gradient ids, `url(#id)` in every copy resolves to
	// the first one, and a gradient inside a hidden copy paints nothing.
	test('each icon copy references its own gradient', async ({
		admin,
		page,
	}) => {
		await admin.createNewPost();

		const foreignReferences = await page.evaluate(() => {
			const { createElement, createRoot, flushSync } = window.wp.element;
			const iconBlocks = window.wp.blocks
				.getBlockTypes()
				.filter(({ name }) => name.startsWith('visual-portfolio/'));
			const host = document.createElement('div');
			document.body.append(host);

			const root = createRoot(host);

			flushSync(() =>
				root.render(
					iconBlocks.map(({ name, icon }) =>
						createElement(
							'div',
							{ key: name, 'data-block': name },
							createElement('div', { hidden: true }, icon.src),
							createElement('div', null, icon.src)
						)
					)
				)
			);

			const result = [];

			host.querySelectorAll('svg').forEach((svg) => {
				svg.querySelectorAll(
					'[fill^="url(#"], [mask^="url(#"]'
				).forEach((element) => {
					const reference = ['fill', 'mask']
						.map((name) => element.getAttribute(name))
						.find((value) => value?.startsWith('url(#'));
					const target = document.getElementById(
						reference.slice(5, -1)
					);

					if (!svg.contains(target)) {
						result.push(
							`${svg.closest('[data-block]').dataset.block} ${reference}`
						);
					}
				});
			});

			return {
				checked: host.querySelectorAll('[fill^="url(#"]').length,
				result,
			};
		});

		expect(foreignReferences.checked).toBeGreaterThan(0);
		expect(foreignReferences.result).toEqual([]);
	});

	// The editor repaints a block icon in the row's text color when the row is
	// highlighted, selected or dark: white in Transform to and List View, dark
	// in the toolbar. A shape painted in a fixed color then lands on a shape
	// repainted to the same color, as the white V did on the white circle.
	test('each icon paints only in the current color', async ({
		admin,
		page,
	}) => {
		await admin.createNewPost();

		const fixedPaint = await page.evaluate(() => {
			const { createElement, createRoot, flushSync } = window.wp.element;
			const sentinel = 'rgb(1, 2, 3)';
			const icons = window.wp.blocks
				.getBlockTypes()
				.filter(({ name }) => name.startsWith('visual-portfolio/'))
				.map(({ name, icon }) => [name, icon.src]);
			const collection = window.wp.data
				.select('core/blocks')
				.getCollections()['visual-portfolio'];

			icons.push(['collection', collection.icon.src || collection.icon]);

			const host = document.createElement('div');
			host.style.color = sentinel;
			document.body.append(host);

			flushSync(() =>
				createRoot(host).render(
					icons.map(([name, src]) =>
						createElement(
							'span',
							{
								key: name,
								'data-icon': name,
								className: 'block-editor-block-icon has-colors',
							},
							src
						)
					)
				)
			);

			const allowed = ['none', 'rgba(0, 0, 0, 0)', sentinel];
			const result = [];

			host.querySelectorAll(
				'svg :is(path, rect, circle, ellipse, polygon, polyline, line)'
			).forEach((shape) => {
				if (shape.closest('mask, clipPath, defs')) {
					return;
				}

				const { fill, stroke } = window.getComputedStyle(shape);

				[fill, stroke].forEach((paint) => {
					if (!allowed.includes(paint)) {
						result.push(
							`${shape.closest('[data-icon]').dataset.icon} ${shape.tagName} ${paint}`
						);
					}
				});
			});

			return {
				checked: host.querySelectorAll('svg').length,
				result,
			};
		});

		expect(fixedPaint.checked).toBeGreaterThan(1);
		expect(fixedPaint.result).toEqual([]);
	});
});
