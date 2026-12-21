import {
	cloneBlock,
	createBlock,
	createBlocksFromInnerBlocksTemplate,
	getBlockVariations,
} from '@wordpress/blocks';
import isShallowEqual from '@wordpress/is-shallow-equal';

const LOOP = 'visual-portfolio/loop';
const GROUP = 'core/group';
const SIDE_LAYOUT = { type: 'flex', flexWrap: 'wrap' };
export const ITEM_TEMPLATE = 'visual-portfolio/item-template';
const PAGINATION = 'visual-portfolio/loop-pagination';
const TRIGGER = 'visual-portfolio/loop-pagination-trigger';
const END = 'visual-portfolio/loop-pagination-end';
const PAGE_CONTROLS = [
	'visual-portfolio/loop-pagination-previous',
	'visual-portfolio/loop-pagination-numbers',
	'visual-portfolio/loop-pagination-next',
];

// The blocks a click on an item is set on, when the panel sets it: the picture.
const PICTURES = ['visual-portfolio/item-image', 'visual-portfolio/item-cover'];

/**
 * Blocks of a loop that pass a test, at any depth, leaving out the blocks of a
 * loop nested inside it.
 *
 * @param {Array}    blocks - inner blocks of the loop.
 * @param {Function} test   - block test.
 * @param {Array}    found  - blocks found so far.
 * @return {Array} blocks.
 */
export function findInLoop(blocks, test, found = []) {
	blocks.forEach((block) => {
		if (LOOP === block.name) {
			return;
		}

		if (test(block)) {
			found.push(block);
		}

		findInLoop(block.innerBlocks, test, found);
	});

	return found;
}

/**
 * The blocks of a visitor control, wherever they sit in the loop.
 *
 * @param {Array}  blocks  - inner blocks of the loop.
 * @param {Object} control - control definition.
 * @return {Array} blocks.
 */
export function findControl(blocks, control) {
	return findInLoop(
		blocks,
		(block) =>
			control.blockName === block.name &&
			(!control.isMatch || control.isMatch(block))
	);
}

/**
 * The definition of a visitor control block: the one it matches, else the
 * first of its block name.
 *
 * @param {Array}  controls - control definitions.
 * @param {Object} block    - block.
 * @return {Object|undefined} definition.
 */
function getDefinition(controls, block) {
	return (
		controls.find(
			(candidate) =>
				candidate.blockName === block.name &&
				(!candidate.isMatch || candidate.isMatch(block))
		) || controls.find(({ blockName }) => blockName === block.name)
	);
}

/**
 * The visitor controls the panel arranges, and the row it keeps them in.
 *
 * The panel puts what it adds into one row above the items: filters at the
 * start, search and sort at the end. It owns a control that is a direct child
 * of the loop, as the plugin's patterns place them, or one inside that row - a
 * group of nothing but controls and groups of controls. A control anywhere else
 * was placed by hand, and stays where it is.
 *
 * @param {Array} blocks   - inner blocks of the loop.
 * @param {Array} controls - control definitions.
 * @return {Object} `{ row, arranged }`.
 */
function getArranged(blocks, controls) {
	const isControl = (block) =>
		controls.some(({ blockName }) => blockName === block.name);
	const sideOf = (block) =>
		'end' === getDefinition(controls, block)?.side ? 'end' : 'start';

	// The side a group holds, when it holds controls of one side only.
	const getSide = (block) => {
		const sides = block.innerBlocks.map((inner) =>
			isControl(inner) ? sideOf(inner) : null
		);

		return GROUP === block.name &&
			sides.length &&
			sides.every((side) => side && side === sides[0])
			? sides[0]
			: null;
	};

	// The shapes the panel builds: controls side by side, one group of one
	// side, or a group of the start beside a group of the end. A row of
	// another shape was put together by hand.
	const isRow = (block) => {
		const inner = block.innerBlocks;

		if (GROUP !== block.name || !inner.length) {
			return false;
		}

		if (inner.every(isControl)) {
			return true;
		}

		const sides = inner.map(getSide);

		return (
			(1 === sides.length && !!sides[0]) ||
			(2 === sides.length && 'start' === sides[0] && 'end' === sides[1])
		);
	};

	let row;
	const arranged = [];

	blocks.forEach((block) => {
		if (isControl(block)) {
			arranged.push(block);
		} else if (!row && isRow(block)) {
			row = block;
			block.innerBlocks.forEach((inner) => {
				arranged.push(
					...(isControl(inner) ? [inner] : inner.innerBlocks)
				);
			});
		}
	});

	return { row, arranged };
}

/**
 * Whether a group of the row is one the panel made, with nothing set by hand.
 *
 * @param {Object} group - core/group block.
 * @return {boolean} whether it is plain.
 */
