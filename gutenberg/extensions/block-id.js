import { store as blockEditorStore } from '@wordpress/block-editor';
import { compose, createHigherOrderComponent } from '@wordpress/compose';
import { withDispatch, withSelect } from '@wordpress/data';
import { Component } from '@wordpress/element';
import { addFilter } from '@wordpress/hooks';
import shorthash from 'shorthash';

// Blocks that took each id, in the order they did, to prevent duplicates.
const usedIds = {};

// Same, for the numeric query ids of the loops.
const usedQueryIds = {};

// Blocks that resolve their own options server-side and so need a stable id:
// `Visual_Portfolio_Query::get_options()` refuses to resolve anything without one.
const BLOCKS_WITH_ID = ['visual-portfolio/block', 'visual-portfolio/loop'];

// Blocks that own a set of URL parameters and so need an id short enough to
// read in a query string: `?vp-1-page=2`.
const BLOCKS_WITH_QUERY_ID = ['visual-portfolio/loop'];

// Blocks that show content stored elsewhere, so that every copy of one shows
// the same stored blocks under client ids of its own.
const SHARED_CONTENT_BLOCKS = ['core/block', 'core/template-part'];

/**
 * The synced pattern or template part a block is stored in.
 *
 * @param {Object} blockEditor Selectors of the block editor store.
 * @param {string} clientId    Block client id.
 *
 * @return {Object|null} `key` of the stored content, `copy` the block shows it
 *                       in and `name` of that block; null for any other block.
 */
function getSharedContent(blockEditor, clientId) {
	const [copy] = blockEditor.getBlockParentsByBlockName(
		clientId,
		SHARED_CONTENT_BLOCKS,
		true
	);

	if (!copy) {
		return null;
	}

	// The theme of a template part is left out: it is optional, and WordPress
	// shows only the parts of the active theme.
	const { ref, slug } = blockEditor.getBlockAttributes(copy);

	return {
		key: ref || slug,
		copy,
		name: blockEditor.getBlockName(copy),
	};
}

/**
 * Take an id for a block.
 *
 * The same block of the same synced pattern or template part shares its id with
 * the other copies: they are one stored block, and a new id written to one copy
 * reaches the others, which would then write theirs, without an end.
 *
 * @param {Object}        used        `usedIds` or `usedQueryIds`.
 * @param {string}        attribute   Attribute the id is kept in.
 * @param {string|number} id          Id to take.
 * @param {string}        clientId    Block client id.
 * @param {Object}        blockEditor Selectors of the block editor store.
 *
 * @return {boolean} False when another block took the id first.
 */
function takeId(used, attribute, id, clientId, blockEditor) {
	// A block that is gone, or was given another id, holds this one no longer.
	const holders = (used[id] || []).filter(
		(holder) =>
			holder.clientId === clientId ||
			holder.blockEditor.getBlockAttributes(holder.clientId)?.[
				attribute
			] === id
	);

	let index = holders.findIndex((holder) => holder.clientId === clientId);

	if (index < 0) {
		index = holders.length;
		holders.push({ clientId, blockEditor });
	}

	used[id] = holders;

	const shared = getSharedContent(blockEditor, clientId);

	return !holders.slice(0, index).some((holder) => {
		const other = getSharedContent(holder.blockEditor, holder.clientId);

		if (shared && shared.key === other?.key) {
			return shared.copy === other.copy;
		}

		// The editor saves no change made inside a synced pattern on a page,
		// so a new id there would only differ from the published one.
		return 'core/block' !== shared?.name;
	});
}

/**
 * The lowest query id no loop of this post has taken.
 *
 * Numbers rather than hashes because the id is public - it is part of every
 * link the loop prints, and of the URL a visitor may share.
 *
 * @return {number} free query id.
 */
function getFreeQueryId() {
	let queryId = 1;

	while (typeof usedQueryIds[queryId] !== 'undefined') {
		queryId += 1;
	}

	return queryId;
}

