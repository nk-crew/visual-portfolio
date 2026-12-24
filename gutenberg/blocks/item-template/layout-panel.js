import { InspectorControls } from '@wordpress/block-editor';
import {
	BaseControl,
	Flex,
	FlexItem,
	__experimentalNumberControl as NumberControl,
	__experimentalParseQuantityAndUnitFromRawValue as parseQuantityAndUnitFromRawValue,
	RangeControl,
	ToggleControl,
	__experimentalToggleGroupControl as ToggleGroupControl,
	__experimentalToggleGroupControlOption as ToggleGroupControlOption,
	__experimentalUnitControl as UnitControl,
	__experimentalVStack as VStack,
} from '@wordpress/components';
import { applyFilters } from '@wordpress/hooks';
import { __ } from '@wordpress/i18n';

import ProNote from '../../components/pro-note';
import { ToolsPanel, ToolsPanelItem } from '../../components/tools-panel';
import { getResetAllValues } from '../../utils/tools-panel';
import { TilesPresetsSelect } from './tiles-presets';

const { pro: isProPlugin } = window.VPGutenbergVariables;

// The units a column width is typed in, the same set the core grid offers.
export const CSS_UNITS = [
	{ value: 'px', label: 'px', default: 320 },
	{ value: 'rem', label: 'rem', default: 20 },
	{ value: 'em', label: 'em', default: 20 },
	{ value: 'vw', label: 'vw', default: 20 },
];

// How far the slider beside a typed column width reaches, per unit. The core
// grid layout draws the same pair, and stops its slider at the same numbers.
const WIDTH_SLIDER_MAX = { px: 1000, em: 50, rem: 50, vw: 100 };

// Where a column count stops. Six columns of a gallery is already a thumbnail
// strip, and the legacy control never offered more.
const MAX_COLUMN_COUNT = 6;

/**
 * The narrowest a column may get, typed and dragged.
 *
 * A number the eye picks better than it types and the keyboard types better
 * than it drags, so the core grid layout offers both at once. The same pair,
 * under the same name.
 *
 * @param {Object}   props          - component props.
 * @param {string}   props.value    - CSS length.
 * @param {Function} props.onChange - value setter.
 *
 * @return {Element} component.
 */
export function MinimumColumnWidthControl({ value, onChange }) {
	const label = __('Min. column width', 'visual-portfolio');
	const [quantity, unit = 'rem'] = parseQuantityAndUnitFromRawValue(value);

	return (
		<fieldset className="vpf-columns-control">
			<BaseControl.VisualLabel as="legend">
				{label}
			</BaseControl.VisualLabel>
			<Flex gap={4}>
				<FlexItem isBlock>
					<UnitControl
						label={label}
						hideLabelFromVision
						value={value}
						onChange={(next) => onChange(next || '16rem')}
						units={CSS_UNITS}
						min={0}
					/>
				</FlexItem>
				<FlexItem isBlock>
					<RangeControl
						label={label}
						hideLabelFromVision
						withInputField={false}
						value={quantity || 0}
						onChange={(next) => onChange([next, unit].join(''))}
						min={0}
						max={WIDTH_SLIDER_MAX[unit] || 600}
					/>
				</FlexItem>
			</Flex>
			<p className="components-base-control__help">
				{__(
					'Columns wrap to fewer per row when they can no longer keep the minimum width.',
					'visual-portfolio'
				)}
			</p>
		</fieldset>
	);
}

/**
 * How many columns a row may reach.
 *
 * @param {Object}   props          - component props.
 * @param {number}   props.value    - column count.
 * @param {Function} props.onChange - value setter.
 *
 * @return {Element} component.
 */
