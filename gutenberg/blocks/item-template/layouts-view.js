import { store } from '@wordpress/interactivity';

import { connectLayout, LAYOUT_STORE } from './_connect-layout';
import { JUSTIFIED_PAINT } from './_justified-paint-state';
import { getJustifiedOptions, startJustified, startMasonry } from './layouts';

/**
 * Take over the gallery that laid the list out while the page was parsed.
 *
 * Its rows were in the markup the Interactivity API hydrated from, so a region
 * swap, also one another loop asked for, writes over them. The list's own style
 * is always part of that, and the gallery alone does not put its rows back when
 * the pictures stayed the same.
 *
 * @param {HTMLElement} list    - item template list.
 * @param {Object}      gallery - the running gallery.
 * @return {Object} the gallery, with `refresh()` and `destroy()`.
 */
function adoptJustified(list, gallery) {
	const observer = new window.MutationObserver(() => gallery.refresh());

	observer.observe(list, { attributeFilter: ['style'] });

	return {
		refresh: gallery.refresh,
		destroy() {
			observer.disconnect();
			gallery.destroy();
		},
	};
}

store(LAYOUT_STORE, {
	callbacks: {
		initLayout: connectLayout,
		startRowsOrLanes(list) {
			if ('justified' !== list.dataset.vpLayout) {
				return { destroy: startMasonry(list) };
			}

			const painted = list[JUSTIFIED_PAINT];

			// Kept, empty, so that the inline script leaves the list alone.
			list[JUSTIFIED_PAINT] = null;

			return painted
				? adoptJustified(list, painted)
				: startJustified(list, getJustifiedOptions(list));
		},
	},
});
