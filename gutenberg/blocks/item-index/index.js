import { useBlockProps } from '@wordpress/block-editor';
import { formatListNumbered } from '@wordpress/icons';
import registerLoopBlock from '../../utils/register-loop-block';
import metadata from './block.json';

function ItemIndexEdit({ context: { 'vp/itemNumber': itemNumber } }) {
	return (
		<div {...useBlockProps()}>
			{String(itemNumber || 1).padStart(2, '0')}
		</div>
	);
}

registerLoopBlock(metadata.name, {
	...metadata,
	icon: { foreground: '#2540CC', src: formatListNumbered },
	edit: ItemIndexEdit,
});
