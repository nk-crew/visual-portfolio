import './style.scss';

import { MediaUpload } from '@wordpress/block-editor';
import {
	Button,
	DropdownMenu,
	FormFileUpload,
	MenuGroup,
	MenuItem,
} from '@wordpress/components';
import { useRef, useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import { __ } from '@wordpress/i18n';
import { chevronDown } from '@wordpress/icons';
import { getProtocol, prependHTTPS } from '@wordpress/url';
import classnames from 'classnames/dedupe';

import { ACCEPTED_FILES } from '../gallery-import';
import {
	ALLOWED_MEDIA_TYPES,
	prepareUrlImage,
} from '../gallery-manager/prepare-images';
import UrlPopover from './url-popover';

/**
 * Open the browser's file picker.
 *
 * @param {Object}   options           - picker options.
 * @param {boolean}  options.directory - pick a folder.
 * @param {Function} onFiles           - called with the files picked.
 */
function pickFiles({ directory }, onFiles) {
	const input = document.createElement('input');

	input.type = 'file';
	input.hidden = true;
	input.multiple = true;

	if (directory) {
		input.webkitdirectory = true;
	} else {
		input.accept = ACCEPTED_FILES;
	}

	input.addEventListener('change', () => {
		const files = Array.from(input.files || []);

		input.remove();

		if (files.length) {
			onFiles(files);
		}
	});
	input.addEventListener('cancel', () => input.remove());

	document.body.append(input);
	input.click();
}

/**
 * The ways to add images to a gallery: a button for the one a surface leads
 * with, and beside it a menu of the others, with the sources other plugins add
 * through the `vpf.galleryImportSources` filter. A surface that leads with
 * Upload shows the Media Library as a second button, outside the menu.
 *
 * A source is `{ name, label, icon, render }`. `render` is a component mounted
 * once the source is picked, with `{ clientId, importItems, onClose }`;
 * `importItems` takes the items described in `../gallery-import/queue.js`.
 *
 * A user who cannot upload files is left with Insert from URL, which needs no
 * library.
 *
 * @param {Object}   props               - component props.
 * @param {string}   props.clientId      - loop client id.
 * @param {Object}   props.galleryImport - from `useGalleryImport()`.
 * @param {string}   props.lead          - what the button does, `upload` or `library`.
 * @param {Object}   props.buttonProps   - look of both halves.
 * @param {?Object}  props.icon          - icon of the button.
 * @param {string}   props.menuPlacement - where the menu opens.
 * @param {?Array}   props.selectedIds   - attachments the Media Library shows as selected.
 * @param {Function} props.onSelectMedia - called with what was picked in the Media Library.
 * @param {Function} props.onAddUrl      - called with the image of an inserted URL.
 * @return {Element} component.
 */
export default function AddImages({
	clientId,
	galleryImport,
	lead,
	buttonProps,
	icon,
	menuPlacement,
	selectedIds,
	onSelectMedia,
	onAddUrl,
}) {
	const [anchor, setAnchor] = useState(null);
	const [isUrlOpen, setIsUrlOpen] = useState(false);
	const [source, setSource] = useState(null);
	const opener = useRef();
	const { canUpload, importFiles, importItems } = galleryImport;
	const Source = source?.render;

	const onSelectURL = (value) => {
		const url = prependHTTPS(value.trim());

		if (/^https?:$/.test(getProtocol(url) || '')) {
			prepareUrlImage(url).then(onAddUrl);
		}
	};

	const isUploadLead = 'upload' === lead;

	const renderSplitButton = (openLibrary) => {
		const mainProps = {
			...buttonProps,
			icon,
			className: classnames(
				'vpf-add-images__main',
				buttonProps.className
			),
		};
		const ways = [
			...(isUploadLead
				? []
				: [
						{
							name: 'upload',
							label: __(
								'Upload files or ZIP',
								'visual-portfolio'
							),
							run: () => pickFiles({}, importFiles),
						},
					]),
			{
				name: 'folder',
				label: __('Upload folder', 'visual-portfolio'),
				run: () => pickFiles({ directory: true }, importFiles),
			},
			{
				name: 'url',
				label: __('Insert from URL', 'visual-portfolio'),
				run: () => setIsUrlOpen(true),
			},
			...applyFilters('vpf.galleryImportSources', [], { clientId }).map(
				(item) => ({ ...item, run: () => setSource(item) })
			),
		];

		return (
			<div ref={setAnchor} className="vpf-add-images">
				{isUploadLead ? (
					<FormFileUpload
						{...mainProps}
						accept={ACCEPTED_FILES}
						multiple
						// The browser says nothing when the same file is chosen again.
						onClick={(event) => {
							event.currentTarget.value = '';
						}}
						onChange={(event) =>
							importFiles(event.currentTarget.files)
						}
					>
						{__('Upload', 'visual-portfolio')}
					</FormFileUpload>
				) : (
					<Button {...mainProps} onClick={openLibrary}>
						{__('Add media', 'visual-portfolio')}
					</Button>
				)}
				<DropdownMenu
					icon={chevronDown}
					label={__('More ways to add images', 'visual-portfolio')}
					toggleProps={{
						...buttonProps,
						ref: opener,
						className: classnames(
							'vpf-add-images__toggle',
							buttonProps.className
						),
					}}
					popoverProps={{ placement: menuPlacement }}
				>
					{({ onClose }) => (
						<MenuGroup>
							{ways.map(({ name, label, icon: wayIcon, run }) => (
								<MenuItem
									key={name}
									icon={wayIcon}
									iconPosition="left"
									onClick={() => {
										onClose();
										run();
									}}
								>
									{label}
								</MenuItem>
							))}
						</MenuGroup>
					)}
				</DropdownMenu>
			</div>
		);
	};

	return (
		<>
			{canUpload ? (
				<MediaUpload
					multiple="add"
					allowedTypes={ALLOWED_MEDIA_TYPES}
					value={selectedIds}
					onSelect={onSelectMedia}
					render={({ open }) => (
						<>
							{renderSplitButton(open)}
							{isUploadLead ? (
								<Button
									{...buttonProps}
									variant="secondary"
									className="vpf-add-images__library"
									onClick={open}
								>
									{__('Media Library', 'visual-portfolio')}
								</Button>
							) : null}
						</>
					)}
				/>
			) : (
				<div ref={setAnchor} className="vpf-add-images">
					<Button
						{...buttonProps}
						icon={icon}
						ref={opener}
						aria-haspopup="dialog"
						onClick={() => setIsUrlOpen(true)}
					>
						{__('Insert from URL', 'visual-portfolio')}
					</Button>
				</div>
			)}

			{isUrlOpen ? (
				<UrlPopover
					anchor={anchor}
					onSelectURL={onSelectURL}
					onClose={() => {
						setIsUrlOpen(false);
						opener.current?.focus();
					}}
				/>
			) : null}

			{Source ? (
				<Source
					clientId={clientId}
					importItems={importItems}
					onClose={() => setSource(null)}
				/>
			) : null}
		</>
	);
}
