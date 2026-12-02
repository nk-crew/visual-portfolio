<?php
/**
 * Block render and register.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Main Visual Portfolio block.
 */
class Visual_Portfolio_Block {
	/**
	 * Constructor.
	 */
	public function __construct() {
		add_action( 'init', array( $this, 'register_block' ), 11 );
	}

	/**
	 * Register Block.
	 */
	public function register_block() {
		register_block_type_from_metadata(
			visual_portfolio()->plugin_path . 'gutenberg/block',
			array(
				'render_callback' => array( $this, 'block_render' ),
				'attributes'      => Visual_Portfolio_Gutenberg::get_block_attributes(),
			)
		);
	}

	/**
	 * Use legacy Fade colors for unsaved current colors.
	 *
	 * @param array      $attributes       Block attributes.
	 * @param array|null $saved_attributes Saved attributes before WordPress adds defaults.
	 *
	 * @return array
	 */
	public static function resolve_fade_colors( $attributes, $saved_attributes = null ) {
		$saved_attributes = $saved_attributes ?? $attributes;

		foreach ( array( 'bg_color', 'text_color' ) as $color ) {
			$legacy  = 'items_style_fade__' . $color;
			$current = 'items_style_fade__overlay_' . $color;

			if ( ! array_key_exists( $current, $saved_attributes ) && is_string( $saved_attributes[ $legacy ] ?? null ) ) {
				$attributes[ $current ] = $saved_attributes[ $legacy ];
			}
		}

		return $attributes;
	}

	/**
	 * Block output
	 *
	 * @param array         $attributes Block attributes prepared by WordPress.
	 * @param string        $content    Inner block content.
	 * @param WP_Block|null $block      Block instance with the saved attributes.
	 *
	 * @return string
	 */
	public function block_render( $attributes, $content = '', $block = null ) {
		$attributes = self::resolve_fade_colors( $attributes, $block->parsed_block['attrs'] ?? null );

		$attributes = array_merge(
			array(
				'anchor'    => '',
				'align'     => '',
				'className' => '',
			),
			$attributes
		);

		$class_name = 'wp-block-visual-portfolio';

		$wrapper_attributes = get_block_wrapper_attributes(
			array(
				'id'    => $attributes['anchor'],
				'class' => $class_name,
			)
		);

		return sprintf( '<div %1$s>%2$s</div>', $wrapper_attributes, Visual_Portfolio_Get::get( $attributes ) );
	}
}
new Visual_Portfolio_Block();
