/**
 * WordPress dependencies
 */
import { createHigherOrderComponent } from '@wordpress/compose';
import { addFilter } from '@wordpress/hooks';

/**
 * Internal dependencies
 */
import { useIsPreview } from '../utils/use-is-preview';

const PATTERN_POST_TYPE = 'portfolio';

/**
 * A paragraph that says its prompt where a pattern is previewed.
 *
 * Core leaves an empty paragraph out of a preview, and a project page is made of
 * them, so the chooser would show columns of nothing.
 *
 * @param {Object}   props           - component props.
 * @param {Function} props.BlockEdit - edit component of the block.
 * @return {Element} component.
 */
function PromptEdit({ BlockEdit, ...props }) {
	const { attributes } = props;

	return (
		<BlockEdit
			{...props}
			attributes={
				useIsPreview()
					? { ...attributes, content: attributes.placeholder }
					: attributes
			}
		/>
	);
}

addFilter(
	'editor.BlockEdit',
	'vpf/project-prompts',
	createHigherOrderComponent(
		(BlockEdit) => (props) => {
			const { name, attributes } = props;

			return 'core/paragraph' === name &&
				attributes.placeholder &&
				!attributes.content?.length &&
				PATTERN_POST_TYPE === window.typenow ? (
				<PromptEdit {...props} BlockEdit={BlockEdit} />
			) : (
				<BlockEdit {...props} />
			);
		},
		'withProjectPrompt'
	)
);
