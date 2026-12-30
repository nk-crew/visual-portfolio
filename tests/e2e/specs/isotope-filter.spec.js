/**
 * Isotope decides which items of a gallery to show from a filter: a selector or
 * a function. The plugin adds a script after it for selectors that hold `<`.
 *
 * The test loads the shipped Isotope with that script and compares each filter
 * with what Isotope shows on its own.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@wordpress/e2e-test-utils-playwright';

const read = (path) => readFileSync(join(__dirname, path), 'utf8');

const ISOTOPE = read(
	'../../../assets/vendor/isotope-layout/dist/isotope.pkgd.min.js'
);

// The script the plugin prints after the `isotope` handle.
const FILTER_SCRIPT = read('../../../classes/class-assets.php').match(
	/wp_add_inline_script\(\s*'isotope',\s*'([\s\S]*?)'\s*\);/
)[1];

test.describe('isotope filter', () => {
	test('shows the items a filter picks', async ({ page }) => {
		await page.goto('/');
		await page.addScriptTag({
			url: '/wp-includes/js/jquery/jquery.min.js',
		});
		await page.addScriptTag({ content: ISOTOPE });

		await page.evaluate(() => {
			document.body.insertAdjacentHTML(
				'beforeend',
				'<div class="iso-grid">' +
					'<div class="item i a">apple</div>' +
					'<div class="item i a">cherry</div>' +
					'<div class="item i">pear</div>' +
					'<div class="item i lt">x &lt; y</div>' +
					'</div>'
			);

			window.shown = (filter) => {
				const iso = new window.Isotope('.iso-grid', {
					itemSelector: '.item',
					layoutMode: 'fitRows',
					transitionDuration: 0,
					filter,
				});
				const texts = iso.filteredItems.map(
					(item) => item.element.textContent
				);
				iso.destroy();
				return texts;
			};
		});

		const run = () =>
			page.evaluate(() => {
				const { shown } = window;
				return {
					klass: shown('.a'),
					all: shown('*'),
					not: shown('.i:not(.a)'),
					first: shown('.i:first'),
					lt: shown('.i:lt(2)'),
					even: shown('.i:even'),
					eq: shown('.i:eq(1)'),
					attr: shown('[class!="item i a"]'),
					contains: shown(':contains(pear)'),
					byThis: shown(function () {
						return window.jQuery(this).hasClass('a');
					}),
					byElement: shown((i, el) => el.textContent === 'pear'),
				};
			});

		const expected = {
			klass: ['apple', 'cherry'],
			all: ['apple', 'cherry', 'pear', 'x < y'],
			not: ['pear', 'x < y'],
			first: ['apple'],
			lt: ['apple', 'cherry'],
			even: ['apple', 'pear'],
			eq: ['cherry'],
			attr: ['pear', 'x < y'],
			contains: ['pear'],
			byThis: ['apple', 'cherry'],
			byElement: ['pear'],
		};

		// Isotope on its own, then with the script of the plugin.
		expect(await run()).toEqual(expected);
		await page.addScriptTag({ content: FILTER_SCRIPT });
		expect(await run()).toEqual(expected);

		const withSign = await page.evaluate(() => {
			const elements = document.querySelectorAll('*').length;
			const { jQuery: $, shown } = window;
			const { parseHTML } = $;
			let parsed = 0;
			$.parseHTML = (...args) => {
				parsed += 1;
				return parseHTML(...args);
			};
			const result = {
				contains: shown(':contains("x < y")'),
				tag: shown('<b>pear</b>:first'),
			};
			$.parseHTML = parseHTML;
			return {
				...result,
				parsed,
				added: document.querySelectorAll('*').length - elements,
			};
		});

		expect(withSign).toEqual({
			contains: ['x < y'],
			tag: [],
			parsed: 0,
			added: 0,
		});
	});
});