export function MaximumColumnsControl({ value, onChange }) {
	const label = __('Max. columns', 'visual-portfolio');

	return (
		<fieldset className="vpf-columns-control">
			<BaseControl.VisualLabel as="legend">
				{label}
			</BaseControl.VisualLabel>
			<Flex gap={4}>
				<FlexItem isBlock>
					<NumberControl
						label={label}
						hideLabelFromVision
						value={value}
						onChange={(next) =>
							onChange(
								Math.min(
									MAX_COLUMN_COUNT,
									Math.max(0, parseInt(next, 10) || 0)
								)
							)
						}
						min={0}
						max={MAX_COLUMN_COUNT}
					/>
				</FlexItem>
				<FlexItem isBlock>
					<RangeControl
						label={label}
						hideLabelFromVision
						withInputField={false}
						value={value}
						onChange={(next) => onChange(next ?? 0)}
						min={0}
						max={MAX_COLUMN_COUNT}
					/>
				</FlexItem>
			</Flex>
			<p className="components-base-control__help">
				{__(
					'Zero lets the gallery use every column that fits.',
					'visual-portfolio'
				)}
			</p>
		</fieldset>
	);
}

/**
 * What a count is called: a carousel counts the slides in its frame.
 *
 * @param {string} layoutType - layout of the gallery.
 * @return {string} label.
 */
function getCountLabel(layoutType) {
	return 'carousel' === layoutType
		? __('Slides per view', 'visual-portfolio')
		: __('Columns', 'visual-portfolio');
}

/**
 * What the Layout panel says without Pro while a screen is previewed.
 *
 * A count of its own for the screen being previewed is Pro's, and sits in
 * the Layout panel: the one panel the editor keeps for the layout of a
 * viewport, and one of the few it shows at all while Responsive styles
 * has the inspector styling that viewport alone. Without Pro the panel
 * says so - for a manual count and a tiles pattern alike, since Pro gives
 * a screen both. Nothing on a desktop: the desktop settings are the
 * settings.
 *
 * @param {Object} props            - component props.
 * @param {string} props.clientId   - id of the block.
 * @param {string} props.layoutType - layout of the gallery.
 * @return {Element} component.
 */
export function ScreenNote({ clientId, layoutType }) {
	const countLabel = getCountLabel(layoutType);

	return (
		<InspectorControls group="layout">
			<ToolsPanelItem
				isShownByDefault
				panelId={clientId}
				hasValue={() => false}
				label={
					'tiles' === layoutType
						? __('Pattern', 'visual-portfolio')
						: countLabel
				}
			>
				<ProNote
					campaign="loop_responsive_layout"
					features={[
						'tiles' === layoutType
							? {
									label: __('Pattern', 'visual-portfolio'),
									description: __(
										'Give a tablet and a phone a tiles pattern of their own, set for the screen you are previewing.',
										'visual-portfolio'
									),
								}
							: {
									label: countLabel,
									description: __(
										'Give a tablet and a phone a column count of their own, set for the screen you are previewing.',
										'visual-portfolio'
									),
								},
					]}
				/>
			</ToolsPanelItem>
		</InspectorControls>
	);
}

/**
 * Settings of the columns, or of the tiles pattern that stands for them.
 *
 * @param {Object}   props                   - component props.
 * @param {Object}   props.attributes        - block attributes.
 * @param {Function} props.setAttributes     - attributes setter.
 * @param {Object}   props.dropdownMenuProps - where the menu of the panel opens.
 * @param {boolean}  props.hasColumns        - whether the layout takes a column count.
 * @param {Array}    props.tilesPresets      - tiles patterns to start from.
 * @return {Element} component.
 */
