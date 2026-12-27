import { store as blockEditorStore } from '@wordpress/block-editor';
import { store as coreStore } from '@wordpress/core-data';
import { useDispatch, useSelect } from '@wordpress/data';
import { useCallback, useEffect, useRef, useState } from '@wordpress/element';

import { getUsedCategories } from '../prepare-images';

function isSame(before, after) {
	return (
		before.length === after.length &&
		before.every((image, index) => image === after[index])
	);
}

/**
 * Changes to the gallery, each of them one step of the editor's undo, and the
 * way back through them.
 *
 * Undo and Redo are the editor's own. They are offered only for what happened
 * since the window opened, or they would take back edits that are out of sight
 * behind it, the block itself among them.
 *
 * @param {string} clientId - loop client id.
 * @return {Object} `{ imagesQuery, changeImages, change, canUndo, canRedo, undo, redo }`.
 */
export function useGalleryChanges(clientId) {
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
	const { undo, redo } = useDispatch(coreStore);
	const [steps, setSteps] = useState({ done: 0, undone: 0 });

	// The state of the gallery this window made or has seen. Null right after
	// an undo or a redo, whose result arrives with the next render.
	const known = useRef(imagesQuery);
	// The editor folds the images an import adds one after another into one
	// step. Those that land first join the step the import had before the
	// window opened.
	const isStepOpen = useRef(true);

	useEffect(() => {
		if (known.current === imagesQuery) {
			return;
		}

		const isOutside = null !== known.current;

		known.current = imagesQuery;

		if (isOutside && !isStepOpen.current) {
			isStepOpen.current = true;
			setSteps(({ done }) => ({ done: done + 1, undone: 0 }));
		}
	}, [imagesQuery]);

	const change = useCallback(
		(values) => {
			const next = {
				...getBlockAttributes(clientId).imagesQuery,
				...values,
			};

			// The editor folds changes that touch the same attribute one after
			// another into one step, and a single undo would take back a
			// category, a move and a removal together. Closing the step on both
			// sides keeps this change apart from its neighbors.
			closeStep();
			updateBlockAttributes(clientId, { imagesQuery: next });
			closeStep();

			known.current = next;
			isStepOpen.current = false;
			setSteps(({ done }) => ({ done: done + 1, undone: 0 }));
		},
		[clientId, closeStep, getBlockAttributes, updateBlockAttributes]
	);

	const changeImages = useCallback(
		(getImages) => {
			// Read from the store: an import can add images between renders.
			const images = getBlockAttributes(clientId).imagesQuery.images;
			const next = getImages(images);

			if (!isSame(images, next)) {
				// The settings panel writes the categories after the images, as
				// a step of its own. Written together, they are undone together.
				change({ images: next, categories: getUsedCategories(next) });
			}
		},
		[clientId, change, getBlockAttributes]
	);

	const step = (run, by) => () => {
		if (!(by < 0 ? steps.done : steps.undone)) {
			return;
		}

		known.current = null;
		isStepOpen.current = false;
		run();
		setSteps(({ done, undone }) => ({
			done: done + by,
			undone: undone - by,
		}));
	};

	return {
		imagesQuery,
		change,
		changeImages,
		canUndo: steps.done > 0,
		canRedo: steps.undone > 0,
		undo: step(undo, -1),
		redo: step(redo, 1),
	};
}
