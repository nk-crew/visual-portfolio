import { speak } from '@wordpress/a11y';
import { store as blockEditorStore } from '@wordpress/block-editor';
import { store as coreStore } from '@wordpress/core-data';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import { useCallback, useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import { getUsedCategories } from '../prepare-images';

function isSame(before, after) {
	return (
		before.length === after.length &&
		before.every((item, index) => item === after[index])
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
 * An import adds its images in batches, and an undo between two of them would
 * lose one. So both wait for the end of it.
 *
 * @param {string}  clientId    - loop client id.
 * @param {boolean} isImporting - whether an import adds images right now.
 * @return {Object} `{ imagesQuery, changeImages, change, canUndo, canRedo, undo, redo }`.
 */
export function useGalleryChanges(clientId, isImporting) {
	const registry = useRegistry();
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
	const hasRedo = useSelect((select) => select(coreStore).hasRedo(), []);
	const [steps, setSteps] = useState({ done: 0, undone: 0 });

	// Counted the way the editor makes them, as an import adds images to this
	// gallery or another one meanwhile, and its undo takes the steps in order.
	// What an undo or a redo brings back is not persistent.
	useEffect(() => {
		const { getBlocks, isLastBlockChangePersistent } =
			registry.select(blockEditorStore);
		// The blocks of the page do not hold those of a synced pattern.
		const getState = () => [
			getBlocks(),
			getBlockAttributes(clientId)?.imagesQuery,
		];
		let known = getState();

		return registry.subscribe(() => {
			const state = getState();

			if (!isSame(state, known) && isLastBlockChangePersistent()) {
				setSteps(({ done }) => ({ done: done + 1, undone: 0 }));
			}

			known = state;
		}, blockEditorStore);
	}, [clientId, getBlockAttributes, registry]);

	const change = useCallback(
		(values) => {
			// The editor folds changes that touch the same attribute one after
			// another into one step, and a single undo would take back a
			// category, a move and a removal together. Closing the step on both
			// sides keeps this change apart from its neighbors.
			closeStep();
			updateBlockAttributes(clientId, {
				imagesQuery: {
					...getBlockAttributes(clientId).imagesQuery,
					...values,
				},
			});
			closeStep();
		},
		[clientId, closeStep, getBlockAttributes, updateBlockAttributes]
	);

	const changeImages = useCallback(
		(getImages) => {
			// Read from the store: an import can add images between renders.
			const images = getBlockAttributes(clientId).imagesQuery.images;
			const next = getImages(images);

			if (isSame(images, next)) {
				return false;
			}

			// The settings panel writes the categories after the images, as a
			// step of its own. Written together, they are undone together.
			change({ images: next, categories: getUsedCategories(next) });

			return true;
		},
		[clientId, change, getBlockAttributes]
	);

	const canUndo = steps.done > 0 && !isImporting;
	// The editor drops what was undone once something else changes the post.
	const canRedo = steps.undone > 0 && hasRedo && !isImporting;

	const step = (run, by) => () => {
		if (!(by < 0 ? canUndo : canRedo)) {
			return;
		}

		run();
		speak(
			by < 0
				? __('Change undone.', 'visual-portfolio')
				: __('Change redone.', 'visual-portfolio')
		);
		setSteps(({ done, undone }) => ({
			done: done + by,
			undone: undone - by,
		}));
	};

	return {
		imagesQuery,
		change,
		changeImages,
		canUndo,
		canRedo,
		undo: step(undo, -1),
		redo: step(redo, 1),
	};
}
