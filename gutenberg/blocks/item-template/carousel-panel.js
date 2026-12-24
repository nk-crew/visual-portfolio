import {
	RangeControl,
	SelectControl,
	ToggleControl,
	__experimentalUnitControl as UnitControl,
	__experimentalVStack as VStack,
} from '@wordpress/components';
import { applyFilters } from '@wordpress/hooks';
import { __, _n, sprintf } from '@wordpress/i18n';

import { getProLabel, ProLine } from '../../components/pro-teaser';
import { ToolsPanel, ToolsPanelItem } from '../../components/tools-panel';
import { getResetAllValues } from '../../utils/tools-panel';
import { canRepeat } from './carousel-settings';
import {
	countEffectTeasers,
	effectPeeks,
	effectRepeats,
	getEffectSelectOptions,
} from './effects';

const { pro: isProPlugin, site_rtl: isSiteRtl } = window.VPGutenbergVariables;

// A slide height is typed in the same units, and in `vh` besides: a share of
// the screen is what the legacy slider offered as a percentage height.
const SLIDE_HEIGHT_UNITS = [
	{ value: 'px', label: 'px', default: 320 },
	{ value: 'rem', label: 'rem', default: 20 },
	{ value: 'em', label: 'em', default: 20 },
	{ value: 'vh', label: 'vh', default: 60 },
];

/**
 * Why a carousel cannot repeat, when it cannot.
 *
 * @param {Object} attributes - block attributes.
 *
 * @return {string} The reason, or the help of a control that works.
 */
function getRepeatHelp(attributes) {
	if (!effectRepeats(attributes.carouselEffect)) {
		return __(
			'This effect pins its slides in place, so the carousel cannot run round.',
			'visual-portfolio'
		);
	}

	if (isSiteRtl) {
		return __(
			'A right-to-left carousel cannot run round, so it stops at its ends.',
			'visual-portfolio'
		);
	}

	return __(
		'The carousel runs on without an end, in both directions.',
		'visual-portfolio'
	);
}

/**
 * The modes of the carousel's autoplay.
 *
 * @param {boolean} repeatable - whether the carousel can run round.
 *
 * @return {Array} select options.
 */
function getAutoplayModeOptions(repeatable) {
	const marquee = __('Marquee', 'visual-portfolio');

	return applyFilters('vpf.carouselAutoplayModes', [
		{ label: __('Slide by slide', 'visual-portfolio'), value: 'step' },
		{
			label: isProPlugin ? marquee : getProLabel(marquee),
			value: 'marquee',
			disabled: !isProPlugin || !repeatable,
		},
	]);
}

/**
 * What the autoplay mode does, or why it cannot be a marquee.
 *
 * @param {boolean} repeatable - whether the carousel can run round.
 *
 * @return {string|Element} Help of the mode control.
 */
function getAutoplayModeHelp(repeatable) {
	if (!isProPlugin) {
		return (
			<ProLine campaign="teaser_carousel_marquee">
				{__(
					'A marquee moves the carousel on without stopping, at a steady speed.',
					'visual-portfolio'
				)}
			</ProLine>
		);
	}

	if (!repeatable) {
		return __(
			'A marquee runs round, and this carousel cannot, so it moves slide by slide.',
			'visual-portfolio'
		);
	}

	return __(
		'Slide by slide holds each slide for the delay. A marquee moves on without stopping, and the arrows, dots and dragging still work.',
		'visual-portfolio'
	);
}

/**
 * Settings of a carousel.
 *
 * @param {Object}   props                   - component props.
 * @param {Object}   props.attributes        - block attributes.
 * @param {Function} props.setAttributes     - attributes setter.
 * @param {Object}   props.dropdownMenuProps - where the menu of the panel opens.
 * @return {Element} component.
 */
