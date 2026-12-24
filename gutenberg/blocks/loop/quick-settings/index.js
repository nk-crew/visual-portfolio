import {
	store as blockEditorStore,
	__experimentalSpacingSizesControl as SpacingSizesControl,
} from '@wordpress/block-editor';
import { createBlock, getBlockVariations } from '@wordpress/blocks';
import {
	PanelBody,
	RangeControl,
	SelectControl,
	ToggleControl,
	__experimentalToggleGroupControl as ToggleGroupControl,
	__experimentalToggleGroupControlOption as ToggleGroupControlOption,
	__experimentalToggleGroupControlOptionIcon as ToggleGroupControlOptionIcon,
	__experimentalVStack as VStack,
} from '@wordpress/components';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import { applyFilters } from '@wordpress/hooks';
import { __ } from '@wordpress/i18n';

import { getProLabel, ProLine } from '../../../components/pro-teaser';
import { followsLink, getClickActions } from '../../../utils/click-actions';
import { loopSourceSupports } from '../../../utils/loop-source-supports';
import { effectTakesColumns } from '../../item-template/effects';
import {
	MaximumColumnsControl,
	MinimumColumnWidthControl,
} from '../../item-template/layout-panel';
import { TilesPresetsSelect } from '../../item-template/tiles-presets';
import {
	findControl,
	getItemTemplate,
	getPagination,
	getPicture,
	ITEM_TEMPLATE,
	setControl,
	setPagination,
} from './structure';

const { pro: isProPlugin } = window.VPGutenbergVariables;

const PER_PAGE_ALL = -1;
const PER_PAGE_DEFAULT = 6;

// The layouts the panel switches between. A carousel is a layout of its own,
// with arrows and dots the others lack: it is offered to a carousel only, and
// Change layout makes one.
const LAYOUTS = ['grid', 'masonry', 'tiles', 'justified'];
const COLUMN_LAYOUTS = ['grid', 'masonry', 'carousel'];
const MAX_COLUMN_COUNT = 6;

// The shapes a picture of a grid or a carousel is cropped to, as the core
// aspect ratio control names them. A masonry, the tiles and a justified wall
// size their pictures themselves.
const SHAPED_LAYOUTS = ['grid', 'carousel'];
const SHAPES = [
	{ value: '', label: __('Original', 'visual-portfolio') },
	{ value: '1', label: __('Square - 1:1', 'visual-portfolio') },
	{ value: '4/3', label: __('Standard - 4:3', 'visual-portfolio') },
	{ value: '3/2', label: __('Classic - 3:2', 'visual-portfolio') },
	{ value: '16/9', label: __('Wide - 16:9', 'visual-portfolio') },
	{ value: '3/4', label: __('Portrait - 3:4', 'visual-portfolio') },
];

/**
 * Whether the blocks of a loop are out of reach: it is a locked section, or it
 * sits in one, and nobody is editing it through Edit pattern.
 *
 * @param {string} clientId - loop client id.
 * @return {boolean} whether the loop shows its quick settings.
 */
export function useIsLocked(clientId) {
	return useSelect(
		(select) => {
			const { getBlockOrder, getBlockEditingMode } =
				select(blockEditorStore);
			const [first] = getBlockOrder(clientId);

			return !!first && 'default' !== getBlockEditingMode(first);
		},
		[clientId]
	);
}

/**
 * A line in place of a control whose blocks were rearranged by hand.
 *
 * @param {Object} props          - component props.
 * @param {string} props.children - what was changed.
 * @return {Element} component.
 */
function ChangedNote({ children }) {
	return <p className="components-base-control__help">{children}</p>;
}

/**
 * The layout of the items and its one main size.
 *
 * @param {Object} props          - component props.
 * @param {string} props.clientId - loop client id.
 * @return {Element|null} component.
 */
