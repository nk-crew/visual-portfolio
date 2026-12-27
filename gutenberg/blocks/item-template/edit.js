/**
 * WordPress dependencies
 */
import {
	BlockContextProvider,
	BlockControls,
	BlockVerticalAlignmentToolbar,
	store as blockEditorStore,
	InspectorControls,
	useBlockEditContext,
	__experimentalUseBlockPreview as useBlockPreview,
	useBlockProps,
	useInnerBlocksProps,
	useSettings,
} from '@wordpress/block-editor';
import { Spinner } from '@wordpress/components';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import {
	memo,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import { __, sprintf } from '@wordpress/i18n';
/**
 * Internal dependencies
 */
import { PreviewReportContext } from '../../extensions/gallery-status/context';
import { useIsInSyncedTemplate } from '../../extensions/saved-layout-sync/context';
import getBlockGapValue, { getScreenBlockGaps } from '../../utils/block-gap';
import { CONTROL_BLOCKS } from '../../utils/carousel-controls';
import { useLoopOrphanWarning } from '../../utils/loop-orphan-warning';
import { useToolsPanelDropdownMenuProps } from '../../utils/tools-panel';
import { useIsPreview } from '../../utils/use-is-preview';
import { useLoopItems } from '../../utils/use-loop-items';
import { arrangeItems, getItemKey } from './arrange-items';
import CarouselPanel from './carousel-panel';
import { getCarouselInset } from './carousel-settings';
import CarouselToolbar from './carousel-toolbar';
import { getColumnsProps, getViewportBreakpoints } from './columns';
import { effectPeeks, effectTakesColumns, isDrawnEffect } from './effects';
import JustifiedPanel from './justified-panel';
import LayoutPanel, { ScreenNote } from './layout-panel';
import SkeletonItems from './skeleton-items';
import { getTileStyles, getTilesColumns } from './tiles';
import { TilesPresetsToolbarButton } from './tiles-presets';
import useEditorLayout from './use-editor-layout';
import useMoveAnimation from './use-move-animation';
import variations from './variations';

const { pro: isProPlugin } = window.VPGutenbergVariables;

const ITEM_CLASS_NAME = 'wp-block-visual-portfolio-item-template__item';

// The two boxes a carousel effect is drawn on. Rendered inside the item and
// only for an effect, the same way the render callback renders them.
const SLIDE_CLASS_NAME = 'wp-block-visual-portfolio-item-template__slide';
const CARD_CLASS_NAME = 'wp-block-visual-portfolio-item-template__card';

// The layout a gallery is, is a block variation - see `variations.js`. The
// editor draws the switcher for it, above the settings and in the block
// switcher, the same way it does for the Group block.

// Layouts whose column count is chosen rather than derived.
const COLUMN_LAYOUTS = ['grid', 'masonry', 'carousel'];

// The presets button of the block toolbar wears the icon of the layout whose
// presets they are.
const TILES_ICON = variations.find(({ name }) => 'tiles' === name).icon;

// The screens the editor previews, by the names it calls its devices. A
// count of columns and a tiles pattern for one of them are Pro's: set the way
// the editor styles a block for a screen, with Responsive styles on and the
// View switched to that screen, in the Layout panel. Without Pro the panel
// says so, once.
const SCREENS = {
	Tablet: 'tablet',
	Mobile: 'mobile',
};

const TEMPLATE = [
	['visual-portfolio/item-image', { aspectRatio: '1', clickAction: 'popup' }],
	[
		'visual-portfolio/item-title',
		{ style: { typography: { textAlign: 'center' } } },
	],
];

// Picture blocks that crop the item to a shape of their own.
const SHAPED_BLOCKS = [
	'visual-portfolio/item-image',
	'visual-portfolio/item-cover',
];

/**
 * What an item template that has no items says instead.
 *
 * @param {string}      queryType  - selected source.
 * @param {Object}      postsQuery - `postsQuery` of the loop.
 * @param {string|undefined} error - message of a request that failed.
 * @param {boolean}     hasNoResults - whether the loop has a No Results block.
 * @return {string} message.
 */
function getEmptyMessage(queryType, postsQuery, error, hasNoResults) {
	// A refused request is not an empty gallery: a security plugin or a
	// firewall may block the editor's request.
	if (error) {
		return sprintf(
			// translators: %s: the reason the request failed.
			__('The items could not be loaded: %s', 'visual-portfolio'),
			error
		);
	}

	if ('posts' === queryType && postsQuery?.relatedToCurrent) {
		return hasNoResults
			? __(
					'Nothing shares a category with this one yet, so visitors see the No Results block. Choose a category, or publish more in it.',
					'visual-portfolio'
				)
			: __(
					'Nothing shares a category with this one yet, so visitors do not see this gallery. Choose a category, or publish more in it.',
					'visual-portfolio'
				);
	}

	return 'posts' === queryType
		? __(
				'No items to show. Publish some, or change the source or the filters in the Gallery Loop settings.',
				'visual-portfolio'
			)
		: __('No results found.', 'visual-portfolio');
}

/**
 * Turn a REST item into the block context of a single gallery item.
 *
 * The endpoint leaves the `vp/` namespace off gallery keys and adds image sizes
 * for the editor to pick from. Core post context keeps its original keys.
 *
 * @param {Object} item - item from the REST response.
 * @return {Object} block context.
 */
function getItemContext(item) {
	const { imageSizes, postId = null, postType = null, ...values } = item;
	const context = { postId, postType, 'vp/itemImageSizes': imageSizes || {} };

	Object.keys(values).forEach((key) => {
		context[`vp/${key}`] = values[key];
	});

	return context;
}

/**
 * The one item whose inner blocks are editable.
 *
 * @param {Object}  props        - component props.
 * @param {Object}  props.style   - placement of the item, when the layout gives it one.
 * @param {boolean} props.effect  - whether a carousel effect is playing.
 * @param {number}  props.index   - place of the item in the list.
 * @param {string}  props.itemKey - key of the item, see `getItemKey()`.
 * @return {Element} component.
 */
function ItemTemplateInnerBlocks({ style, effect, index, itemKey }) {
	const { clientId } = useBlockEditContext();
	const isSynced = useIsInSyncedTemplate(clientId);
	const innerBlocksProps = useInnerBlocksProps(
		effect
			? { className: CARD_CLASS_NAME }
			: { className: ITEM_CLASS_NAME, style },
		{
			// With the structure locked, core would reset the items to the
			// template; a synced template's structure is the layout's.
			template: isSynced ? undefined : TEMPLATE,
			templateLock: isSynced ? 'all' : undefined,
			__unstableDisableLayoutClassNames: true,
		}
	);

	if (!effect) {
		return <li {...innerBlocksProps} data-vp-item-key={itemKey} />;
	}

	return (
		<li
			className={ITEM_CLASS_NAME}
			style={{ ...style, '--vp-slide-index': index }}
			data-vp-item-key={itemKey}
		>
			<div className={SLIDE_CLASS_NAME}>
				<div {...innerBlocksProps} />
			</div>
		</li>
	);
}

/**
 * The frame a carousel is drawn inside.
 *
 * The list itself scrolls, so it is the one box of a carousel that stays
 * put, and the same box the render callback prints. A control dropped into
 * the template is laid over the slides against this box: on the page it is
 * printed inside the frame, and in the editor it is drawn inside the item
 * being edited - the one place the block editor can put it - with nothing
 * positioned between the two.
 *
 * The room a container keeps is carried here rather than on the list, the
 * same way the render callback prints it: the list inherits it, and so do the
 * controls pinned to the frame.
 *
 * @param {Object}  props          - component props.
 * @param {Element} props.children - the list itself.
 * @param {string}  props.inset    - room kept beside the slides.
 * @return {Element} component.
 */
function CarouselFrame({ children, inset }) {
	return (
		<div
			className="wp-block-visual-portfolio-item-template__carousel-frame"
			style={{ '--vp-carousel-inset': inset }}
		>
			{children}
		</div>
	);
}

/**
 * A read-only copy of the inner blocks, rendered with the context of its item.
 *
 * @param {Object}   props                         - component props.
 * @param {Array}    props.blocks                  - inner blocks of the template.
 * @param {string}   props.blockContextId          - key of the item this copy shows, see `getItemKey()`.
 * @param {Function} props.setActiveBlockContextId - makes this item the editable one.
 * @param {boolean}  props.isHidden                - whether the editable item took its place.
 * @param {Object}   props.style                   - placement of the item, when the layout gives it one.
 * @return {Element} component.
 */
function ItemTemplateBlockPreview({
	blocks,
	blockContextId,
	setActiveBlockContextId,
	isHidden,
	style,
	effect,
	index,
}) {
	const blockPreviewProps = useBlockPreview({
		blocks,
		props: {
			className: effect
				? `wp-block-visual-portfolio-item-template__preview ${CARD_CLASS_NAME}`
				: 'wp-block-visual-portfolio-item-template__preview',
		},
	});

	const handleOnClick = () => {
		setActiveBlockContextId(blockContextId);
	};

	const preview = (
		<>
			{/* biome-ignore lint/a11y/useSemanticElements: a button cannot hold the block markup it previews, and the preview is what has to be pressed. */}
			<div
				{...blockPreviewProps}
				tabIndex={0}
				role="button"
				onClick={handleOnClick}
				onKeyPress={handleOnClick}
			/>
		</>
	);

	return (
		<li
			className={ITEM_CLASS_NAME}
			style={{
				...style,
				display: isHidden ? 'none' : undefined,
				...(effect ? { '--vp-slide-index': index } : null),
			}}
			data-vp-item-key={blockContextId}
		>
			{effect ? (
				<div className={SLIDE_CLASS_NAME}>{preview}</div>
			) : (
				preview
			)}
		</li>
	);
}

const MemoizedItemTemplateBlockPreview = memo(ItemTemplateBlockPreview);

export default function BlockEdit({
	attributes,
	setAttributes,
	context,
	clientId,
}) {
	const dropdownMenuProps = useToolsPanelDropdownMenuProps();
	const {
		layoutType,
		layoutColumnsMode,
		layoutColumnCount,
		layoutMinimumColumnWidth,
		layoutAutoFit,
		layoutTiles,
		verticalAlignment,
		justifiedRowHeight,
		justifiedRowHeightTolerance,
		justifiedMaxRowsCount,
		justifiedLastRow,
		carouselAutoWidth,
		carouselSnapAlign,
		carouselFreeScroll,
		carouselEffect,
		carouselPeek,
		carouselEdgeFade,
		carouselSlideHeight,
		carouselStretchSlides,
	} = attributes;
	const registry = useRegistry();
	const { updateBlockAttributes } = useDispatch(blockEditorStore);
	const previousLayoutType = useRef(layoutType);

	// A masonry stacks items of their own heights, and an aspect ratio on the
	// picture would crop every item to one shape, so the grid the user left
	// would stay. The ratio is cleared once, as its own undo step, when the
	// user picks masonry: a ratio set after that is theirs to keep. A change
	// that is not persistent (Saved Layout sync, undo, redo) clears nothing.
	useEffect(() => {
		const previous = previousLayoutType.current;
		previousLayoutType.current = layoutType;

		const { getBlocks, isLastBlockChangePersistent } =
			registry.select(blockEditorStore);

		if (
			'masonry' !== layoutType ||
			'masonry' === previous ||
			!isLastBlockChangePersistent()
		) {
			return;
		}

		const shaped = [];
		const visit = (blocks) =>
			blocks.forEach((block) => {
				if (
					SHAPED_BLOCKS.includes(block.name) &&
					block.attributes.aspectRatio
				) {
					shaped.push(block.clientId);
				}

				visit(block.innerBlocks);
			});

		visit(getBlocks(clientId));

		if (shaped.length) {
			updateBlockAttributes(shaped, { aspectRatio: '' });
		}
	}, [layoutType, clientId, registry, updateBlockAttributes]);
	// Which screen a count of its own is being set for: whichever one the
	// editor is previewing. A view of the editor rather than anything saved
	// with the post - and only a screen the theme has a breakpoint for, since
	// the editor previews no other.
	const deviceType = useSelect(
		(select) =>
			select('core/editor')?.getDeviceType?.() ??
			select('core/edit-post')?.__experimentalGetPreviewDeviceType?.() ??
			select('core/edit-site')?.__experimentalGetPreviewDeviceType?.() ??
			'Desktop',
		[]
	);
	const [viewport] = useSettings('viewport');
	const breakpoints = useMemo(
		() => getViewportBreakpoints(viewport),
		[viewport]
	);
	// The screen being previewed, when the theme has a breakpoint for it.
	const screen = breakpoints[SCREENS[deviceType]] ? SCREENS[deviceType] : '';
	const {
		'vp/queryType': queryType,
		'vp/baseQuery': baseQuery,
		'vp/postsQuery': postsQuery,
		'vp/imagesQuery': imagesQuery,
		'vp/sourceQuery': sourceQuery,
		'vp/previewQuery': previewQuery,
	} = context;

	useLoopOrphanWarning('visual-portfolio/item-template', context);

	const isPreview = useIsPreview();

	const [activeBlockContextId, setActiveBlockContextId] = useState();

	// Everything the endpoint needs, and the only thing that should trigger it.
	// Memoised on the attribute identities, so a gallery with hundreds of images
	// is not rebuilt on every render.
	//
	// A pattern chooser hands its own source down through `vp/previewQuery`, so
	// every pattern is previewed with the gallery the user has already picked
	// rather than with whatever the pattern was written against. It is the
	// mechanic the core Query block uses for `previewPostType`: plain block
	// context, injected around the list and never declared by any parent.
	const query = useMemo(
		() =>
			previewQuery || {
				queryType,
				baseQuery: { perPage: baseQuery?.perPage },
				postsQuery,
				imagesQuery,
				// Where a third-party source keeps its settings. Without it the
				// preview asks for a source it gives no options to.
				sourceQuery,
			},
		[
			previewQuery,
			queryType,
			baseQuery?.perPage,
			postsQuery,
			imagesQuery,
			sourceQuery,
		]
	);

	const { items, isLoading, answeredQuery, error } = useLoopItems(query);
	const reportPreview = useContext(PreviewReportContext);

	useEffect(() => {
		reportPreview?.({ error, isLoading });

		return () => reportPreview?.(null);
	}, [reportPreview, error, isLoading]);

	// The read-only copies show the item and nothing else: a carousel control
	// dropped in the template is drawn once, by the item being edited.
	const blocks = useSelect(
		(select) =>
			select(blockEditorStore)
				.getBlocks(clientId)
				.filter((block) => !CONTROL_BLOCKS.includes(block.name)),
		[clientId]
	);

	const hasNoResults = useSelect(
		(select) => {
			const {
				getBlockRootClientId,
				getClientIdsOfDescendants,
				getBlockName,
			} = select(blockEditorStore);

			return getClientIdsOfDescendants(
				getBlockRootClientId(clientId)
			).some(
				(id) => 'visual-portfolio/loop-no-results' === getBlockName(id)
			);
		},
		[clientId]
	);

	const answeredContexts = useMemo(() => items.map(getItemContext), [items]);

	const arrangedContexts = useMemo(
		() => arrangeItems({ items: answeredContexts, answeredQuery, query }),
		[answeredContexts, answeredQuery, query]
	);
	const blockContexts = arrangedContexts || answeredContexts;
	const isWaiting = isLoading && !arrangedContexts;

	const isImages = 'images' === query.queryType;
	const itemKeys = useMemo(() => {
		const keys = blockContexts.map((blockContext) =>
			getItemKey(blockContext, isImages)
		);

		return new Set(keys).size === keys.length
			? keys
			: blockContexts.map((blockContext) =>
					getItemKey(blockContext, false)
				);
	}, [blockContexts, isImages]);

	// The selected item can disappear when the query changes, and an id nothing
	// matches would leave the template without an editable item. The item that
	// took its place inherits it: an image cropped or replaced from the toolbar
	// is a new item to the endpoint, standing exactly where the old one stood,
	// and the block being edited must not jump away from it.
	// The item edited last is followed too, so the one edited without being
	// picked - the first, until another is clicked - stays with its image
	// when the image moves.
	const activeIndexRef = useRef(0);
	const activeKeyRef = useRef();
	const pickedIndex = itemKeys.indexOf(activeBlockContextId);
	const activeIndex =
		-1 !== pickedIndex
			? pickedIndex
			: itemKeys.indexOf(activeKeyRef.current);

	if (-1 !== activeIndex) {
		activeIndexRef.current = activeIndex;
	}

	const activeContextId =
		itemKeys[activeIndex] ??
		itemKeys[activeIndexRef.current] ??
		itemKeys[0];

	activeKeyRef.current = activeContextId;

	// A preview has no one to tell about an empty source, and is what shows a
	// layout: the inserter previews a pattern with no images of its own.
	const isEmpty = !isLoading && !isPreview && !blockContexts.length;

	// As many shapes as the gallery is about to hold, within reason.
	const skeletonCount = Math.max(
		1,
		Math.min(12, parseInt(baseQuery?.perPage, 10) || 6)
	);

	// The pattern the preview is drawn with. A screen may have a pattern of
	// its own - Pro gives a tablet and a phone one - and the preview of that
	// screen draws it, the way it draws that screen's column count. The
	// settings keep editing the desktop's.
	const previewTiles = useMemo(
		() =>
			applyFilters('vpf.itemTemplateTiles', layoutTiles, {
				attributes,
				deviceType,
			}),
		[layoutTiles, attributes, deviceType]
	);

	// An effect that spreads one slide over the width of the gallery owns that
	// width, so the preview draws it the way the page will and the control that
	// would fight it is not offered.
	const singleSlide =
		'carousel' === layoutType && !effectTakesColumns(carouselEffect);

	// The columns the preview is drawn with. A screen may have a count of its
	// own - Pro gives a tablet and a phone one - which rides along under
	// `layoutColumnCountTablet` and `layoutColumnCountMobile`, the two keys
	// `getColumnsProps` draws a screen's count from.
	const previewColumns = useMemo(
		() =>
			applyFilters(
				'vpf.itemTemplateColumns',
				{
					layoutColumnsMode,
					layoutColumnCount,
					layoutMinimumColumnWidth,
					layoutAutoFit,
				},
				{ attributes, deviceType, singleSlide }
			),
		[
			layoutColumnsMode,
			layoutColumnCount,
			layoutMinimumColumnWidth,
			layoutAutoFit,
			attributes,
			deviceType,
			singleSlide,
		]
	);

	// Tiles carry their columns in the notation, so that is where the layout
	// reads them.
	const tileStyles = useMemo(
		() => ('tiles' === layoutType ? getTileStyles(previewTiles) : []),
		[layoutType, previewTiles]
	);
	const tilesColumns = useMemo(
		() => ('tiles' === layoutType ? getTilesColumns(previewTiles) : 0),
		[layoutType, previewTiles]
	);
	// An effect that lays the slides out itself leaves no edge for the next
	// one to show at, so its peek is greyed the same way, and not drawn.
	const peekable = effectPeeks(carouselEffect);

	// Tiles carry their columns in the notation, so that is where the layout
	// reads them, whatever the columns controls say. The counts for the
	// narrower screens go along, so a Tablet or Mobile preview draws the
	// gallery the way that screen will see it.
	const columnsProps = useMemo(
		() =>
			getColumnsProps(
				{
					...previewColumns,
					layoutType,
					layoutColumnsMode: singleSlide
						? 'manual'
						: previewColumns.layoutColumnsMode,
					layoutColumnCount: singleSlide
						? 1
						: tilesColumns || previewColumns.layoutColumnCount,
					layoutColumnCountTablet: singleSlide
						? 0
						: previewColumns.layoutColumnCountTablet,
					layoutColumnCountMobile: singleSlide
						? 0
						: previewColumns.layoutColumnCountMobile,
				},
				getBlockGapValue(attributes.style?.spacing?.blockGap),
				getBlockGapValue(attributes.style?.spacing?.blockGap, 'top'),
				getScreenBlockGaps(attributes.style)
			),
		[
			layoutType,
			previewColumns,
			tilesColumns,
			singleSlide,
			attributes.style,
		]
	);

	// The catalogue of the tiles picker, which Pro and themes extend through
	// `vpf_loop_tiles_presets`. It travels alongside the editor bundle: the
	// editor hands the block editor a fixed list of settings and drops
	// everything else, so this cannot be one of them.
	const tilesPresets = window.VPGalleryTilesPresets || [];

	// Every class the render callback puts on the list, so the preview is the
	// same layout the page will be - free scrolling and the effects included,
	// which used to be front end only and made the carousel preview a lie.
	const layoutClasses = useMemo(() => {
		if (isEmpty) {
			return '';
		}

		const classes = [`vp-layout-${layoutType}`];

		// The classes the layout library styles, as the page prints them.
		if ('justified' === layoutType) {
			classes.push('re-justified');
		} else if ('masonry' === layoutType) {
			classes.push('re-masonry');
		}

		if ('grid' === layoutType && verticalAlignment) {
			classes.push(`are-vertically-aligned-${verticalAlignment}`);
		}

		if ('carousel' === layoutType) {
			if (carouselAutoWidth) {
				classes.push('vp-carousel-auto-width');
			}

			if (carouselFreeScroll) {
				classes.push('vp-carousel-free-scroll');
			}

			if (carouselEdgeFade) {
				classes.push('vp-carousel-edge-fade');
			}

			if ('center' === carouselSnapAlign) {
				classes.push('vp-carousel-snap-center');
			}

			if (carouselStretchSlides) {
				classes.push('vp-carousel-stretch-slides');
			}

			if (isDrawnEffect(carouselEffect)) {
				classes.push('vp-carousel-effect');
				classes.push(`vp-carousel-${carouselEffect}`);
			}
		}

		return classes.join(' ');
	}, [
		isEmpty,
		layoutType,
		verticalAlignment,
		carouselAutoWidth,
		carouselFreeScroll,
		carouselEdgeFade,
		carouselSnapAlign,
		carouselStretchSlides,
		carouselEffect,
	]);

	// A carousel effect is drawn on two boxes inside the item, and only a
	// carousel has them.
	const slideEffect =
		'carousel' === layoutType && isDrawnEffect(carouselEffect);

	// Justified and masonry are measured by a library on both sides.
	const listRef = useEditorLayout({
		layoutType,
		justified: {
			rowHeightTolerance: justifiedRowHeightTolerance,
			maxRowsCount: justifiedMaxRowsCount,
			lastRow: justifiedLastRow,
		},
		itemsCount: blockContexts.length,
		signature: `${columnsProps.className}|${JSON.stringify(columnsProps.style)}|${justifiedRowHeight}|${justifiedRowHeightTolerance}|${justifiedMaxRowsCount}|${justifiedLastRow}|${carouselEffect}|${itemKeys.join(',')}`,
	});

	useMoveAnimation(listRef, itemKeys, !slideEffect);

	// The layout describes a list of items; the empty state is a single notice
	// and would be laid out into the first column of a grid.
	const blockProps = useBlockProps(
		isEmpty
			? {}
			: {
					ref: listRef,
					className:
						`${layoutClasses} ${columnsProps.className}`.trim(),
					style: {
						...columnsProps.style,
						'--vp-layout-row-height': `${justifiedRowHeight}px`,
						'--vp-carousel-snap-align': carouselSnapAlign,
						'--vp-carousel-peek': `${peekable ? Math.max(0, Math.min(200, carouselPeek)) : 0}px`,
						'--vp-carousel-slide-height':
							carouselSlideHeight || undefined,
						// A preview rests where the carousel starts, and the
						// end that has been reached carries no fade.
						'--vp-carousel-fade-left': carouselEdgeFade
							? '0px'
							: undefined,
					},
				}
	);

	// Layouts whose column count is chosen rather than derived, and an effect
	// that spreads one slide over the gallery is not one of them.
	const hasColumns = COLUMN_LAYOUTS.includes(layoutType) && !singleSlide;

	// Two of the widths are the theme's own - what `theme.json` declares as its
	// content and wide sizes, read the way the editor reads every setting, so a
	// block-level override counts too. The menu says what each one comes to,
	// the line core's alignment menu carries under every name, and the page
	// holds the slides to the same numbers through the custom properties the
	// theme prints them under.
	const [contentSize, wideSize] = useSettings(
		'layout.contentSize',
		'layout.wideSize'
	);

	const inspectorControls = (
		<>
			<InspectorControls>
				{(hasColumns || 'tiles' === layoutType) && (
					<LayoutPanel
						attributes={attributes}
						setAttributes={setAttributes}
						dropdownMenuProps={dropdownMenuProps}
						hasColumns={hasColumns}
						tilesPresets={tilesPresets}
					/>
				)}
				{'justified' === layoutType && (
					<JustifiedPanel
						attributes={attributes}
						setAttributes={setAttributes}
						dropdownMenuProps={dropdownMenuProps}
					/>
				)}
				{'carousel' === layoutType && (
					<CarouselPanel
						attributes={attributes}
						setAttributes={setAttributes}
						dropdownMenuProps={dropdownMenuProps}
					/>
				)}
			</InspectorControls>
			{!isProPlugin &&
				screen &&
				((hasColumns && 'auto' !== layoutColumnsMode) ||
					'tiles' === layoutType) && (
					<ScreenNote clientId={clientId} layoutType={layoutType} />
				)}
		</>
	);

	// Where the slides of a carousel come to rest, and the width they rest
	// inside, switched where the editor keeps its other view and width
	// switchers. The layout itself is a block variation and needs nothing here.
	const blockControls = (
		<BlockControls group="block">
			{'grid' === layoutType && (
				<BlockVerticalAlignmentToolbar
					value={verticalAlignment}
					onChange={(value) =>
						setAttributes({ verticalAlignment: value })
					}
				/>
			)}
			{'tiles' === layoutType && (
				<TilesPresetsToolbarButton
					icon={TILES_ICON}
					presets={tilesPresets}
					value={layoutTiles}
					onChange={(value) => setAttributes({ layoutTiles: value })}
				/>
			)}
			{'carousel' === layoutType && (
				<CarouselToolbar
					attributes={attributes}
					setAttributes={setAttributes}
					contentSize={contentSize}
					wideSize={wideSize}
				/>
			)}
		</BlockControls>
	);

	// A carousel is drawn inside a frame, and only a carousel has one.
	const withChrome = (list) =>
		'carousel' === layoutType ? (
			<CarouselFrame inset={getCarouselInset(attributes)}>
				{list}
			</CarouselFrame>
		) : (
			list
		);

	// A gallery that resolves to nothing is a content source problem, and the
	// source lives on the parent block.
	if (isEmpty) {
		return (
			<>
				{blockControls}
				{inspectorControls}
				<p {...blockProps}>
					{getEmptyMessage(
						queryType,
						postsQuery,
						error?.message,
						hasNoResults
					)}
				</p>
			</>
		);
	}

	// A gallery that has not fetched its items yet is a list of nothing, and an
	// empty list is what the editor would flash on every settings change. The
	// shapes stand in until the items land.
	if ((isLoading || isPreview) && !blockContexts.length) {
		// A grid is cut to the ratio of its pictures, and so are its shapes.
		const ratio =
			'grid' === layoutType &&
			blocks.find(({ name }) => SHAPED_BLOCKS.includes(name))?.attributes
				.aspectRatio;

		return (
			<>
				{blockControls}
				{inspectorControls}
				{withChrome(
					<ul {...blockProps} aria-busy="true">
						<SkeletonItems
							count={skeletonCount}
							styles={
								ratio && 'auto' !== ratio
									? [{ aspectRatio: ratio }]
									: tileStyles
							}
						/>
					</ul>
				)}
			</>
		);
	}

	return (
		<>
			{blockControls}
			{inspectorControls}
			{withChrome(
				<ul {...blockProps} aria-busy={isWaiting || undefined}>
					{/* Out of the flow, so a settings change never moves the
				    gallery under the pointer that is still changing it. A
				    list item rather than a sibling: the list is the block
				    element, and the layout library leaves a child out of
				    the flow out of its rows and lanes. */}
					{isWaiting ? (
						<li
							className="wp-block-visual-portfolio-item-template__editor-spinner"
							aria-hidden="true"
						>
							<Spinner />
						</li>
					) : null}

					{blockContexts.map((blockContext, index) => {
						const itemKey = itemKeys[index];
						// Nothing is edited inside a block preview, so no item
						// there is the editable one.
						const isActive =
							!isPreview && itemKey === activeContextId;

						// The tiles pattern repeats over the items, so an item is
						// placed by where it falls inside one repetition.
						const style = tileStyles.length
							? tileStyles[index % tileStyles.length]
							: undefined;

						return (
							<BlockContextProvider
								key={itemKey}
								value={blockContext}
							>
								{isActive ? (
									<ItemTemplateInnerBlocks
										style={style}
										effect={slideEffect}
										index={index}
										itemKey={itemKey}
									/>
								) : null}

								{/* Kept mounted under the active item as well: it is
							    what the next item reuses when the selection moves. */}
								<MemoizedItemTemplateBlockPreview
									blocks={blocks}
									blockContextId={itemKey}
									setActiveBlockContextId={
										setActiveBlockContextId
									}
									isHidden={isActive}
									style={style}
									effect={slideEffect}
									index={index}
								/>
							</BlockContextProvider>
						);
					})}
				</ul>
			)}
		</>
	);
}