/**
 * Override the default edit UI to include a new block inspector control for
 * assigning the custom styles if needed.
 *
 * @param {Function | Component} BlockEdit Original component.
 *
 * @return {string} Wrapped component.
 */
const withUniqueBlockId = createHigherOrderComponent((BlockEdit) => {
	class newEdit extends Component {
		constructor(...args) {
			super(...args);

			const { attributes, blockName, clientId } = this.props;

			// fix duplicated classes after block clone.
			if (clientId && attributes.block_id) {
				this.takeBlockId(attributes.block_id);
			}

			// Only our own loops, since core's Query block names its attribute
			// the same and would otherwise take numbers out of our count.
			if (
				clientId &&
				BLOCKS_WITH_QUERY_ID.includes(blockName) &&
				attributes.queryId
			) {
				this.takeQueryId(attributes.queryId);
			}

			this.maybeCreateBlockId = this.maybeCreateBlockId.bind(this);
			this.maybeCreateQueryId = this.maybeCreateQueryId.bind(this);
		}

		componentDidMount() {
			this.maybeCreateBlockId();
			this.maybeCreateQueryId();
		}

		componentDidUpdate() {
			this.maybeCreateBlockId();
			this.maybeCreateQueryId();
		}

		takeBlockId(id) {
			const { clientId, getBlockEditor } = this.props;

			return takeId(usedIds, 'block_id', id, clientId, getBlockEditor());
		}

		takeQueryId(id) {
			const { clientId, getBlockEditor } = this.props;

			return takeId(
				usedQueryIds,
				'queryId',
				id,
				clientId,
				getBlockEditor()
			);
		}

		/**
		 * Give the loop the id its URL parameters are named after.
		 *
		 * A cloned loop arrives with the id of the block it was copied from, and
		 * two loops answering to one `?vp-1-page` is the bug the parameters are
		 * namespaced to avoid - so a taken id is reassigned, exactly the way the
		 * block id above is.
		 */
		maybeCreateQueryId() {
			if (!BLOCKS_WITH_QUERY_ID.includes(this.props.blockName)) {
				return;
			}

			const { setAttributes, attributes } = this.props;
			const { queryId } = attributes;

			if (queryId && this.takeQueryId(queryId)) {
				return;
			}

			const newQueryId = getFreeQueryId();

			this.takeQueryId(newQueryId);

			this.props.markIdNotPersistent();
			setAttributes({ queryId: newQueryId });
		}

		maybeCreateBlockId() {
			if (!BLOCKS_WITH_ID.includes(this.props.blockName)) {
				return;
			}

			const { setAttributes, attributes, clientId } = this.props;

			const { block_id: blockId } = attributes;

			if (blockId && this.takeBlockId(blockId)) {
				return;
			}

			const newBlockId = shorthash.unique(clientId);

			this.takeBlockId(newBlockId);

			if (newBlockId !== blockId) {
				this.props.markIdNotPersistent();
				setAttributes({
					block_id: newBlockId,
				});
			}
		}

		render() {
			return <BlockEdit {...this.props} />;
		}
	}

	return compose(
		withSelect((select, ownProps) => ({
			blockName: ownProps.name,
		})),
		// The id joins the change that made the block, the way core assigns
		// its own ids: as a change of its own, its undo would make the block
		// assign it again, and undo would never get past it. Dispatched to
		// the block's own registry, which is not the post's in a preview.
		withDispatch((dispatch, ownProps, { select }) => ({
			markIdNotPersistent:
				dispatch(blockEditorStore)
					.__unstableMarkNextChangeAsNotPersistent,
			getBlockEditor: () => select(blockEditorStore),
		}))
	)(newEdit);
}, 'withUniqueBlockId');

addFilter('editor.BlockEdit', 'vpf/editor/unique-block-id', withUniqueBlockId);