export function LayoutPanel({ clientId }) {
	const template = useSelect(
		(select) =>
			getItemTemplate(select(blockEditorStore).getBlocks(clientId)),
		[clientId]
	);
	const { updateBlockAttributes } = useDispatch(blockEditorStore);

	if (!template) {
		return (
			<PanelBody title={__('Layout', 'visual-portfolio')}>
				<ChangedNote>
					{__(
						'This gallery has more than one set of items. Change their layout with Edit pattern.',
						'visual-portfolio'
					)}
				</ChangedNote>
			</PanelBody>
		);
	}

	const {
		layoutType,
		layoutColumnsMode,
		layoutColumnCount,
		layoutMinimumColumnWidth,
		layoutTiles,
		justifiedRowHeight,
		carouselEffect,
		carouselAutoplay,
		style,
	} = template.attributes;
	const set = (values) => updateBlockAttributes(template.clientId, values);
	const isCarousel = 'carousel' === layoutType;

	// An effect that spreads one slide over the gallery has no count to set,
	// as the item template's own panel says.
	const hasColumns =
		COLUMN_LAYOUTS.includes(layoutType) &&
		(!isCarousel || effectTakesColumns(carouselEffect));

	// One gap both ways. Axes set apart in Edit pattern stay there.
	const gap = style?.spacing?.blockGap;
	const isSplitGap = 'object' === typeof gap && gap?.top !== gap?.left;
	const gapValue = 'object' === typeof gap ? gap?.top : gap;
	const setGap = (value) =>
		set({
			style: {
				...style,
				spacing: { ...style?.spacing, blockGap: value || undefined },
			},
		});
	const { block: picture } = getPicture(template);
	const variations = getBlockVariations(ITEM_TEMPLATE);
	const layouts =
		'carousel' === layoutType ? [...LAYOUTS, layoutType] : LAYOUTS;

	return (
		<PanelBody title={__('Layout', 'visual-portfolio')}>
			<VStack spacing={4}>
				<ToggleGroupControl
					isBlock
					label={__('Layout', 'visual-portfolio')}
					hideLabelFromVision
					value={layoutType}
					onChange={(value) => set({ layoutType: value })}
				>
					{layouts.map((name) => {
						const variation = variations.find(
							(candidate) => name === candidate.name
						);

						return (
							<ToggleGroupControlOptionIcon
								key={name}
								value={name}
								icon={variation?.icon}
								label={variation?.title || name}
							/>
						);
					})}
				</ToggleGroupControl>

				{hasColumns && (
					<>
						<ToggleGroupControl
							isBlock
							label={__('Columns', 'visual-portfolio')}
							help={__(
								'Auto fits as many columns as the width allows. Manual keeps the count you set.',
								'visual-portfolio'
							)}
							value={layoutColumnsMode}
							onChange={(value) =>
								set({ layoutColumnsMode: value })
							}
						>
							<ToggleGroupControlOption
								value="auto"
								label={__('Auto', 'visual-portfolio')}
							/>
							<ToggleGroupControlOption
								value="manual"
								label={__('Manual', 'visual-portfolio')}
							/>
						</ToggleGroupControl>

						{'manual' === layoutColumnsMode ? (
							<RangeControl
								label={
									isCarousel
										? __(
												'Slides per view',
												'visual-portfolio'
											)
										: __(
												'Number of columns',
												'visual-portfolio'
											)
								}
								value={layoutColumnCount}
								onChange={(value) =>
									set({ layoutColumnCount: value ?? 1 })
								}
								min={1}
								max={MAX_COLUMN_COUNT}
							/>
						) : (
							<>
								<MinimumColumnWidthControl
									value={layoutMinimumColumnWidth}
									onChange={(value) =>
										set({ layoutMinimumColumnWidth: value })
									}
								/>
								<MaximumColumnsControl
									value={layoutColumnCount}
									onChange={(value) =>
										set({ layoutColumnCount: value })
									}
								/>
							</>
						)}
					</>
				)}

				{'justified' === layoutType && (
					<RangeControl
						label={__('Row height', 'visual-portfolio')}
						help={__(
							'The height every row aims for.',
							'visual-portfolio'
						)}
						value={justifiedRowHeight}
						onChange={(value) => set({ justifiedRowHeight: value })}
						min={40}
						max={800}
					/>
				)}

				{'tiles' === layoutType && (
					<TilesPresetsSelect
						presets={window.VPGalleryTilesPresets || []}
						value={layoutTiles}
						onChange={(value) => set({ layoutTiles: value })}
					/>
				)}

				{SHAPED_LAYOUTS.includes(layoutType) && picture && (
					<SelectControl
						label={__('Image shape', 'visual-portfolio')}
						help={__(
							'The proportions every picture is cropped to.',
							'visual-portfolio'
						)}
						value={picture.attributes.aspectRatio || ''}
						options={
							SHAPES.some(
								({ value }) =>
									value ===
									(picture.attributes.aspectRatio || '')
							)
								? SHAPES
								: [
										...SHAPES,
										{
											value: picture.attributes
												.aspectRatio,
											label: picture.attributes
												.aspectRatio,
										},
									]
						}
						onChange={(value) =>
							updateBlockAttributes(picture.clientId, {
								aspectRatio: value,
							})
						}
					/>
				)}

				{isSplitGap ? null : (
					<SpacingSizesControl
						label={__('Gap between items', 'visual-portfolio')}
						values={{ top: gapValue }}
						sides={['top']}
						onChange={(next) => setGap(next?.top)}
						showSideInLabel={false}
						allowReset={false}
						minimumCustomValue={0}
					/>
				)}

				{isCarousel && (
					<ToggleControl
						label={__('Autoplay', 'visual-portfolio')}
						help={__(
							'Moves to the next slide on its own.',
							'visual-portfolio'
						)}
						checked={!!carouselAutoplay}
						onChange={(value) => set({ carouselAutoplay: value })}
					/>
				)}
			</VStack>
		</PanelBody>
	);
}

