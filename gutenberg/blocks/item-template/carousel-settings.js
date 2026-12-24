import { __ } from '@wordpress/i18n';

import { effectRepeats } from './effects';

const { site_rtl: isSiteRtl } = window.VPGutenbergVariables;

/**
 * Why a carousel has no container to hold its slides to.
 *
 * A container is the edge a slide starts from, and two carousels have no such
 * edge. The control stays where it was, switched off and saying why, rather
 * than disappearing: a setting that vanishes reads as a setting that was never
 * there. The same shape the image block locks its alternative text in - the
 * control disabled, and the reason where its help would be.
 *
 * @param {Object} attributes - block attributes.
 *
 * @return {string|undefined} The reason, or nothing when there is a container.
 */
export function getCarouselContainerReason(attributes) {
	if (attributes.carouselRepeat && canRepeat(attributes)) {
		return __(
			'A carousel that repeats has no edge for its slides to start from.',
			'visual-portfolio'
		);
	}

	if ('center' === attributes.carouselSnapAlign) {
		return __(
			'Slides that rest in the middle have no edge to start from.',
			'visual-portfolio'
		);
	}

	return undefined;
}

/**
 * Whether a carousel has a container to hold its slides to.
 *
 * @param {Object} attributes - block attributes.
 *
 * @return {boolean} True where the container is worth having.
 */
function hasCarouselContainer(attributes) {
	return !getCarouselContainerReason(attributes);
}

/**
 * The room a carousel keeps beside its slides.
 *
 * A mirror of `Visual_Portfolio_Block_Item_Template::get_carousel_inset()`,
 * which stays the source of truth for what a page renders.
 *
 * @param {Object} attributes - block attributes.
 *
 * @return {string|undefined} CSS length, or nothing when there is no container.
 */
export function getCarouselInset(attributes) {
	const { carouselContainer, carouselContainerWidth } = attributes;

	let size;

	if (!hasCarouselContainer(attributes)) {
		return undefined;
	}

	if ('content' === carouselContainer) {
		size = 'var(--wp--style--global--content-size, 100cqw)';
	} else if ('wide' === carouselContainer) {
		size = 'var(--wp--style--global--wide-size, 100cqw)';
	} else if ('custom' === carouselContainer) {
		size = String(carouselContainerWidth ?? '').replace(
			/[^0-9a-z.%-]/gi,
			''
		);
	}

	return size ? `max(0px, (100cqw - ${size}) / 2)` : undefined;
}

/**
 * Whether the repeat control does something for these settings.
 *
 * Two things the loop cannot carry: an effect that pins its slides, and an
 * RTL site. The server leaves the loop out for both, and the control says so
 * rather than promising one.
 *
 * @param {Object} attributes - block attributes.
 *
 * @return {boolean} True when Repeat can be switched on.
 */
export function canRepeat(attributes) {
	return effectRepeats(attributes.carouselEffect) && !isSiteRtl;
}
