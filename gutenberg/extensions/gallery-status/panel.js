import {
	store as blockEditorStore,
	MediaUpload,
	MediaUploadCheck,
} from '@wordpress/block-editor';
import { createBlock } from '@wordpress/blocks';
import {
	Button,
	DropdownMenu,
	MenuGroup,
	MenuItem,
	PanelBody,
} from '@wordpress/components';
import { store as coreStore } from '@wordpress/core-data';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import { applyFilters, doAction } from '@wordpress/hooks';
import { __, _n, sprintf } from '@wordpress/i18n';
import { caution, info } from '@wordpress/icons';
import { store as noticesStore } from '@wordpress/notices';
import { safeDecodeURIComponent } from '@wordpress/url';

import {
	ALLOWED_MEDIA_TYPES,
	getImageKey,
	getUsedCategories,
	prepareImageReplacement,
} from '../../loop-sources/gallery-manager/prepare-images';
import { useLoopSources } from '../../loop-sources/registry';

const { pro: isProPlugin, admin_url: adminUrl } = window.VPGutenbergVariables;

// A gallery moved from another site can miss every image it has.
const MAX_LISTED = 5;

/**
 * The name a person knows an image by.
 *
 * @param {Object} image - gallery image.
 * @return {string} title, else file name, else id.
 */
