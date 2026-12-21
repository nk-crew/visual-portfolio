/**
 * WordPress dependencies
 */
import {
	__experimentalBlockAlignmentMatrixControl as BlockAlignmentMatrixControl,
	BlockControls,
	__experimentalColorGradientSettingsDropdown as ColorGradientSettingsDropdown,
	__experimentalGetGapCSSValue as getGapCSSValue,
	__experimentalGetSpacingClassesAndStyles as getSpacingClassesAndStyles,
	InspectorControls,
	useBlockEditingMode,
	useBlockProps,
	useInnerBlocksProps,
	__experimentalUseMultipleOriginColorsAndGradients as useMultipleOriginColorsAndGradients,
} from '@wordpress/block-editor';
import {
	FocalPointPicker,
	SelectControl,
	TextControl,
	ToggleControl,
	__experimentalUnitControl as UnitControl,
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import { __ } from '@wordpress/i18n';
/**
 * External dependencies
 */
import classnames from 'classnames/dedupe';
/**
 * Internal dependencies
 */
import { getMissingTeasers } from '../../components/pro-teaser';
import { ToolsPanel, ToolsPanelItem } from '../../components/tools-panel';
import { useIsInSyncedTemplate } from '../../extensions/saved-layout-sync/context';
import { getScreenBlockGaps } from '../../utils/block-gap';
import { followsLink, getClickActions } from '../../utils/click-actions';
import { AspectRatioTool, ScaleTool } from '../../utils/dimensions-tools';
import {
	FORMAT_BADGE_DEFAULTS,
	FormatBadgeSettings,
	ItemFormatBadge,
} from '../../utils/item-format-badge';
import {
	useImageSizeOnInsert,
	useImageSizeOptions,
} from '../../utils/item-image-size';
import {
	getOverlaySetting,
	getOverlayValues,
	HOVER_OVERLAY_ATTRIBUTES,
	hasOverlay,
	ItemOverlay,
	OVERLAY_ATTRIBUTES,
	OverlayOpacityItem,
} from '../../utils/item-overlay';
import {
	getResetAllValues,
	useToolsPanelDropdownMenuProps,
} from '../../utils/tools-panel';
import GalleryOrderControls from '../item-image/gallery-order-controls';
import {
	getDrawnEffect,
	getEffectSelectOptions,
	IMAGE_EFFECT_TEASERS,
} from './effects';

// The cover settings Pro adds, for an install without them.
const PRO_SETTINGS = [
	{
		name: 'moveUnderImage',
		label: __('Move under image', 'visual-portfolio'),
		line: __(
			'Draw the content below the picture under a screen width you choose.',
			'visual-portfolio'
		),
		campaign: 'teaser_cover_move_under_image',
	},
	...IMAGE_EFFECT_TEASERS,
	{
		name: 'emergeSkew',
		label: __('Skew', 'visual-portfolio'),
		line: __(
			'How far the edge of the emerging panel slants.',
			'visual-portfolio'
		),
		campaign: 'teaser_emerge_skew',
		shows: (attributes) => 'emerge' === attributes.effect,
	},
];

const ALLOWED_BLOCKS = [
	'visual-portfolio/item-title',
	'visual-portfolio/item-description',
	'visual-portfolio/item-categories',
	'visual-portfolio/item-author',
	'visual-portfolio/item-date',
	'visual-portfolio/item-index',
	'visual-portfolio/item-read-more',
	'core/paragraph',
	'core/heading',
	'core/buttons',
	'core/group',
];

const TEMPLATE = [
	[
		'visual-portfolio/item-title',
		{ style: { typography: { textAlign: 'center' } } },
	],
];

// The three states the legacy gallery offers, in its own order.
const SHOW_CONTENT_OPTIONS = [
	{ label: __('On hover', 'visual-portfolio'), value: 'hover' },
	{ label: __('Except on hover', 'visual-portfolio'), value: 'default' },
	{ label: __('Always', 'visual-portfolio'), value: 'always' },
];

// The nine positions of core Cover, under the class names core gives them.
const CONTENT_POSITION_CLASSES = {
	'top left': 'is-position-top-left',
	'top center': 'is-position-top-center',
	'top right': 'is-position-top-right',
	'center left': 'is-position-center-left',
	center: 'is-position-center-center',
	'center center': 'is-position-center-center',
	'center right': 'is-position-center-right',
	'bottom left': 'is-position-bottom-left',
	'bottom center': 'is-position-bottom-center',
	'bottom right': 'is-position-bottom-right',
};

const OVERLAY_CLASS = 'wp-block-visual-portfolio-item-cover__overlay';

// The proportions live in the Dimensions panel, which resets them itself.
const DEFAULT_ATTRIBUTES = {
	sizeSlug: 'large',
	focalPoint: undefined,
	contentPosition: 'center',
	effect: 'fade',
	showContent: 'hover',
	clickAction: 'none',
	linkTarget: '_self',
	rel: '',
	...FORMAT_BADGE_DEFAULTS,
};

export default function ItemCoverEdit({
	attributes,
	setAttributes,
	context,
	clientId,
}) {
	const dropdownMenuProps = useToolsPanelDropdownMenuProps();

	const {
		sizeSlug,
		aspectRatio,
		minHeight,
		backgroundSize,
		focalPoint,
		contentPosition,
		effect,
		showContent,
		clickAction,
		linkTarget,
		rel,
		style,
		showFormatBadge,
		formatBadgePosition,
		formatBadgeFormats,
	} = attributes;

	const {
		'vp/itemImgUrl': itemImgUrl,
		'vp/itemImgAlt': itemImgAlt,
		'vp/itemImageSizes': itemImageSizes,
		'vp/itemFocalPoint': itemFocalPoint,
		'vp/itemFormat': itemFormat,
		'vp/layoutColumns': layoutColumns,
		'vp/layoutType': layoutType,
	} = context;

	const blockEditingMode = useBlockEditingMode();
	const colorGradientSettings = useMultipleOriginColorsAndGradients();

	useImageSizeOnInsert(clientId, layoutColumns, setAttributes);
	const isSynced = useIsInSyncedTemplate(clientId);

	const imageSizeOptions = useImageSizeOptions();

	// The render callback reads the proportions of the image off the tag it
	// prints; here they arrive with the image itself.
	const [naturalRatio, setNaturalRatio] = useState('');

	// Sizes are resolved on the server; only the choice between them is made here.
	const imageUrl = itemImageSizes?.[sizeSlug] || itemImgUrl;

	// An explicit focal point of this block wins over the one stored with the
	// image, the same way the render callback resolves it.
	const activeFocalPoint = focalPoint || itemFocalPoint;

	const imageStyles = {
		objectFit: backgroundSize,
		objectPosition: activeFocalPoint
			? `${activeFocalPoint.x * 100}% ${activeFocalPoint.y * 100}%`
			: undefined,
	};

	const overlay = getOverlayValues(attributes, OVERLAY_ATTRIBUTES);
	const hoverOverlay = getOverlayValues(attributes, HOVER_OVERLAY_ATTRIBUTES);

	const resolvedRatio = aspectRatio || naturalRatio || undefined;

	// Anything else this install lets a cover be set to. A `ToolsPanelItem`
	// returned here is an ordinary child of the Settings panel, so it registers
	// with it the way the built-in ones do. Pro moves the content under the
	// picture on a narrow screen through this; its `resetAllFilter` is what
	// "Reset all" writes back for it.
	const extraSettings = applyFilters('vpf.itemCoverSettingsItems', [], {
		attributes,
		setAttributes,
		clientId,
	});
	const teasers = getMissingTeasers(extraSettings, PRO_SETTINGS, {
		withPanelId: true,
		attributes,
	});

	const blockProps = useBlockProps({
		className: classnames(
			`vp-effect-${getDrawnEffect(effect)}`,
			`vp-show-content-${showContent}`,
			CONTENT_POSITION_CLASSES[contentPosition]
		),
		style: {
			// The ratio travels as a variable, and the stylesheet is what turns
			// it into the property. An inline `aspect-ratio` would outweigh
			// every rule there is, and a stylesheet that lays the card out as a
			// column has to be able to hand the ratio to the picture instead.
			'--vp-cover-aspect-ratio': resolvedRatio,
			minHeight: minHeight || undefined,
		},
	});

	// The inner blocks stay editable whatever `showContent` says - the render
	// callback is the one that leaves them out.
	//
	// Block spacing is written here rather than left to the block supports: the
	// value only reaches CSS through the layout support, which core's Cover has
	// and this block does not. The gap belongs to the box that holds the blocks,
	// which is this one and never the card around it.
	// Padding is kept off the card and put on the panel instead - the box the
	// blocks actually sit in. On the card it could only ever be added to the
	// panel's own, and it would inset the overlay with it, leaving an unshaded
	// frame around the picture.
	// A gap of its own for a narrower screen is applied by the rules the
	// server prints inside the media query of each screen.
	const screenGaps = Object.entries(getScreenBlockGaps(style)).filter(
		([, { left }]) => left
	);
	const innerBlocksProps = useInnerBlocksProps(
		{
			className: classnames(
				'wp-block-visual-portfolio-item-cover__inner',
				screenGaps.map(([screen]) => `vp-has-${screen}-gap`)
			),
			style: {
				gap: getGapCSSValue(style?.spacing?.blockGap) || undefined,
				...Object.fromEntries(
					screenGaps.map(([screen, { left }]) => [
						`--vp-gap-${screen}`,
						left,
					])
				),
				...getSpacingClassesAndStyles({
					style: { spacing: { padding: style?.spacing?.padding } },
				}).style,
			},
		},
		{
			// With the structure locked, core would reset the blocks to the
			// template; a synced template's structure is the layout's.
			template: isSynced ? undefined : TEMPLATE,
			allowedBlocks: ALLOWED_BLOCKS,
			templateLock: isSynced ? 'all' : undefined,
		}
	);

	return (
		<>
			{blockEditingMode === 'default' && (
				<>
					<GalleryOrderControls
						clientId={clientId}
						context={context}
					/>
					<BlockControls group="block">
						<BlockAlignmentMatrixControl
							label={__('Content position', 'visual-portfolio')}
							value={contentPosition}
							onChange={(value) =>
								setAttributes({ contentPosition: value })
							}
						/>
					</BlockControls>
					<InspectorControls group="color">
						{colorGradientSettings.hasColorsOrGradients && (
							<ColorGradientSettingsDropdown
								__experimentalIsRenderedInSidebar
								settings={[
									getOverlaySetting({
										label: __(
											'Overlay',
											'visual-portfolio'
										),
										attributes,
										names: OVERLAY_ATTRIBUTES,
										setAttributes,
										colorGradientSettings,
									}),
									getOverlaySetting({
										label: __(
											'Hover overlay',
											'visual-portfolio'
										),
										attributes,
										names: HOVER_OVERLAY_ATTRIBUTES,
										setAttributes,
										colorGradientSettings,
									}),
								]}
								panelId={clientId}
								{...colorGradientSettings}
							/>
						)}
						<OverlayOpacityItem
							label={__('Overlay opacity', 'visual-portfolio')}
							attributes={attributes}
							names={OVERLAY_ATTRIBUTES}
							defaultValue={0}
							setAttributes={setAttributes}
							panelId={clientId}
						/>
						<OverlayOpacityItem
							label={__(
								'Hover overlay opacity',
								'visual-portfolio'
							)}
							attributes={attributes}
							names={HOVER_OVERLAY_ATTRIBUTES}
							defaultValue={50}
							setAttributes={setAttributes}
							panelId={clientId}
						/>
					</InspectorControls>
					{'justified' !== layoutType && (
						<InspectorControls group="dimensions">
							{/* "Original" here is the proportions of each item's own
							    image, which is what a masonry layout is made of. */}
							<AspectRatioTool
								panelId={clientId}
								value={aspectRatio}
								defaultValue="1"
								onChange={(value) =>
									setAttributes({ aspectRatio: value })
								}
								resetAllFilter={() => ({ aspectRatio: '1' })}
							/>
							<ToolsPanelItem
								label={__('Minimum height', 'visual-portfolio')}
								hasValue={() => !!minHeight}
								onDeselect={() =>
									setAttributes({ minHeight: undefined })
								}
								resetAllFilter={() => ({
									minHeight: undefined,
								})}
								panelId={clientId}
							>
								<UnitControl
									label={__(
										'Minimum height',
										'visual-portfolio'
									)}
									value={minHeight}
									onChange={(value) =>
										setAttributes({ minHeight: value })
									}
								/>
							</ToolsPanelItem>
							{/* A cover with neither is exactly its own image, so
							    there is nothing for the scale to do. */}
							{!!(aspectRatio || minHeight) && (
								<ScaleTool
									panelId={clientId}
									value={backgroundSize}
									onChange={(value) =>
										setAttributes({ backgroundSize: value })
									}
									resetAllFilter={() => ({
										backgroundSize: 'cover',
									})}
								/>
							)}
						</InspectorControls>
					)}
					<InspectorControls>
						<ToolsPanel
							label={__('Settings', 'visual-portfolio')}
							dropdownMenuProps={dropdownMenuProps}
							panelId={clientId}
							resetAll={(filters) =>
								setAttributes(
									getResetAllValues(
										filters,
										DEFAULT_ATTRIBUTES
									)
								)
							}
						>
							<ToolsPanelItem
								label={__('Effect', 'visual-portfolio')}
								isShownByDefault
								hasValue={() => effect !== 'fade'}
								onDeselect={() =>
									setAttributes({ effect: 'fade' })
								}
								panelId={clientId}
							>
								<SelectControl
									label={__('Effect', 'visual-portfolio')}
									help={__(
										'How the content appears above the image. Fly follows the side the pointer came in from.',
										'visual-portfolio'
									)}
									value={effect}
									options={getEffectSelectOptions()}
									onChange={(value) =>
										setAttributes({ effect: value })
									}
								/>
							</ToolsPanelItem>
							<ToolsPanelItem
								label={__('Show content', 'visual-portfolio')}
								isShownByDefault
								hasValue={() => showContent !== 'hover'}
								onDeselect={() =>
									setAttributes({ showContent: 'hover' })
								}
								panelId={clientId}
							>
								<SelectControl
									label={__(
										'Show content',
										'visual-portfolio'
									)}
									help={__(
										'When the overlay and the blocks on it are drawn. Touch screens show them whatever this says.',
										'visual-portfolio'
									)}
									value={showContent}
									options={SHOW_CONTENT_OPTIONS}
									onChange={(value) =>
										setAttributes({ showContent: value })
									}
								/>
							</ToolsPanelItem>
							<ToolsPanelItem
								label={__('Image size', 'visual-portfolio')}
								isShownByDefault
								hasValue={() => sizeSlug !== 'large'}
								onDeselect={() =>
									setAttributes({ sizeSlug: 'large' })
								}
								panelId={clientId}
							>
								<SelectControl
									label={__('Image size', 'visual-portfolio')}
									value={sizeSlug}
									options={imageSizeOptions}
									onChange={(value) =>
										setAttributes({ sizeSlug: value })
									}
								/>
							</ToolsPanelItem>
							{imageUrl && (
								<ToolsPanelItem
									label={__(
										'Focal point',
										'visual-portfolio'
									)}
									hasValue={() => !!focalPoint}
									onDeselect={() =>
										setAttributes({ focalPoint: undefined })
									}
									panelId={clientId}
								>
									<FocalPointPicker
										label={__(
											'Focal point',
											'visual-portfolio'
										)}
										help={__(
											'Overrides the focal point stored with each image.',
											'visual-portfolio'
										)}
										url={imageUrl}
										value={activeFocalPoint}
										onChange={(value) =>
											setAttributes({ focalPoint: value })
										}
									/>
								</ToolsPanelItem>
							)}
							<ToolsPanelItem
								label={__('On click', 'visual-portfolio')}
								isShownByDefault
								hasValue={() => 'none' !== clickAction}
								onDeselect={() =>
									setAttributes({ clickAction: 'none' })
								}
								panelId={clientId}
							>
								<SelectControl
									label={__('On click', 'visual-portfolio')}
									help={__(
										'Covers the whole item with a link, and gives the keyboard something to focus so the content can be reached.',
										'visual-portfolio'
									)}
									value={clickAction}
									options={getClickActions(
										context['vp/queryType'],
										clickAction
									)}
									onChange={(value) =>
										setAttributes({ clickAction: value })
									}
								/>
							</ToolsPanelItem>
							{followsLink(clickAction) && (
								<>
									<ToolsPanelItem
										label={__(
											'Open in new tab',
											'visual-portfolio'
										)}
										hasValue={() => linkTarget === '_blank'}
										onDeselect={() =>
											setAttributes({
												linkTarget: '_self',
											})
										}
										panelId={clientId}
									>
										<ToggleControl
											label={__(
												'Open in new tab',
												'visual-portfolio'
											)}
											checked={linkTarget === '_blank'}
											onChange={(value) =>
												setAttributes({
													linkTarget: value
														? '_blank'
														: '_self',
												})
											}
										/>
									</ToolsPanelItem>
									<ToolsPanelItem
										label={__(
											'Link rel',
											'visual-portfolio'
										)}
										hasValue={() => !!rel}
										onDeselect={() =>
											setAttributes({ rel: '' })
										}
										panelId={clientId}
									>
										<TextControl
											label={__(
												'Link rel',
												'visual-portfolio'
											)}
											value={rel}
											onChange={(value) =>
												setAttributes({ rel: value })
											}
										/>
									</ToolsPanelItem>
								</>
							)}
							{[...extraSettings, ...teasers].map(
								({ name, Item }) => (
									<Item
										key={name}
										attributes={attributes}
										setAttributes={setAttributes}
										clientId={clientId}
									/>
								)
							)}
							<FormatBadgeSettings
								attributes={attributes}
								setAttributes={setAttributes}
								panelId={clientId}
								queryType={context['vp/queryType']}
							/>
						</ToolsPanel>
					</InspectorControls>
				</>
			)}
			<div {...blockProps}>
				<div className="wp-block-visual-portfolio-item-cover__media">
					{imageUrl ? (
						<img
							className="wp-block-visual-portfolio-item-cover__image-background"
							src={imageUrl}
							alt={itemImgAlt || ''}
							style={imageStyles}
							onLoad={(event) =>
								setNaturalRatio(
									`${event.target.naturalWidth}/${event.target.naturalHeight}`
								)
							}
						/>
					) : (
						<span
							className="wp-block-visual-portfolio-item-cover__image-background"
							style={{ background: 'currentcolor', opacity: 0.1 }}
							aria-hidden="true"
						/>
					)}
					{hasOverlay(overlay) && (
						<ItemOverlay
							className={OVERLAY_CLASS}
							overlay={overlay}
						/>
					)}
					{showFormatBadge && (
						<ItemFormatBadge
							format={itemFormat}
							position={formatBadgePosition}
							formats={formatBadgeFormats}
						/>
					)}
				</div>
				{/* No link element here: it covers the cover on the front end,
				    and in the editor that is every click meant for a block. */}
				<div {...innerBlocksProps}>
					{innerBlocksProps.children}
					{/* Last, so that the blocks keep the places the staggering
					    counts. The overlay is the background of the panel
					    rather than a box of its own, so that a state moves it
					    and the blocks together. */}
					{hasOverlay(hoverOverlay) && (
						<ItemOverlay
							className={OVERLAY_CLASS}
							overlay={hoverOverlay}
							isHover
						/>
					)}
				</div>
			</div>
		</>
	);
}
