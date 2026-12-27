import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';

import { getEntryKey } from './changes';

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
 * an image the user does not see. Keys of removed images are kept until the
 * next selection, so undoing a removal selects them again.
 *
 * @param {Array} images - gallery images.
 * @return {Object} selection.
 */
export function useSelection(images) {
	const [picked, setPicked] = useState(() => new Set());
	const [filter, setFilter] = useState(FILTER_ALL);
	// Images that stay on screen whatever happens to them, while the pointer
	// goes over them. Null for none.
	const [held, setHeld] = useState(null);
	// The image a Shift selection starts from, whether it selects, and what was
	// selected before it: `{ key, isOn, base }`.
	const anchor = useRef(null);

	const selected = useMemo(
		() => new Set(images.map(getEntryKey).filter((key) => picked.has(key))),
		[images, picked]
	);

	const visible = useMemo(
		() =>
			images.filter((image) =>
				held
					? held.has(getEntryKey(image))
					: selected.has(getEntryKey(image)) || isShown(image, filter)
			),
		[images, filter, selected, held]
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

	const hold = useCallback(
		(isHeld) => setHeld(isHeld ? new Set(visible.map(getEntryKey)) : null),
		[visible]
	);

	const selectAll = useCallback(
		(isOn) => {
			anchor.current = null;
			setPicked(new Set(isOn ? visible.map(getEntryKey) : []));
		},
		[visible]
	);

	return {
		selected,
		visible,
		filter,
		setFilter,
		anchor,
		hold,
		selectAll,
		select: setPicked,
	};
}
