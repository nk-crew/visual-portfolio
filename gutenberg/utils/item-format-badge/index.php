<?php
/**
 * Badge naming the format of a gallery item.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The badge of an item that is not a still picture.
 *
 * @param string $format   - item format.
 * @param string $position - corner of the picture, as `top-right`.
 * @param array  $formats  - formats that get a badge, every one when empty.
 *
 * @return string
 */
function visual_portfolio_get_item_format_badge( $format, $position, $formats = array() ) {
	$badges = array(
		'video'   => __( 'Video', 'visual-portfolio' ),
		'audio'   => __( 'Audio', 'visual-portfolio' ),
		'gallery' => __( 'Gallery', 'visual-portfolio' ),
	);

	if ( ! isset( $badges[ $format ] ) ) {
		return '';
	}

	// As the editor reads it: a list names the formats that get a badge.
	$formats = array_filter( (array) $formats, 'is_string' );

	if ( ! empty( $formats ) && ! in_array( $format, $formats, true ) ) {
		return '';
	}

	$positions = array( 'top-left', 'top-right', 'bottom-left', 'bottom-right' );
	$position  = in_array( $position, $positions, true ) ? $position : 'top-right';

	ob_start();
	include __DIR__ . '/' . $format . '.svg';
	$icon = ob_get_clean();

	return sprintf(
		'<span class="vp-item-format-badge is-position-%1$s" role="img" aria-label="%2$s">%3$s</span>',
		esc_attr( $position ),
		esc_attr( $badges[ $format ] ),
		$icon
	);
}