export default function LayoutPanel({
	attributes,
	setAttributes,
	dropdownMenuProps,
	hasColumns,
	tilesPresets,
}) {
	const {
		layoutType,
		layoutColumnsMode,
		layoutColumnCount,
		layoutMinimumColumnWidth,
		layoutAutoFit,
		layoutTiles,
	} = attributes;
	const isAuto = 'auto' === layoutColumnsMode;
	const countLabel = getCountLabel(layoutType);

	return (
		<ToolsPanel
			label={__('Settings', 'visual-portfolio')}
			dropdownMenuProps={dropdownMenuProps}
			resetAll={(filters) =>
				setAttributes(
					getResetAllValues(filters, {
						layoutTiles: '3|1,1|',
						layoutColumnsMode: 'auto',
						layoutColumnCount: 3,
						layoutMinimumColumnWidth: '16rem',
						layoutAutoFit: false,
					})
				)
			}
		>
			{'tiles' === layoutType && (
				<ToolsPanelItem
					isShownByDefault
					hasValue={() => '3|1,1|' !== layoutTiles}
					label={__('Pattern', 'visual-portfolio')}
					onDeselect={() => setAttributes({ layoutTiles: '3|1,1|' })}
				>
					<VStack spacing={3}>
						{/* A preset is a whole pattern. Editing one - a tile
						    resized, moved or doubled on a canvas - is Pro's,
						    which answers the filter with its editor. */}
						<TilesPresetsSelect
							presets={tilesPresets}
							value={layoutTiles}
							onChange={(value) =>
								setAttributes({ layoutTiles: value })
							}
						/>
						{applyFilters('vpf.itemTemplatePatternEditor', null, {
							value: layoutTiles,
							onChange: (value) =>
								setAttributes({ layoutTiles: value }),
						}) ??
							(!isProPlugin && (
								<ProNote
									campaign="loop_tiles_editor"
									features={[
										{
											label: __(
												'Custom pattern',
												'visual-portfolio'
											),
											description: __(
												'Draw a pattern of your own: resize, move and double the tiles on a canvas.',
												'visual-portfolio'
											),
										},
									]}
								/>
							))}
					</VStack>
				</ToolsPanelItem>
			)}

			{hasColumns && (
				<ToolsPanelItem
					isShownByDefault
					hasValue={() => 'auto' !== layoutColumnsMode}
					label={__('Columns', 'visual-portfolio')}
					onDeselect={() =>
						setAttributes({ layoutColumnsMode: 'auto' })
					}
				>
					{/* The two shapes the core grid layout offers, in its own
					    words: a count, or a minimum width the container fits as
					    many of as it can. */}
					<VStack spacing={4}>
						<ToggleGroupControl
							isBlock
							label={__('Columns', 'visual-portfolio')}
							help={__(
								'Auto fits as many columns as the width allows. Manual keeps the count you set.',
								'visual-portfolio'
							)}
							value={layoutColumnsMode}
							onChange={(value) =>
								setAttributes({ layoutColumnsMode: value })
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

						{isAuto ? null : (
							<RangeControl
								label={countLabel}
								value={layoutColumnCount}
								onChange={(value) =>
									setAttributes({
										layoutColumnCount: value ?? 1,
									})
								}
								min={1}
								max={MAX_COLUMN_COUNT}
							/>
						)}
					</VStack>
				</ToolsPanelItem>
			)}

			{hasColumns && isAuto && (
				<ToolsPanelItem
					isShownByDefault
					hasValue={() => 3 !== layoutColumnCount}
					label={__('Max. columns', 'visual-portfolio')}
					onDeselect={() => setAttributes({ layoutColumnCount: 3 })}
				>
					<MaximumColumnsControl
						value={layoutColumnCount}
						onChange={(value) =>
							setAttributes({ layoutColumnCount: value })
						}
					/>
				</ToolsPanelItem>
			)}

			{hasColumns && isAuto && (
				<ToolsPanelItem
					isShownByDefault
					hasValue={() => '16rem' !== layoutMinimumColumnWidth}
					label={__('Min. column width', 'visual-portfolio')}
					onDeselect={() =>
						setAttributes({ layoutMinimumColumnWidth: '16rem' })
					}
				>
					<MinimumColumnWidthControl
						value={layoutMinimumColumnWidth}
						onChange={(value) =>
							setAttributes({ layoutMinimumColumnWidth: value })
						}
					/>
				</ToolsPanelItem>
			)}

			{hasColumns && isAuto && (
				<ToolsPanelItem
					hasValue={() => layoutAutoFit}
					label={__('Fill available space', 'visual-portfolio')}
					onDeselect={() => setAttributes({ layoutAutoFit: false })}
				>
					<ToggleControl
						label={__('Fill available space', 'visual-portfolio')}
						help={__(
							'A row that cannot be filled drops its empty columns instead of keeping them.',
							'visual-portfolio'
						)}
						checked={layoutAutoFit}
						onChange={(value) =>
							setAttributes({ layoutAutoFit: value })
						}
					/>
				</ToolsPanelItem>
			)}
		</ToolsPanel>
	);
}
