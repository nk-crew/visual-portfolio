<?php
/**
 * Block Item Title.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Visual Portfolio Item Title block.
 */
class Visual_Portfolio_Block_Item_Title {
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
		Visual_Portfolio_Assets::register_style( 'visual-portfolio-block-item-title', 'build/gutenberg/blocks/item-title/style' );
		wp_style_add_data( 'visual-portfolio-block-item-title', 'rtl', 'replace' );

		register_block_type_from_metadata(
			visual_portfolio()->plugin_path . 'gutenberg/blocks/item-title',
			array(
				'render_callback' => array( $this, 'block_render' ),
			)
		);
	}

	/**
	 * Wrap the title in whatever a click on it is supposed to do.
	 *
	 * A popup trigger points at the full size image: without the lightbox module
	 * a click opens the picture, which is all the lightbox would have shown.
	 *
	 * @param string $title      - rendered title.
	 * @param array  $attributes - block attributes.
	 * @param array  $context    - block context.
	 *
	 * @return string
	 */
	private function get_click_wrapper( $title, $attributes, $context ) {
		// A title saved before the click action existed keeps meaning what its
		// link toggle said - only an unset action falls back to it.
		list( $action, $extension ) = Visual_Portfolio_Popup::resolve_click_action( $attributes['clickAction'] ?? ( empty( $attributes['isLink'] ) ? 'none' : 'url' ), $context );

		if ( $extension ) {
			return sprintf( '<a%1$s>%2$s</a>', Visual_Portfolio_Popup::get_attributes_html( $extension ), $title );
		}

		if ( 'url' === $action && ! empty( $context['vp/itemUrl'] ) ) {
			return sprintf(
				'<a href="%1$s" target="%2$s"%3$s>%4$s</a>',
				esc_url( $context['vp/itemUrl'] ),
				esc_attr( $attributes['linkTarget'] ?? '_self' ),
				empty( $attributes['rel'] ) ? '' : ' rel="' . esc_attr( $attributes['rel'] ) . '"',
				$title
			);
		}

		if ( 'popup' !== $action ) {
			return $title;
		}

		$trigger = Visual_Portfolio_Popup::get_trigger_attributes( $context );

		return sprintf(
			'<a href="%1$s" data-vp-popup>%2$s</a>',
			esc_url( $trigger['href'] ),
			$title
		);
	}

	/**
	 * Block output
	 *
	 * @param array    $attributes - block attributes.
	 * @param string   $content - block content.
	 * @param WP_Block $block - block instance.
	 *
	 * @return string
	 */
	public function block_render( $attributes, $content, $block ) {
		$title = isset( $block->context['vp/itemTitle'] ) ? (string) $block->context['vp/itemTitle'] : '';

		if ( '' === trim( $title ) ) {
			return '';
		}

		$styles   = wp_parse_list( $attributes['className'] ?? '' );
		$numbered = in_array( 'is-style-vp-numbered', $styles, true );
		$title    = wp_kses_post( $title );
		if ( $numbered || in_array( 'is-style-vp-underline', $styles, true ) ) {
			$title = '<span class="vp-item-title-text">' . $title . '</span>';
		}
		$title = $this->get_click_wrapper( $title, $attributes, $block->context );
		if ( $numbered && ! empty( $block->context['vp/itemNumber'] ) ) {
			$title = sprintf( '<span class="vp-numbered-title"><span class="vp-item-number">%02d</span>%s</span>', $block->context['vp/itemNumber'], $title );
		}

		$classes = array();

		if ( isset( $attributes['style']['elements']['link']['color']['text'] ) ) {
			$classes[] = 'has-link-color';
		}

		$level = isset( $attributes['level'] ) ? (int) $attributes['level'] : 3;
		$level = max( 0, min( 6, $level ) );

		return sprintf(
			'<%1$s %2$s>%3$s</%1$s>',
			0 === $level ? 'p' : 'h' . $level,
			get_block_wrapper_attributes( array( 'class' => implode( ' ', $classes ) ) ),
			$title
		);
	}
}
new Visual_Portfolio_Block_Item_Title();