/**
 * The visitor controls a gallery can have, in the order they line up: filters
 * at the start of the row, search and sort at its end.
 *
 * Extension point. An extension adds or replaces a control through the
 * `vpf.loopQuickControls` filter, matched by `name`:
 *
 * ```js
 * addFilter( 'vpf.loopQuickControls', 'acme/rating', ( controls ) => [
 *     ...controls,
 *     {
 *         name: 'rating',
 *         label: __( 'Rating filter' ),
 *         help: __( 'Stars visitors filter the items by.' ),
 *         blockName: 'acme/rating-filter',
 *         side: 'start',
 *         create: () => createBlock( 'acme/rating-filter' ),
 *     },
 * ] );
 * ```
 *
 * - `side` is `start` (filters) or `end` (search and sort).
 * - `isMatch( block )` tells the control's block apart from other uses of the
 *   same block, such as a date filter by year from one by range.
 * - `supports` names the `loop_source_supports` control the source must
 *   support, `filter` when left out.
 * - `sources` lists the `queryType`s it is for, every source when left out.
 * - `teaser` marks a Pro control on an install without it: listed, disabled.
 *
 * @param {string} queryType - `queryType` of the loop.
 * @return {Array} control definitions.
 */
export function getVisitorControls(queryType) {
	const controls = [
		{
			name: 'category',
			label: __('Category filter', 'visual-portfolio'),
			help: __(
				'Buttons with the categories of the items.',
				'visual-portfolio'
			),
			blockName: 'visual-portfolio/loop-filter',
			side: 'start',
			// Pro points a filter at another taxonomy, such as tags: that one
			// is not the category filter.
			isMatch: (block) =>
				[undefined, '', 'category', 'portfolio_category'].includes(
					block.attributes.extensions?.facet?.by
				),
			create: () =>
				createBlock('visual-portfolio/loop-filter', {}, [
					createBlock('visual-portfolio/loop-filter-item', {
						text: __('All', 'visual-portfolio'),
					}),
				]),
		},
		{
			name: 'year',
			label: __('Year filter', 'visual-portfolio'),
			help: __(
				'Buttons with the years the items were added.',
				'visual-portfolio'
			),
			blockName: 'visual-portfolio/loop-date-filter',
			side: 'start',
			teaser: true,
		},
		{
			name: 'author',
			label: __('Author filter', 'visual-portfolio'),
			help: __('A list of the authors of the posts.', 'visual-portfolio'),
			blockName: 'visual-portfolio/loop-author-filter',
			side: 'start',
			sources: ['posts'],
			teaser: true,
		},
		{
			name: 'search',
			label: __('Search', 'visual-portfolio'),
			help: __(
				'A field that finds items by their text.',
				'visual-portfolio'
			),
			blockName: 'visual-portfolio/loop-search',
			side: 'end',
			supports: 'search',
			// The page shows the field only with Pro, which runs the search.
			teaser: true,
		},
		{
			name: 'sort',
			label: __('Sort', 'visual-portfolio'),
			help: __(
				'A menu that orders the items by date or title.',
				'visual-portfolio'
			),
			blockName: 'visual-portfolio/loop-sort',
			side: 'end',
			supports: 'sort',
			create: () => createBlock('visual-portfolio/loop-sort'),
		},
	];

	return applyFilters('vpf.loopQuickControls', controls, { queryType })
		.filter(({ teaser }) => !teaser || !isProPlugin)
		.filter(
			({ sources, supports = 'filter' }) =>
				(!sources || sources.includes(queryType)) &&
				loopSourceSupports(queryType, supports)
		);
}

