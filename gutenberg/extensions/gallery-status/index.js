import './style.scss';

import {
	BlockSettingsMenuControls,
	InspectorControls,
} from '@wordpress/block-editor';
import { MenuItem } from '@wordpress/components';
import { createHigherOrderComponent } from '@wordpress/compose';
import { useEffect, useRef, useState } from '@wordpress/element';
import { addFilter } from '@wordpress/hooks';
import { __ } from '@wordpress/i18n';

import { forgetConversion } from '../../blocks/loop/conversions';
import { useIsLocked } from '../../blocks/loop/quick-settings';
import { PreviewReportContext } from './context';
import StatusPanel from './panel';
import SupportDetails from './support-details';
import { useProblems } from './use-problems';

const LOOP_BLOCK = 'visual-portfolio/loop';
const SAVED_BLOCK = 'visual-portfolio/saved';

/**
 * The status of a selected gallery: the panel and the support details.
 *
 * @param {Object} props         - component props.
 * @param {Object} props.block   - block props.
 * @param {Object} props.preview - how its preview loaded.
 * @return {Element} component.
 */
function GalleryStatus({ block, preview }) {
	const { clientId } = block;
	const [isOpen, setIsOpen] = useState(false);
	const [, setKept] = useState(0);
	const { problems, check } = useProblems(block, preview);

	// A locked gallery shows its settings in a place of its own.
	const isLocked = useIsLocked(clientId);

	// An action that solves a problem removes its own button, and the keys of
	// the editor, undo among them, go with the focus.
	const rootRef = useRef();
	const hasFocus = useRef(false);

	useEffect(() => {
		const { activeElement } = document;

		if (
			hasFocus.current &&
			rootRef.current &&
			(!activeElement || activeElement === document.body)
		) {
			(
				rootRef.current.querySelector('button') || rootRef.current
			).focus();
		}
	});

	return (
		<>
			<InspectorControls group={isLocked ? 'content' : undefined}>
				{/* Always there, as what comes into the settings later goes
				    below the rest. */}
				{/* biome-ignore lint/a11y/noStaticElementInteractions: it only notes where the focus is, the controls are inside. */}
				<div
					ref={rootRef}
					tabIndex={-1}
					style={{ outline: 'none' }}
					onFocus={() => {
						hasFocus.current = true;
					}}
					onBlur={() => {
						hasFocus.current = false;
					}}
				>
					<StatusPanel
						problems={problems}
						block={block}
						onDetails={() => setIsOpen(true)}
						onKeep={() => {
							forgetConversion(clientId);
							setKept((count) => count + 1);
						}}
					/>
				</div>
			</InspectorControls>
			<BlockSettingsMenuControls>
				{({ selectedClientIds, onClose }) =>
					1 === selectedClientIds.length &&
					clientId === selectedClientIds[0] && (
						<MenuItem
							onClick={() => {
								onClose();
								setIsOpen(true);
							}}
						>
							{__('Support details…', 'visual-portfolio')}
						</MenuItem>
					)
				}
			</BlockSettingsMenuControls>
			{isOpen && (
				<SupportDetails
					block={block}
					problems={problems}
					check={check}
					onClose={() => setIsOpen(false)}
				/>
			)}
		</>
	);
}

function BlockWithStatus({ block, children }) {
	const [preview, setPreview] = useState(null);

	return (
		<PreviewReportContext.Provider value={setPreview}>
			{block.isSelected && (
				<GalleryStatus block={block} preview={preview} />
			)}
			{children}
		</PreviewReportContext.Provider>
	);
}

const withGalleryStatus = createHigherOrderComponent(
	(BlockEdit) => (props) =>
		[LOOP_BLOCK, SAVED_BLOCK].includes(props.name) ? (
			<BlockWithStatus block={props}>
				<BlockEdit {...props} />
			</BlockWithStatus>
		) : (
			<BlockEdit {...props} />
		),
	'withGalleryStatus'
);

// Outside every other filter, so the panel is the first of the settings.
addFilter(
	'editor.BlockEdit',
	'visual-portfolio/gallery-status',
	withGalleryStatus,
	100
);
