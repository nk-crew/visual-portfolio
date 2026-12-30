/**
 * A gallery picks the items it shows with Isotope. The plugin keeps the filter
 * a selector test on the element, so a filter that looks like markup is matched
 * and matches nothing, while every other selector and function filter keeps
 * Isotope's own behaviour for the themes and plugins that share the script.
 *
 * The test loads the shipped Isotope and the hardening the plugin prints after
 * it, so it fails if either changes in a way that drops a filter or stops
 * keeping a markup value out of the match.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@wordpress/e2e-test-utils-playwright';

const read = (path) => readFileSync(join(__dirname, path), 'utf8');

const ISOTOPE = read(
	'../../../assets/vendor/isotope-layout/dist/isotope.pkgd.min.js'
);

// The exact script the plugin enqueues after the `isotope` handle.
const HARDENING = read('../../../classes/class-assets.php').match(
	/wp_add_inline_script\(\s*'isotope',\s*'([\s\S]*?)'\s*\);/
)[1];

test.describe('isotope filter', () => {
	test('keeps every filter but a markup value', async ({ page }) => {
		await page.goto('/');
		await page.addScriptTag({
			url: '/wp-includes/js/jquery/jquery.min.js',
		});
		await page.addScriptTag({ content: ISOTOPE });
		await page.addScriptTag({ content: HARDENING });

		const result = await page.evaluate(() => {
			window.__xss = 0;

			document.body.insertAdjacentHTML(
				'beforeend',
				'<div class="iso-grid">' +
					'<div class="item i a">apple</div>' +
					'<div class="item i a">cherry</div>' +
					'<div class="item i">pear</div>' +
					'</div>'
			);

			const iso = new window.Isotope('.iso-grid', {
				itemSelector: '.item',
				layoutMode: 'fitRows',
				transitionDuration: 0,
			});

			const shown = (filter) => {
				const test = iso._getFilterTest(filter);
				return iso.items.filter((item) => !!test(item)).length;
			};

			const markup =
				'<img src=x onerror="window.__xss=(window.__xss||0)+1">:first';

			// A gallery lays out and filters the attacker's own element too.
			const attacker = document.createElement('div');
			attacker.className = 'iso-grid';
			attacker.innerHTML =
				'<div class="item">one</div><div class="item">two</div>';
			document.body.appendChild(attacker);
			new window.Isotope(attacker, {
				itemSelector: '.item',
				filter: markup,
				transitionDuration: 0,
			});

			return {
				klass: shown('.a'),
				all: shown('*'),
				not: shown('.i:not(.a)'),
				fnThis: shown(function () {
					return window.jQuery(this).hasClass('a');
				}),
				fnArgs: shown(function (i, el) {
					return (el || this).textContent.indexOf('pear') !== -1;
				}),
				contains: shown(':contains(pear)'),
				attr: shown('[class!="item i a"]'),
				markup: shown(markup),
				xss: window.__xss,
			};
		});

		expect(result).toEqual({
			klass: 2,
			all: 3,
			not: 1,
			fnThis: 2,
			fnArgs: 1,
			contains: 1,
			attr: 1,
			markup: 0,
			xss: 0,
		});
	});
});