function isPlainSide(group) {
	const { layout, ...rest } = group.attributes;
	const { layout: plainLayout, ...plainRest } = createBlock(GROUP, {
		layout: SIDE_LAYOUT,
	}).attributes;

	return (
		JSON.stringify(layout) === JSON.stringify(plainLayout) &&
		isShallowEqual(rest, plainRest)
	);
}

/**
 * Where the items of a loop are, among its direct children.
 *
 * @param {Array} blocks - inner blocks of the loop.
 * @return {number} index, or -1.
 */
function getItemsIndex(blocks) {
	return blocks.findIndex(
		(block) =>
			ITEM_TEMPLATE === block.name ||
			findInLoop(block.innerBlocks, ({ name }) => ITEM_TEMPLATE === name)
				.length > 0
	);
}

/**
 * The inner blocks of a loop with a visitor control added or removed.
 *
 * Only the controls the panel arranges move, into the row; a control placed by
 * hand is removed where it is and nothing else is touched.
 *
 * @param {Array}   blocks   - inner blocks of the loop.
 * @param {Array}   controls - control definitions, in the order they line up.
 * @param {Object}  control  - the control to change.
 * @param {boolean} isOn     - whether the gallery should have it.
 * @return {Array} inner blocks.
 */
export function setControl(blocks, controls, control, isOn) {
	const [existing] = findControl(blocks, control);
	const { row, arranged } = getArranged(blocks, controls);

	if (!isOn && existing && !arranged.includes(existing)) {
		return replaceInTree(blocks, existing, []);
	}

	const definitionOf = (block) => getDefinition(controls, block);
	const rank = (block) => controls.indexOf(definitionOf(block));

	let list = arranged.filter((block) => isOn || block !== existing);

	if (isOn && !existing) {
		const added = control.create();
		const at = list.findIndex((block) => rank(block) > rank(added));

		list =
			at < 0
				? [...list, added]
				: [...list.slice(0, at), added, ...list.slice(at)];
	}

	const start = list.filter((block) => 'end' !== definitionOf(block).side);
	const end = list.filter((block) => 'end' === definitionOf(block).side);
	const sides = [start, end].filter((side) => side.length);

	// Where the row goes: where the controls were, or above the items.
	const firstIndex = blocks.findIndex(
		(block) => block === row || arranged.includes(block)
	);
	const rest = blocks.filter(
		(block) => block !== row && !arranged.includes(block)
	);
	let index;

	if (firstIndex >= 0) {
		index = blocks
			.slice(0, firstIndex)
			.filter((block) => rest.includes(block)).length;
	} else {
		index = Math.max(getItemsIndex(rest), 0);
	}

	let placed = [];

	if (1 === list.length && !row) {
		// One control needs no row, as the plugin's patterns place it.
		placed = list;
	} else if (sides.length) {
		// A side keeps the group that held its controls, found by what it
		// holds: its looks and anchor may have been set in Edit pattern.
		const used = [];
		const oldSideOf = (side) => {
			const old = row?.innerBlocks.find(
				(inner) =>
					GROUP === inner.name &&
					!used.includes(inner) &&
					inner.innerBlocks.some((block) => side.includes(block))
			);

			if (old) {
				used.push(old);
			}

			return old;
		};
		let children;

		if (2 === sides.length) {
			children = sides.map((side) => {
				const old = oldSideOf(side);

				return old
					? { ...old, innerBlocks: side }
					: createBlock(GROUP, { layout: SIDE_LAYOUT }, side);
			});
		} else {
			// One side lines up in the row itself, unless its group was
			// styled by hand.
			const old = oldSideOf(sides[0]);

			children =
				old && !isPlainSide(old)
					? [{ ...old, innerBlocks: sides[0] }]
					: sides[0];
		}
		let justifyContent = 'right';

		if (2 === sides.length) {
			justifyContent = 'space-between';
		} else if (start.length) {
			justifyContent = 'left';
		}

		const attributes = {
			...row?.attributes,
			layout: {
				type: 'flex',
				flexWrap: 'wrap',
				verticalAlignment: 'center',
				...row?.attributes.layout,
				justifyContent,
			},
		};

		placed = [
			row
				? { ...row, attributes, innerBlocks: children }
				: createBlock(GROUP, attributes, children),
		];
	}

	return [...rest.slice(0, index), ...placed, ...rest.slice(index)];
}

/**
 * The blocks of another layout, with the visitor controls the gallery has.
 *
 * Filters, search and sort the user set up stay, row and all, above the new
 * items. A gallery without any takes those of the layout, as a layout built
 * around its filter is picked for it.
 *
 * @param {Array} blocks   - inner blocks of the layout.
 * @param {Array} current  - inner blocks the gallery has now.
 * @param {Array} controls - control definitions.
 * @return {Array} inner blocks.
 */
