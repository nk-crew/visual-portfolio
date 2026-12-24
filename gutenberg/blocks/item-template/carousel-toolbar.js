import {
	MenuGroup,
	MenuItem,
	ToolbarDropdownMenu,
	__experimentalUnitControl as UnitControl,
} from '@wordpress/components';
import { __, _x, sprintf } from '@wordpress/i18n';
import {
	alignNone,
	justifyCenter,
	justifyLeft,
	settings,
	stretchFullWidth,
	stretchWide,
} from '@wordpress/icons';

import { getCarouselContainerReason } from './carousel-settings';
import { CSS_UNITS } from './layout-panel';

// Where a slide comes to rest. Switched in the toolbar beside the layout,
// with the icons the editor draws horizontal alignment with everywhere else.
const SNAP_OPTIONS = [
	{
		label: __('Start', 'visual-portfolio'),
		value: 'start',
		icon: justifyLeft,
	},
	{
		label: __('Center', 'visual-portfolio'),
		value: 'center',
		icon: justifyCenter,
	},
];

const SNAP_ICONS = {
	start: justifyLeft,
	center: justifyCenter,
};

// The widths a carousel can rest its slides inside, named and drawn the way the
// editor names and draws the width of a block: the two the theme declares are
// its content and wide sizes, and no container at all is the full width of the
// gallery. Lives in the toolbar, where every other width switcher of the editor
// lives, and the typed width of a custom one is asked for there as well.
const CONTAINER_OPTIONS = [
	{
		value: 'content',
		label: _x('None', 'Alignment option', 'visual-portfolio'),
		icon: alignNone,
	},
	{
		value: 'wide',
		label: __('Wide width', 'visual-portfolio'),
		icon: stretchWide,
	},
	{
		value: 'none',
		label: __('Full width', 'visual-portfolio'),
		icon: stretchFullWidth,
	},
	{
		value: 'custom',
		label: __('Custom', 'visual-portfolio'),
		icon: settings,
	},
];

const CONTAINER_ICONS = Object.fromEntries(
	CONTAINER_OPTIONS.map(({ value, icon }) => [value, icon])
);

// A length the editor is willing to put a number on, the same shapes core's own
// alignment menu writes `Max 640px wide` under.
const SIZE_PATTERN =
	/^(?!0)\d+(\.\d+)?(px|em|rem|vw|vh|svw|lvw|dvw|svh|lvh|dvh|vmin|vmax|%)?$/i;

/**
 * What a width says under its name in the menu.
 *
 * @param {string} size - CSS length.
 *
 * @return {string|undefined} The line, or nothing for a width there is no number for.
 */
function getSizeInfo(size) {
	return SIZE_PATTERN.test(String(size ?? '').trim())
		? sprintf(
				// translators: %s: a CSS length, such as 640px.
				__('Max %s wide', 'visual-portfolio'),
				size
			)
		: undefined;
}

/**
 * Where the slides of a carousel come to rest, and the width they rest inside.
 *
 * The toolbar draws this outside the block, so the sizes of the theme are read
 * by the block and handed over.
 *
 * @param {Object}   props               - component props.
 * @param {Object}   props.attributes    - block attributes.
 * @param {Function} props.setAttributes - attributes setter.
 * @param {string}   props.contentSize   - content size of the theme.
 * @param {string}   props.wideSize      - wide size of the theme.
 * @return {Element} component.
 */
export default function CarouselToolbar({
	attributes,
	setAttributes,
	contentSize,
	wideSize,
}) {
	const { carouselSnapAlign, carouselContainer, carouselContainerWidth } =
		attributes;

	// A carousel with no edge for its slides to start from says why, and the
	// container control is left in place, greyed.
	const containerReason = getCarouselContainerReason(attributes);

	const containerInfo = {
		content: getSizeInfo(contentSize),
		wide: getSizeInfo(wideSize),
		custom: getSizeInfo(carouselContainerWidth),
	};

	// A width the theme never declared is not offered, the way core's
	// alignment menu drops Wide width on a theme with no wide size: there
	// would be nothing to hold the slides to. The theme prints the content
	// size from the wide one when only that is set, so None follows either.
	const containerOptions = CONTAINER_OPTIONS.filter(
		({ value }) =>
			('content' !== value || !!(contentSize || wideSize)) &&
			('wide' !== value || !!wideSize)
	);

	return (
		<>
			<ToolbarDropdownMenu
				icon={SNAP_ICONS[carouselSnapAlign]}
				label={__('Snap slides to', 'visual-portfolio')}
				controls={SNAP_OPTIONS.map((option) => ({
					title: option.label,
					icon: option.icon,
					isActive: option.value === carouselSnapAlign,
					onClick: () =>
						setAttributes({ carouselSnapAlign: option.value }),
				}))}
			/>
			<ToolbarDropdownMenu
				icon={CONTAINER_ICONS[carouselContainer]}
				label={__('Container width', 'visual-portfolio')}
				toggleProps={{
					description: __(
						'Hold the slides to a width while the carousel keeps the full one, so a full-width gallery starts where the text above it does.',
						'visual-portfolio'
					),
				}}
			>
				{({ onClose }) => (
					<>
						{/* A carousel with no edge for its slides to start
							    from says why, and the menu is left in place,
							    greyed: a setting that vanishes reads as a
							    setting that was never there. */}
						{containerReason ? (
							<p className="vpf-container-width__help">
								{containerReason}
							</p>
						) : null}
						<MenuGroup className="block-editor-block-alignment-control__menu-group">
							{containerOptions.map(({ value, label, icon }) => {
								const isSelected = value === carouselContainer;

								return (
									<MenuItem
										key={value}
										icon={icon}
										iconPosition="left"
										className={
											isSelected
												? 'components-dropdown-menu__menu-item is-active'
												: 'components-dropdown-menu__menu-item'
										}
										isSelected={isSelected}
										disabled={!!containerReason}
										role="menuitemradio"
										info={containerInfo[value]}
										onClick={() => {
											setAttributes({
												carouselContainer: value,
											});

											if ('custom' !== value) {
												onClose();
											}
										}}
									>
										{label}
									</MenuItem>
								);
							})}
						</MenuGroup>
						{'custom' === carouselContainer && !containerReason ? (
							<div className="vpf-container-width__custom">
								<UnitControl
									label={__('Width', 'visual-portfolio')}
									value={carouselContainerWidth}
									onChange={(value) =>
										setAttributes({
											carouselContainerWidth:
												value || '1200px',
										})
									}
									units={CSS_UNITS}
									min={0}
								/>
							</div>
						) : null}
					</>
				)}
			</ToolbarDropdownMenu>
		</>
	);
}
