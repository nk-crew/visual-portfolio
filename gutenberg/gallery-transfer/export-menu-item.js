import {
	BlockSettingsMenuControls,
	store as blockEditorStore,
} from '@wordpress/block-editor';
import { cloneBlock, serialize } from '@wordpress/blocks';
import { MenuItem } from '@wordpress/components';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import { store as editorStore } from '@wordpress/editor';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { store as noticesStore } from '@wordpress/notices';

import ExportDialog from './export-dialog';

/**
 * Export of a gallery of images from the menu of its block, the way the
 * editor holds it, saved or not.
 *
 * @param {Object} props            - component props.
 * @param {string} props.clientId   - loop client id.
 * @param {Object} props.attributes - loop attributes.
 * @return {Element|null} component.
 */
export default function ExportMenuItem({ clientId, attributes }) {
	const registry = useRegistry();
	const [exported, setExported] = useState(null);
	const { createSuccessNotice } = useDispatch(noticesStore);
	const canUpload = useSelect(
		(select) => !!select(blockEditorStore).getSettings().mediaUpload,
		[]
	);

	if (
		!canUpload ||
		'images' !== attributes.queryType ||
		!attributes.imagesQuery?.images?.length
	) {
		return null;
	}

	const open = () => {
		const loop = registry.select(blockEditorStore).getBlock(clientId);
		const title =
			attributes.metadata?.name ||
			registry.select(editorStore)?.getEditedPostAttribute?.('title') ||
			__('Gallery', 'visual-portfolio');

		setExported({
			title,
			content: serialize([cloneBlock(loop, { savedLayout: undefined })]),
		});
	};

	return (
		<>
			<BlockSettingsMenuControls>
				{({ selectedClientIds, onClose }) =>
					1 === selectedClientIds.length &&
					clientId === selectedClientIds[0] && (
						<MenuItem
							onClick={() => {
								onClose();
								open();
							}}
						>
							{__('Export…', 'visual-portfolio')}
						</MenuItem>
					)
				}
			</BlockSettingsMenuControls>
			{exported && (
				<ExportDialog
					source={{ gallery: exported }}
					titles={[exported.title]}
					onDone={(name) => {
						setExported(null);
						createSuccessNotice(
							sprintf(
								// translators: %s - file name.
								__('%s saved.', 'visual-portfolio'),
								name
							),
							{ type: 'snackbar' }
						);
					}}
					onClose={() => setExported(null)}
				/>
			)}
		</>
	);
}