/**
 * Filters, search and sort for visitors, switched on and off.
 *
 * @param {Object} props            - component props.
 * @param {Object} props.attributes - loop attributes.
 * @param {string} props.clientId   - loop client id.
 * @return {Element|null} component.
 */
export function VisitorControlsPanel({ attributes, clientId }) {
	const controls = getVisitorControls(attributes.queryType);
	const blocks = useSelect(
		(select) => select(blockEditorStore).getBlocks(clientId),
		[clientId]
	);
	const registry = useRegistry();
	const { replaceInnerBlocks } = useDispatch(blockEditorStore);

	if (!controls.length) {
		return null;
	}

	// A teaser is never switched on, but a block of it placed in Edit pattern
	// still lines up with the rest.
	const toggle = (control, isOn) => {
		const current = registry.select(blockEditorStore).getBlocks(clientId);

		replaceInnerBlocks(
			clientId,
			setControl(current, controls, control, isOn),
			false
		);
	};

	return (
		<PanelBody
			title={__('Filters and sort for visitors', 'visual-portfolio')}
		>
			<VStack spacing={4}>
				{controls.map((control) => {
					if (control.teaser) {
						return (
							<ToggleControl
								key={control.name}
								label={getProLabel(control.label)}
								help={
									<ProLine
										campaign={`quick_controls_${control.name}`}
									>
										{control.help}
									</ProLine>
								}
								checked={false}
								disabled
								onChange={() => {}}
							/>
						);
					}

					const found = findControl(blocks, control);

					return (
						<ToggleControl
							key={control.name}
							label={control.label}
							help={
								found.length > 1
									? __(
											'This gallery has several of these. Change them with Edit pattern.',
											'visual-portfolio'
										)
									: control.help
							}
							checked={found.length > 0}
							disabled={found.length > 1}
							onChange={(isOn) => toggle(control, isOn)}
						/>
					);
				})}
			</VStack>
		</PanelBody>
	);
}

