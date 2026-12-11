import { getElement, store } from '@wordpress/interactivity';

export const LAYOUT_STORE = 'visual-portfolio/item-template';

export function connectLayout() {
	const { ref } = getElement();
	const { callbacks } = store(LAYOUT_STORE);
	let layout;

	const relayout = () => {
		const type = ref.dataset.vpLayout;

		// Started anew, a justified gallery would break every row again around
		// the items Load More appended. Kept, it breaks them from its last row.
		if ('justified' === type && layout?.refresh) {
			layout.refresh();
			return;
		}

		const showing =
			'carousel' === type ? layout?.getCurrentSlide?.() : undefined;
		layout?.destroy();
		layout = undefined;

		switch (type) {
			case 'carousel':
				layout = callbacks.startCarousel?.(ref, showing);
				break;
			case 'masonry':
			case 'justified':
				layout = callbacks.startRowsOrLanes?.(ref);
				break;
		}
	};

	relayout();
	ref.addEventListener('vp-relayout', relayout);

	return () => {
		ref.removeEventListener('vp-relayout', relayout);
		layout?.destroy();
	};
}
