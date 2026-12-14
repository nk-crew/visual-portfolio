<?php
/**
 * Gallery Item Index block.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action(
	'init',
	static function () {
		register_block_type_from_metadata(
			__DIR__,
			array(
				'render_callback' => static function ( $attributes, $content, $block ) {
					$number = $block->context['vp/itemNumber'] ?? 0;
					if ( $number < 1 ) {
						return '';
					}

					return sprintf( '<div %s>%02d</div>', get_block_wrapper_attributes(), $number );
				},
			)
		);
	},
	11
);
