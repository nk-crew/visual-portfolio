import { store } from '@wordpress/interactivity';

import { connectLayout, LAYOUT_STORE } from './_connect-layout';
import { getJustifiedOptions, startJustified, startMasonry } from './layouts';

store(LAYOUT_STORE, {
	callbacks: {
		initLayout: connectLayout,
		startRowsOrLanes(list) {
			return 'justified' === list.dataset.vpLayout
				? startJustified(list, getJustifiedOptions(list))
				: { destroy: startMasonry(list) };
		},
	},
});
