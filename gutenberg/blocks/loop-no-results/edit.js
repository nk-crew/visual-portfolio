/**
 * WordPress dependencies
 */
import { useBlockProps, useInnerBlocksProps } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';

/**
 * Internal dependencies
 */
import { useIsPreview } from '../../utils/use-is-preview';

const TEMPLATE = [
	[
		'core/paragraph',
		{
			metadata: { name: __('No results text', 'visual-portfolio') },
			placeholder: __(
				'Add text or blocks that will display when the gallery returns no results.',
				'visual-portfolio'
			),
		},
	],
];

export default function LoopNoResultsEdit() {
	const isPreview = useIsPreview();

	// The block is always visible in the editor - the query it belongs to
	// usually does find items, and content nobody can reach is content nobody
	// can edit. A preview is a picture of the gallery, where nothing is edited.
	const innerBlocksProps = useInnerBlocksProps(useBlockProps(), {
		template: TEMPLATE,
	});

	return isPreview ? null : <div {...innerBlocksProps} />;
}
