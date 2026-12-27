import { speak } from '@wordpress/a11y';
import { store as blockEditorStore } from '@wordpress/block-editor';
import { useDispatch, useSelect } from '@wordpress/data';
import {
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import { getUsedCategories } from '../prepare-images';

function isSame(before, after) {
	return (
		before.length === after.length &&
		before.every((image, index) => image === after[index])
	);
}

/**
 * Changes to the gallery since the window opened, and the way back through them.
 *
 * The window has a history of its own. The editor's undo is one for the whole
 * page: it would take back edits out of sight behind the window, such as images
 * imported into another gallery, and it makes the blocks anew where the page is
 * shown inside its template, which closes the window. For the editor, every
 * change here is a step to undo later, an undo in the window included.
 *
 * An import adds its images in batches, and an undo between two of them would
 * lose one. So both wait for the end of it.
 *
 * @param {string}  clientId    - loop client id.
 * @param {boolean} isImporting - whether an import adds images right now.
 * @return {Object} `{ imagesQuery, changeImages, change, canUndo, canRedo, undo, redo }`.
 */
export function useGalleryChanges(clientId, isImporting) {
	const imagesQuery = useSelect(
		(select) =>
			select(blockEditorStore).getBlockAttributes(clientId)?.imagesQuery,
		[clientId]
	);
	const { getBlockAttributes } = useSelect(blockEditorStore);
	const {
		__unstableMarkLastChangeAsPersistent: closeStep,
		updateBlockAttributes,
	} = useDispatch(blockEditorStore);
	const [{ past, future }, setHistory] = useState({ past: [], future: [] });

	// The state the history has reached, and whether the window made it.
	const present = useRef({ query: imagesQuery, isOwn: true });

	const getQuery = useCallback(
		() => getBlockAttributes(clientId).imagesQuery,
		[clientId, getBlockAttributes]
	);

	const record = useCallback((query, isOwn) => {
		const last = present.current;

		present.current = { query, isOwn };

		// The batches of an import are one step.
		if (isOwn || last.isOwn) {
			setHistory((history) => ({
				past: [...history.past, last.query],
				future: [],
			}));
		}
	}, []);

	// Images an import added are a step too. The settings panel follows them with
	// a write of the categories in use, which is not.
	const catchUp = useCallback(() => {
		const query = getQuery();

		if (query.images === present.current.query.images) {
			present.current.query = query;
		} else {
			record(query, false);
		}
	}, [getQuery, record]);

	// Before the paint, as the end of an import also turns Undo on.
	useLayoutEffect(catchUp, [catchUp, imagesQuery]);

	// The editor folds changes that touch the same attribute one after another
	// into one step. Closing the step on both sides keeps this change apart from
	// its neighbors.
	const write = useCallback(
		(query) => {
			closeStep();
			updateBlockAttributes(clientId, { imagesQuery: query });
			closeStep();
		},
		[clientId, closeStep, updateBlockAttributes]
	);

	const change = useCallback(
		(values) => {
			catchUp();

			const query = { ...getQuery(), ...values };

			record(query, true);
			write(query);
		},
		[catchUp, getQuery, record, write]
	);

	const changeImages = useCallback(
		(getImages) => {
			// Read from the store: an import can add images between renders.
			const { images } = getQuery();
			const next = getImages(images);

			if (isSame(images, next)) {
				return false;
			}

			// The settings panel writes the categories after the images, as a
			// step of its own. Written together, they are undone together.
			change({ images: next, categories: getUsedCategories(next) });

			return true;
		},
		[change, getQuery]
	);

	const canUndo = past.length > 0 && !isImporting;
	const canRedo = future.length > 0 && !isImporting;

	const restore = (query, history) => {
		present.current = { query, isOwn: true };
		setHistory(history);
		write(query);
	};

	return {
		imagesQuery,
		change,
		changeImages,
		canUndo,
		canRedo,
		undo: () => {
			if (canUndo) {
				restore(past[past.length - 1], {
					past: past.slice(0, -1),
					future: [present.current.query, ...future],
				});
				speak(__('Change undone.', 'visual-portfolio'));
			}
		},
		redo: () => {
			if (canRedo) {
				restore(future[0], {
					past: [...past, present.current.query],
					future: future.slice(1),
				});
				speak(__('Change redone.', 'visual-portfolio'));
			}
		},
	};
}