export default function CarouselPanel({
	attributes,
	setAttributes,
	dropdownMenuProps,
}) {
	const {
		carouselAutoWidth,
		carouselFreeScroll,
		carouselEffect,
		carouselRepeat,
		carouselAutoplay,
		carouselAutoplayDelay,
		carouselPeek,
		carouselEdgeFade,
		carouselSlideHeight,
		carouselStretchSlides,
		carouselSlidesPerGroup,
	} = attributes;

	// A carousel that cannot run round - an effect that pins its slides, an
	// RTL site - keeps the repeat control in place but greyed, the way the
	// container control is.
	const repeatable = canRepeat(attributes);

	// A marquee is Pro's. The choice of it lives here, beside the delay it
	// replaces, and Pro draws its settings under it. The page runs one only
	// where the carousel can run round, and steps by the delay elsewhere - so
	// does the editor.
	const { marquee, ...extensionsWithoutMarquee } =
		attributes.extensions || {};
	const runsMarquee = !!marquee && repeatable && isProPlugin;

	// An effect that lays the slides out itself leaves no edge for the next
	// one to show at, so its peek is greyed the same way, and not drawn.
	const peekable = effectPeeks(carouselEffect);

	// The Pro effects this install lacks, which the Effect list names.
	const effectTeasers = countEffectTeasers();

	return (
		<ToolsPanel
			label={__('Carousel', 'visual-portfolio')}
			dropdownMenuProps={dropdownMenuProps}
			resetAll={(filters) =>
				setAttributes(
					getResetAllValues(filters, {
						carouselAutoWidth: false,
						carouselFreeScroll: false,
						carouselEffect: 'none',
						carouselRepeat: false,
						carouselAutoplay: false,
						carouselAutoplayDelay: 5,
						extensions: extensionsWithoutMarquee,
						carouselPeek: 0,
						carouselEdgeFade: false,
						carouselSlideHeight: '',
						carouselStretchSlides: false,
						carouselSlidesPerGroup: 1,
					})
				)
			}
		>
			<ToolsPanelItem
				hasValue={() => 'none' !== carouselEffect}
				label={__('Effect', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselEffect: 'none' })}
			>
				<SelectControl
					label={__('Effect', 'visual-portfolio')}
					help={
						effectTeasers ? (
							<ProLine campaign="teaser_carousel_effects">
								{sprintf(
									/* translators: %d: number of effects that come with Pro. */
									_n(
										'How one slide gives way to the next. %d more effect comes with Pro.',
										'How one slide gives way to the next. %d more effects come with Pro.',
										effectTeasers,
										'visual-portfolio'
									),
									effectTeasers
								)}
							</ProLine>
						) : (
							__(
								'How one slide gives way to the next.',
								'visual-portfolio'
							)
						)
					}
					value={carouselEffect}
					options={getEffectSelectOptions()}
					onChange={(value) =>
						setAttributes({ carouselEffect: value })
					}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => carouselAutoplay || 5 !== carouselAutoplayDelay}
				label={__('Autoplay', 'visual-portfolio')}
				attributeKeys={[
					'carouselAutoplay',
					'carouselAutoplayDelay',
					'extensions.marquee',
				]}
				onDeselect={() =>
					setAttributes({
						carouselAutoplay: false,
						carouselAutoplayDelay: 5,
						extensions: extensionsWithoutMarquee,
					})
				}
			>
				<VStack spacing={4}>
					<ToggleControl
						label={__('Autoplay', 'visual-portfolio')}
						help={__(
							'Pauses while the visitor is on the carousel, and never runs for a visitor who asked for less motion.',
							'visual-portfolio'
						)}
						checked={carouselAutoplay}
						onChange={(value) =>
							setAttributes({
								carouselAutoplay: value,
								...(value
									? {}
									: { extensions: extensionsWithoutMarquee }),
							})
						}
					/>
					{carouselAutoplay && (
						<SelectControl
							label={__('Mode', 'visual-portfolio')}
							help={getAutoplayModeHelp(repeatable)}
							value={marquee ? 'marquee' : 'step'}
							options={getAutoplayModeOptions(repeatable)}
							onChange={(value) =>
								setAttributes(
									'marquee' === value
										? {
												extensions: {
													...extensionsWithoutMarquee,
													marquee: {},
												},
												carouselRepeat: true,
											}
										: {
												extensions:
													extensionsWithoutMarquee,
											}
								)
							}
						/>
					)}
					{carouselAutoplay &&
						runsMarquee &&
						applyFilters('vpf.itemTemplateMarqueeControls', null, {
							attributes,
							setAttributes,
						})}
					{carouselAutoplay && !runsMarquee && (
						<RangeControl
							label={__('Delay, seconds', 'visual-portfolio')}
							help={__(
								'How long a slide is held before the carousel moves on.',
								'visual-portfolio'
							)}
							value={carouselAutoplayDelay}
							onChange={(value) =>
								setAttributes({ carouselAutoplayDelay: value })
							}
							min={2}
							max={60}
							step={0.5}
						/>
					)}
				</VStack>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => carouselRepeat && repeatable}
				label={__('Repeat', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselRepeat: false })}
			>
				{/* Under an effect that pins its slides the control says why
				    it does nothing and stays in place, greyed and off - the
				    page leaves the loop out, and a switch shown on would
				    promise one. The setting itself is kept for the next
				    effect. */}
				<ToggleControl
					label={__('Repeat', 'visual-portfolio')}
					help={
						runsMarquee
							? __(
									'A marquee runs round, so the carousel repeats.',
									'visual-portfolio'
								)
							: getRepeatHelp(attributes)
					}
					checked={(carouselRepeat || runsMarquee) && repeatable}
					disabled={!repeatable || runsMarquee}
					onChange={(value) =>
						setAttributes({ carouselRepeat: value })
					}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => 0 !== carouselPeek && peekable}
				label={__('Peek', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselPeek: 0 })}
			>
				<RangeControl
					label={__('Peek', 'visual-portfolio')}
					help={
						peekable
							? __(
									'How much of the next slide shows at the edge, as an invitation to scroll. Never more than a quarter of the carousel, so a phone keeps most of the slide.',
									'visual-portfolio'
								)
							: __(
									'This effect lays the slides out itself, so no part of the next one shows at the edge.',
									'visual-portfolio'
								)
					}
					value={peekable ? carouselPeek : 0}
					disabled={!peekable}
					onChange={(value) => setAttributes({ carouselPeek: value })}
					min={0}
					max={200}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => 1 !== carouselSlidesPerGroup}
				label={__('Slides per step', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselSlidesPerGroup: 1 })}
			>
				<RangeControl
					label={__('Slides per step', 'visual-portfolio')}
					help={__(
						'How many slides an arrow moves at a press, never more than the screen shows. Zero moves a whole screen at a time, however many slides that is.',
						'visual-portfolio'
					)}
					value={carouselSlidesPerGroup}
					onChange={(value) =>
						setAttributes({ carouselSlidesPerGroup: value ?? 1 })
					}
					min={0}
					max={6}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => '' !== carouselSlideHeight}
				label={__('Slide height', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselSlideHeight: '' })}
			>
				<UnitControl
					label={__('Slide height', 'visual-portfolio')}
					help={__(
						'The height of the box a slide is drawn in. Left empty, a slide is as tall as the tallest one beside it. The image keeps its own height unless Blocks fill the slide is on.',
						'visual-portfolio'
					)}
					value={carouselSlideHeight}
					onChange={(value) =>
						setAttributes({ carouselSlideHeight: value || '' })
					}
					units={SLIDE_HEIGHT_UNITS}
					min={0}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => carouselStretchSlides}
				label={__('Blocks fill the slide', 'visual-portfolio')}
				onDeselect={() =>
					setAttributes({ carouselStretchSlides: false })
				}
			>
				<ToggleControl
					label={__('Blocks fill the slide', 'visual-portfolio')}
					help={__(
						'The image grows to take whatever the title and the text leave, so every slide ends at the same line. The shape of the picture itself is the image block’s own aspect ratio.',
						'visual-portfolio'
					)}
					checked={carouselStretchSlides}
					onChange={(value) =>
						setAttributes({ carouselStretchSlides: value })
					}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => carouselEdgeFade}
				label={__('Fade the edges', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselEdgeFade: false })}
			>
				<ToggleControl
					label={__('Fade the edges', 'visual-portfolio')}
					help={__(
						'Slides dissolve at the edges of the carousel instead of being cut off.',
						'visual-portfolio'
					)}
					checked={carouselEdgeFade}
					onChange={(value) =>
						setAttributes({ carouselEdgeFade: value })
					}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => carouselAutoWidth}
				label={__('Slide width from content', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselAutoWidth: false })}
			>
				<ToggleControl
					label={__('Slide width from content', 'visual-portfolio')}
					help={__(
						'Each slide is as wide as its own image instead of a share of the row.',
						'visual-portfolio'
					)}
					checked={carouselAutoWidth}
					onChange={(value) =>
						setAttributes({ carouselAutoWidth: value })
					}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => carouselFreeScroll}
				label={__('Free scrolling', 'visual-portfolio')}
				onDeselect={() => setAttributes({ carouselFreeScroll: false })}
			>
				<ToggleControl
					label={__('Free scrolling', 'visual-portfolio')}
					help={__(
						'Scroll stops wherever it is let go, instead of settling on a slide.',
						'visual-portfolio'
					)}
					checked={carouselFreeScroll}
					onChange={(value) =>
						setAttributes({ carouselFreeScroll: value })
					}
				/>
			</ToolsPanelItem>
		</ToolsPanel>
	);
}
