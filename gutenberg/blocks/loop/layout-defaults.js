/**
 * What a gallery starts with when its layout is picked, by its source.
 *
 * The layout carries the look; nothing about it is asked. A gallery of images
 * shows all of them on one page and opens a picture larger, the way a photo
 * gallery is read. Any other source keeps what the layout carries, and a
 * picture opens its item rather than a lightbox.
 */

import { cloneBlock } from '@wordpress/blocks';

const LOOP_NAME = 'visual-portfolio/loop';
const PAGINATION_NAME = 'visual-portfolio/loop-pagination';

// Blocks whose click action follows the source.
const CLICKABLE_NAMES = [
	'visual-portfolio/item-image',
	'visual-portfolio/item-cover',
];

/**
 * Set attributes of every item picture in a tree, and of a title that opens
 * the picture's lightbox.
 *
 * @param {Array}    blocks    - blocks to walk.
 * @param {Function} getValues - takes a picture's attributes, returns the ones to set.
 * @return {Array} blocks.
 */
function setPictures(blocks, getValues) {
	return blocks.map((block) => {
		const isLightboxTitle =
			'visual-portfolio/item-title' === block.name &&
			'popup' === block.attributes.clickAction;
		const attributes =
			CLICKABLE_NAMES.includes(block.name) || isLightboxTitle
				? { ...block.attributes, ...getValues(block.attributes) }
				: block.attributes;

		return {
			...block,
			attributes,
			innerBlocks: setPictures(block.innerBlocks || [], getValues),
		};
	});
}

/**
 * Set the click action of every item picture in a tree.
 *
 * @param {Array}    blocks    - blocks to walk.
 * @param {Function} getAction - takes the current click action, returns the new one.
 * @return {Array} blocks.
 */
function setClickAction(blocks, getAction) {
	return setPictures(blocks, ({ clickAction }) => ({
		clickAction: getAction(clickAction),
	}));
}

/**
 * A layout's blocks of its own, for one gallery.
 *
 * The editor parses a pattern once and hands out the same blocks on every
 * pick, so two galleries of one layout would share their block ids.
 *
 * @param {Array} blocks - inner blocks of the layout's loop.
 * @return {Array} blocks.
 */
function cloneBlocks(blocks) {
	return blocks.map((block) => cloneBlock(block));
}

/**
 * The blocks of a layout, ready for a gallery of this source.
 *
 * @param {Array}  blocks    - inner blocks of the layout's loop.
 * @param {string} queryType - content source of the loop.
 * @return {Array} blocks to insert.
 */
export function applyLayoutDefaults(blocks, queryType) {
	if ('images' === queryType) {
		return setClickAction(
			cloneBlocks(blocks).filter(({ name }) => PAGINATION_NAME !== name),
			() => 'popup'
		);
	}

	return setClickAction(cloneBlocks(blocks), (current) =>
		'popup' === current ? 'url' : current
	);
}

/**
 * The item pictures of a tree.
 *
 * @param {Array} blocks - blocks to walk.
 * @return {Object[]} attributes of each picture.
 */
function getPictures(blocks) {
	return blocks.flatMap((block) => [
		...(CLICKABLE_NAMES.includes(block.name) ? [block.attributes] : []),
		...getPictures(block.innerBlocks || []),
	]);
}

function getPagination(blocks) {
	return blocks.flatMap((block) => {
		if (PAGINATION_NAME === block.name) {
			return [block];
		}

		return LOOP_NAME === block.name
			? []
			: getPagination(block.innerBlocks || []);
	});
}

function withoutPagination(blocks) {
	return blocks
		.filter(({ name }) => PAGINATION_NAME !== name)
		.map((block) =>
			LOOP_NAME === block.name
				? block
				: {
						...block,
						innerBlocks: withoutPagination(block.innerBlocks || []),
					}
		);
}

/**
 * The blocks of a layout, for a gallery that already has its own.
 *
 * Only the design changes. The gallery keeps its pagination, or stays
 * without one, and its pictures keep opening what they opened, in the same
 * tab or a new one: the lightbox when any of them did. A gallery with no
 * pictures yet takes the click action of its source.
 *
 * @param {Array}  blocks    - inner blocks of the layout's loop.
 * @param {Array}  current   - inner blocks the gallery has now.
 * @param {string} queryType - content source of the loop.
 * @return {Array} blocks to insert.
 */
export function keepGallerySettings(blocks, current, queryType) {
	const kept = cloneBlocks([
		...withoutPagination(blocks),
		...getPagination(current),
	]);
	const pictures = getPictures(current);

	if (!pictures.length) {
		return setClickAction(kept, (action) => {
			if ('images' === queryType) {
				return 'popup';
			}

			return 'popup' === action ? 'url' : action;
		});
	}

	const {
		clickAction = 'none',
		linkTarget,
		rel,
	} = pictures.find((picture) => 'popup' === picture.clickAction) ||
	pictures[0];

	return setPictures(kept, () => ({ clickAction, linkTarget, rel }));
}

/**
 * The loop attributes that go with those blocks.
 *
 * @param {Object} attributes - loop attributes.
 * @return {Object} attributes to set.
 */
export function getLayoutAttributes(attributes) {
	if ('images' !== attributes.queryType) {
		return {};
	}

	// One page holds every image; the pagination is gone with it.
	return { baseQuery: { ...attributes.baseQuery, perPage: -1 } };
}
