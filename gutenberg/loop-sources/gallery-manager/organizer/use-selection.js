import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';

import { getImageKey } from '../prepare-images';

export const FILTER_ALL = '';
export const FILTER_SELECTED = 'selected';
export const FILTER_NO_CATEGORY = 'none';

// Prefixed, as a category can be called "selected".
export const getCategoryFilter = (name) => `category:${name}`;

function isShown(image, filter) {
	const categories = image.categories || [];

	switch (filter) {
		case FILTER_ALL:
			return true;
		case FILTER_SELECTED:
			return false;
		case FILTER_NO_CATEGORY:
			return !categories.length;
		default:
			return categories.some(
				(name) => getCategoryFilter(name) === filter
			);
	}
}

/**
 * The selected images, and the ones on screen.
 *
 * A selected image stays on screen under any filter, so an action never changes
 * an image the user does not see. Keys of removed images are kept, which is how
 * undoing a removal brings the selection back with the images.
 *
 * @param {Array} images - gallery images.
 * @return {Object} selection.
 */
export function useSelection(images) {
	const [picked, setPicked] = useState(() => new Set());
	const [filter, setFilter] = useState(FILTER_ALL);
	// The image a Shift selection starts from, `{ key, isOn }`.
	const anchor = useRef(null);

	const selected = useMemo(
		() => new Set(images.map(getImageKey).filter((key) => picked.has(key))),
		[images, picked]
	);

	const visible = useMemo(
		() =>
			images.filter(
				(image) =>
					selected.has(getImageKey(image)) || isShown(image, filter)
			),
		[images, filter, selected]
	);

	// The last image of a category lost it, and the category went with it.
	useEffect(() => {
		if (
			![FILTER_ALL, FILTER_SELECTED, FILTER_NO_CATEGORY].includes(
				filter
			) &&
			!images.some((image) => isShown(image, filter))
		) {
			setFilter(FILTER_ALL);
		}
	}, [images, filter]);

	const select = useCallback((keys, isOn) => {
		setPicked((current) => {
			const next = new Set(current);

			keys.forEach((key) => {
				if (isOn) {
					next.add(key);
				} else {
					next.delete(key);
				}
			});

			return next;
		});
	}, []);

	return {
		selected,
		visible,
		filter,
		setFilter,
		anchor,
		select,
		replace: setPicked,
	};
}