export function keepControls(blocks, current, controls) {
	const now = getArranged(current, controls);

	if (!now.arranged.length) {
		return blocks;
	}

	const own = getArranged(blocks, controls);
	const rest = blocks.filter(
		(block) => block !== own.row && !own.arranged.includes(block)
	);
	const placed = current
		.filter((block) => block === now.row || now.arranged.includes(block))
		.map((block) => cloneBlock(block));
	const index = Math.max(getItemsIndex(rest), 0);

	return [...rest.slice(0, index), ...placed, ...rest.slice(index)];
}

/**
 * How a pagination block pages, when it is one of its variations.
 *
 * @param {Object} block - loop-pagination block.
 * @return {string|undefined} `paged`, `load-more`, `infinite`, or nothing for
 *                            one that was changed by hand.
 */
function getPaginationKind(block) {
	const names = block.innerBlocks.map(({ name }) => name);
	const triggers = block.innerBlocks.filter(({ name }) => TRIGGER === name);

	// Page numbers as the variation lays them out: a link or the numbers
	// left out or moved is a pagination of the user's own.
	if (PAGE_CONTROLS.join() === names.join()) {
		return 'paged';
	}

	if (
		1 === triggers.length &&
		names.every((name) => TRIGGER === name || END === name)
	) {
		return 'infinite' === triggers[0].attributes.triggerType
			? 'infinite'
			: 'load-more';
	}

	return undefined;
}

/**
 * How visitors reach more items of a loop.
 *
 * @param {Array} blocks - inner blocks of the loop.
 * @return {Object} `{ kind, block }`, where `kind` is `none`, a variation name,
 *                  or `changed` for several paginations or one edited by hand.
 */
export function getPagination(blocks) {
	const found = findInLoop(blocks, ({ name }) => PAGINATION === name);

	if (!found.length) {
		return { kind: 'none' };
	}

	const kind = 1 === found.length ? getPaginationKind(found[0]) : undefined;

	return { kind: kind || 'changed', block: found[0] };
}

/**
 * A pagination block of one of its variations.
 *
 * @param {string} kind       - variation name.
 * @param {Object} attributes - attributes of the block it replaces.
 * @return {Object} block.
 */
function createPagination(kind, attributes = {}) {
	const variation = getBlockVariations(PAGINATION).find(
		({ name }) => kind === name
	);

	return createBlock(
		PAGINATION,
		{ ...attributes, ...variation.attributes },
		createBlocksFromInnerBlocksTemplate(variation.innerBlocks)
	);
}

/**
 * Blocks with one block replaced, wherever it sits.
 *
 * @param {Array}  blocks      - blocks.
 * @param {Object} target      - block to replace.
 * @param {Array}  replacement - blocks in its place, none to remove it.
 * @return {Array} blocks.
 */
function replaceInTree(blocks, target, replacement) {
	return blocks.flatMap((block) =>
		block === target
			? replacement
			: [
					{
						...block,
						innerBlocks: replaceInTree(
							block.innerBlocks,
							target,
							replacement
						),
					},
				]
	);
}

/**
 * The inner blocks of a loop with another kind of pagination.
 *
 * The block-level actions refuse a locked parent, so the panel replaces the
 * loop's inner blocks whole - which is also one step to undo. A pagination
 * moved by hand is replaced where it is; a new one goes right below the items.
 *
 * @param {Array}  blocks - inner blocks of the loop.
 * @param {string} kind   - `none` or a variation name.
 * @return {Array} inner blocks.
 */
export function setPagination(blocks, kind) {
	const { block } = getPagination(blocks);

	// Load More and Infinite Scroll differ only in what moves the trigger, so
	// its own label and styles stay.
	const trigger = block?.innerBlocks.find(({ name }) => TRIGGER === name);

	if (trigger && ['load-more', 'infinite'].includes(kind)) {
		return replaceInTree(blocks, trigger, [
			{
				...trigger,
				attributes: { ...trigger.attributes, triggerType: kind },
			},
		]);
	}

	if (block) {
		return replaceInTree(
			blocks,
			block,
			'none' === kind ? [] : [createPagination(kind, block.attributes)]
		);
	}

	if ('none' === kind) {
		return blocks;
	}

	const index = getItemsIndex(blocks);
	const at = index < 0 ? blocks.length : index + 1;

	return [
		...blocks.slice(0, at),
		createPagination(kind),
		...blocks.slice(at),
	];
}

/**
 * The item template of a loop, when it has exactly one.
 *
 * @param {Array} blocks - inner blocks of the loop.
 * @return {Object|undefined} block.
 */
export function getItemTemplate(blocks) {
	const found = findInLoop(blocks, ({ name }) => ITEM_TEMPLATE === name);

	return 1 === found.length ? found[0] : undefined;
}

/**
 * The picture of an item, which a click on the item opens from.
 *
 * @param {Object} template - item template block.
 * @return {Object} `{ block, count }`.
 */
export function getPicture(template) {
	const found = template
		? findInLoop(template.innerBlocks, ({ name }) =>
				PICTURES.includes(name)
			)
		: [];

	return {
		block: 1 === found.length ? found[0] : undefined,
		count: found.length,
	};
}