function getImageName({ id, title, imgUrl }) {
	return (
		title?.trim() ||
		safeDecodeURIComponent(
			String(imgUrl || '')
				.split(/[?#]/)[0]
				.split('/')
				.pop()
		) ||
		`#${id}`
	);
}

/**
 * Names of images, the first few of them.
 *
 * @param {Object}   props              - component props.
 * @param {Array}    props.images       - gallery images.
 * @param {Function} props.renderAction - what to do with one.
 * @return {Element} component.
 */
function ImageList({ images, renderAction }) {
	const rest = images.length - MAX_LISTED;

	return (
		<ul className="vpf-gallery-status__list">
			{images.slice(0, MAX_LISTED).map((image, index) => (
				<li key={`${getImageKey(image)}-${index}`}>
					<span>{getImageName(image)}</span>
					{renderAction?.(image)}
				</li>
			))}
			{rest > 0 && (
				<li>
					{sprintf(
						// translators: %d: number of images not listed.
						_n(
							'and %d more',
							'and %d more',
							rest,
							'visual-portfolio'
						),
						rest
					)}
				</li>
			)}
		</ul>
	);
}

function MissingImages({ clientId, images }) {
	const registry = useRegistry();
	const {
		__unstableMarkLastChangeAsPersistent: closeStep,
		updateBlockAttributes,
	} = useDispatch(blockEditorStore);
	const { createSuccessNotice } = useDispatch(noticesStore);
	const count = images.length;

	// The categories in use go along, as the settings panel would write them
	// after the images, in an undo step of its own. The step is closed on both
	// sides, or two images replaced in a row would be undone together.
	const change = (getImages) => {
		const { imagesQuery } = registry
			.select(blockEditorStore)
			.getBlockAttributes(clientId);
		const next = getImages(imagesQuery.images);

		closeStep();
		updateBlockAttributes(clientId, {
			imagesQuery: {
				...imagesQuery,
				images: next,
				categories: getUsedCategories(next),
			},
		});
		closeStep();
	};

	return (
		<>
			<p>
				{_n(
					'This image is not in the Media Library, so visitors do not see it.',
					'These images are not in the Media Library, so visitors do not see them.',
					count,
					'visual-portfolio'
				)}
			</p>
			<ImageList
				images={images}
				renderAction={(image) => (
					<MediaUploadCheck>
						<MediaUpload
							allowedTypes={ALLOWED_MEDIA_TYPES}
							onSelect={(media) =>
								change((all) =>
									all.map((current) =>
										current === image
											? {
													...current,
													...prepareImageReplacement(
														current,
														media
													),
												}
											: current
									)
								)
							}
							render={({ open }) => (
								<Button
									variant="link"
									onClick={open}
									aria-label={sprintf(
										// translators: %s: image name.
										__('Replace %s', 'visual-portfolio'),
										getImageName(image)
									)}
								>
									{__('Replace', 'visual-portfolio')}
								</Button>
							)}
						/>
					</MediaUploadCheck>
				)}
			/>
			<div className="vpf-gallery-status__actions">
				<Button
					variant="secondary"
					size="compact"
					onClick={() => {
						change((all) =>
							all.filter((image) => !images.includes(image))
						);
						createSuccessNotice(
							sprintf(
								// translators: %d: number of images.
								_n(
									'%d image removed from the gallery.',
									'%d images removed from the gallery.',
									count,
									'visual-portfolio'
								),
								count
							),
							{ type: 'snackbar' }
						);
					}}
				>
					{1 === count
						? __('Remove from gallery', 'visual-portfolio')
						: sprintf(
								// translators: %d: number of images.
								_n(
									'Remove %d from gallery',
									'Remove %d from gallery',
									count,
									'visual-portfolio'
								),
								count
							)}
				</Button>
			</div>
		</>
	);
}

function HiddenImages({ images }) {
	return (
		<>
			<p>
				{_n(
					'Your account cannot open this image, so the preview leaves it out. Visitors still see it.',
					'Your account cannot open these images, so the preview leaves them out. Visitors still see them.',
					images.length,
					'visual-portfolio'
				)}
			</p>
			<ImageList images={images} />
		</>
	);
}

function MissingSource({ clientId, attributes, proSource }) {
	const { queryType } = attributes;
	const { updateBlockAttributes } = useDispatch(blockEditorStore);
	const canSeePlugins = useSelect(
		(select) =>
			select(coreStore).canUser('read', { kind: 'root', name: 'plugin' }),
		[]
	);
	const sources = applyFilters('vpf.loopSources', useLoopSources(), {
		value: queryType,
	}).filter(({ isPro }) => !isPro || isProPlugin);

	return (
		<>
			<p>
				{proSource
					? sprintf(
							// translators: %s: title of a content source, such as "Social".
							__(
								'The “%s” source needs Visual Portfolio Pro, which is not active, so the gallery has no items to show. Its settings are kept.',
								'visual-portfolio'
							),
							proSource
						)
					: sprintf(
							// translators: %s: name of a content source, such as "acme/feed".
							__(
								'No active plugin provides the “%s” source, so the gallery has no items to show. Its settings are kept.',
								'visual-portfolio'
							),
							queryType
						)}
			</p>
			<div className="vpf-gallery-status__actions">
				<DropdownMenu
					icon={null}
					text={__('Choose another source', 'visual-portfolio')}
					label={__('Choose another source', 'visual-portfolio')}
					toggleProps={{
						variant: 'secondary',
						size: 'compact',
						showTooltip: false,
					}}
					popoverProps={{ placement: 'bottom-start' }}
				>
					{({ onClose }) => (
						<MenuGroup>
							{sources.map(({ name, title }) => (
								<MenuItem
									key={name}
									onClick={() => {
										onClose();
										updateBlockAttributes(clientId, {
											queryType: name,
										});
									}}
								>
									{title}
								</MenuItem>
							))}
						</MenuGroup>
					)}
				</DropdownMenu>
				{canSeePlugins && (
					<Button
						variant="link"
						href={`${adminUrl}plugins.php`}
						target="_blank"
					>
						{__('Open Plugins', 'visual-portfolio')}
					</Button>
				)}
			</div>
		</>
	);
}

function FailedPreview({ code, isLoading, onDetails }) {
	return (
		<>
			<p>
				{code
					? sprintf(
							// translators: %s: response code, such as 403.
							__(
								'The preview request failed (%s). The page does not use it, so check the page separately.',
								'visual-portfolio'
							),
							code
						)
					: __(
							'The preview request failed. The page does not use it, so check the page separately.',
							'visual-portfolio'
						)}
			</p>
			<div className="vpf-gallery-status__actions">
				<Button
					variant="secondary"
					size="compact"
					isBusy={isLoading}
					disabled={isLoading}
					accessibleWhenDisabled
					onClick={() => doAction('vpf.loopItems.refresh')}
				>
					{__('Try again', 'visual-portfolio')}
				</Button>
				<Button variant="link" onClick={onDetails}>
					{__('Support details', 'visual-portfolio')}
				</Button>
			</div>
		</>
	);
}

function HiddenLayout({ attributes, layout: { status, title, editUrl } }) {
	const name = title || `#${attributes.id}`;
	let text = sprintf(
		// translators: %s: name of a Saved Layout.
		__(
			'Visitors see nothing here until “%s” is published.',
			'visual-portfolio'
		),
		name
	);

	if ('missing' === status) {
		text = __(
			'Visitors see nothing here. Choose another Saved Layout below.',
			'visual-portfolio'
		);
	} else if ('trash' === status) {
		text = sprintf(
			// translators: %s: name of a Saved Layout.
			__(
				'Visitors see nothing here while “%s” is in the trash.',
				'visual-portfolio'
			),
			name
		);
	}

	return (
		<>
			<p>{text}</p>
			{editUrl && (
				<div className="vpf-gallery-status__actions">
					<Button
						variant="secondary"
						size="compact"
						// WordPress does not open a trashed post for editing.
						href={
							'trash' === status
								? `${adminUrl}edit.php?post_type=vp_lists`
								: editUrl
						}
						target="_blank"
					>
						{'trash' === status
							? __('Open Saved Layouts', 'visual-portfolio')
							: __('Edit Saved Layout', 'visual-portfolio')}
					</Button>
				</div>
			)}
		</>
	);
}

function Conversion({ clientId, conversion, isFromLayout, onKeep }) {
	const { replaceBlocks } = useDispatch(blockEditorStore);
	const { name, attributes, lost } = conversion;

	return (
		<>
			{isFromLayout && (
				<p>
					{__(
						'This gallery no longer follows changes to the Saved Layout.',
						'visual-portfolio'
					)}
				</p>
			)}
			{lost.length > 0 && (
				<>
					<p>{__('Not carried over:', 'visual-portfolio')}</p>
					<ul className="vpf-gallery-status__list">
						{lost.map((label) => (
							<li key={label}>{label}</li>
						))}
					</ul>
				</>
			)}
			<div className="vpf-gallery-status__actions">
				{/* Not the editor's undo, which takes back whatever came
				    last on the page. */}
				<Button
					variant="secondary"
					size="compact"
					onClick={() =>
						replaceBlocks(clientId, createBlock(name, attributes))
					}
				>
					{__('Convert back', 'visual-portfolio')}
				</Button>
				<Button variant="link" onClick={onKeep}>
					{__('Keep', 'visual-portfolio')}
				</Button>
			</div>
		</>
	);
}

const BODIES = {
	missing: MissingImages,
	hidden: HiddenImages,
	source: MissingSource,
	preview: FailedPreview,
	layout: HiddenLayout,
	conversion: Conversion,
};

/**
 * One line at the top of a gallery's settings that names what is wrong with it
 * and opens to the way out. A gallery with nothing wrong has no such line.
 *
 * @param {Object}   props           - component props.
 * @param {Array}    props.problems  - from `useProblems()`, the most serious first.
 * @param {Object}   props.block     - block props.
 * @param {Function} props.onDetails - open the support details.
 * @param {Function} props.onKeep    - stop telling about a conversion.
 * @return {Element|null} component.
 */
export default function StatusPanel({ problems, block, onDetails, onKeep }) {
	if (!problems.length) {
		return null;
	}

	const [{ status, title }] = problems;
	const isSingle = 1 === problems.length;

	return (
		<PanelBody
			className={`vpf-gallery-status is-${status}`}
			title={
				isSingle
					? title
					: sprintf(
							// translators: %d: number of problems.
							_n(
								'%d thing to check',
								'%d things to check',
								problems.length,
								'visual-portfolio'
							),
							problems.length
						)
			}
			icon={'info' === status ? info : caution}
			initialOpen={false}
		>
			{problems.map(({ id, title: problemTitle, ...problem }) => {
				const Body = BODIES[id];

				return (
					<div key={id} className="vpf-gallery-status__problem">
						{!isSingle && <h3>{problemTitle}</h3>}
						<Body
							{...problem}
							clientId={block.clientId}
							attributes={block.attributes}
							onDetails={onDetails}
							onKeep={onKeep}
						/>
					</div>
				);
			})}
		</PanelBody>
	);
}