/**
 * How visitors reach the items past the first page.
 *
 * An item of the Display panel, above the number of items it pages.
 *
 * @param {Object}   props            - component props.
 * @param {Object}   props.attributes - loop attributes.
 * @param {Function} props.setBase    - setter of `baseQuery` values.
 * @param {string}   props.clientId   - loop client id.
 * @return {Element} component.
 */
export function PaginationControl({ attributes, setBase, clientId }) {
	const blocks = useSelect(
		(select) => select(blockEditorStore).getBlocks(clientId),
		[clientId]
	);
	const { replaceInnerBlocks, __unstableMarkNextChangeAsNotPersistent } =
		useDispatch(blockEditorStore);
	const { kind } = getPagination(blocks);
	const label = __('Pagination', 'visual-portfolio');

	if ('changed' === kind) {
		return (
			<ChangedNote>
				{__(
					'The pagination of this gallery was changed by hand. Change it with Edit pattern.',
					'visual-portfolio'
				)}
			</ChangedNote>
		);
	}

	const perPage = attributes.baseQuery?.perPage;

	const change = (value) => {
		let count;

		if ('none' === value) {
			// A set of images is shown whole; posts keep their count, the
			// way a list of the latest few is made.
			if ('images' === attributes.queryType) {
				count = PER_PAGE_ALL;
			}
		} else if (PER_PAGE_ALL === perPage) {
			// Every item on one page leaves nothing to page through.
			count = PER_PAGE_DEFAULT;
		}

		replaceInnerBlocks(clientId, setPagination(blocks, value), false);

		if (undefined !== count && count !== perPage) {
			// The count goes with the pagination, in the same step to undo.
			__unstableMarkNextChangeAsNotPersistent();
			setBase({ perPage: count });
		}
	};

	return (
		<SelectControl
			label={label}
			value={kind}
			options={[
				{ value: 'none', label: __('None', 'visual-portfolio') },
				{
					value: 'load-more',
					label: __('Load More button', 'visual-portfolio'),
				},
				{
					value: 'infinite',
					label: __('Infinite Scroll', 'visual-portfolio'),
				},
				{
					value: 'paged',
					label: __('Page numbers', 'visual-portfolio'),
				},
			]}
			onChange={change}
		/>
	);
}

/**
 * What a click on an item opens, set on the item's picture.
 *
 * @param {Object} props           - component props.
 * @param {string} props.clientId  - loop client id.
 * @param {string} props.queryType - content source of the loop.
 * @return {Element|null} component.
 */
export function ClickPanel({ clientId, queryType }) {
	const template = useSelect(
		(select) =>
			getItemTemplate(select(blockEditorStore).getBlocks(clientId)),
		[clientId]
	);
	const { block, count } = getPicture(template);
	const { updateBlockAttributes } = useDispatch(blockEditorStore);

	if (!count) {
		return null;
	}

	return (
		<PanelBody title={__('On click', 'visual-portfolio')}>
			{block ? (
				<VStack spacing={4}>
					<SelectControl
						label={__('On click', 'visual-portfolio')}
						hideLabelFromVision
						help={__(
							'What a click on the picture of an item opens.',
							'visual-portfolio'
						)}
						value={block.attributes.clickAction}
						options={getClickActions(
							queryType,
							block.attributes.clickAction
						)}
						onChange={(value) =>
							updateBlockAttributes(block.clientId, {
								clickAction: value,
							})
						}
					/>
					{followsLink(block.attributes.clickAction) && (
						<ToggleControl
							label={__('Open in new tab', 'visual-portfolio')}
							checked={'_blank' === block.attributes.linkTarget}
							onChange={(value) =>
								updateBlockAttributes(block.clientId, {
									linkTarget: value ? '_blank' : '_self',
								})
							}
						/>
					)}
				</VStack>
			) : (
				<ChangedNote>
					{__(
						'The items of this gallery have more than one picture. Change what each opens with Edit pattern.',
						'visual-portfolio'
					)}
				</ChangedNote>
			)}
		</PanelBody>
	);
}
