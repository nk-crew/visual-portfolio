import { store } from '@wordpress/interactivity';
import { connectLayout, LAYOUT_STORE } from './_connect-layout';
import { JUSTIFIED_PAINT } from './_justified-paint-state';
import { getJustifiedOptions, startJustified, startMasonry } from './layouts';

store(LAYOUT_STORE, {
	callbacks: {
		initLayout: connectLayout,
		startRowsOrLanes(list) {
			if ('justified' !== list.dataset.vpLayout) {
				return { destroy: startMasonry(list) };
			}

			const destroy =
				list[JUSTIFIED_PAINT] ??
				startJustified(list, getJustifiedOptions(list));
			delete list[JUSTIFIED_PAINT];
			return { destroy };
		},
	},
});
