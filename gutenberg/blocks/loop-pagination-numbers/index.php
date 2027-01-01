<?php
/**
 * Block Pagination Numbers.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Visual Portfolio Pagination Numbers block.
 */
class Visual_Portfolio_Block_Loop_Pagination_Numbers {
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
			visual_portfolio()->plugin_path . 'gutenberg/blocks/loop-pagination-numbers',
			array(
				'render_callback' => array( $this, 'block_render' ),
			)
		);
	}

	/**
	 * Block output
	 *
	 * @param array  $attributes - block attributes.
	 * @param string $content - block content.
	 * @param object $block - block instance.
	 *
	 * @return string
	 */
	public function block_render( $attributes, $content, $block ) {
		$max_pages = Visual_Portfolio_Block_Loop_Pagination::get_max_pages( $block->context );

		// If only one page, don't show pagination.
		if ( $max_pages <= 1 ) {
			return '';
		}

		$wrapper_attributes = get_block_wrapper_attributes(
			array(
				'class' => 'vp-block-loop-pagination-numbers',
			)
		);

		$pagination_links = Visual_Portfolio_Get::get_pagination_links(
			array(
				'start_page' => Visual_Portfolio_Block_Loop::get_current_page( $block->context ),
				'max_pages'  => $max_pages,
				'mid_size'   => $attributes['midSize'],
				// Built the way every link of the loop is, the random seed and
				// the addresses of the portfolio archive included.
				'page_link'  => Visual_Portfolio_Block_Loop::get_link( array( 'vp_page' => 999999999 ), $block->context ),
			),
			array(
				'pagination_paged__show_arrows'  => false,
				'pagination_paged__show_numbers' => true,
			),
			Visual_Portfolio_Block_Loop::get_query_id( $block->context )
		);

		// Generate pagination numbers.
		$output = '';

		// Iterate over pagination links.
		foreach ( $pagination_links as $link ) {
			if ( $link['is_dots'] ) {
				$output .= '<span class="vp-block-loop-pagination-dots vp-block-loop-label">...</span>';
			} else {
				$url = $link['url'] ? esc_url( $link['url'] ) : '#';

				if ( $link['active'] ) {
					$output .= sprintf(
						'<span aria-label="%1$s" aria-current="page" class="is-active"><span class="vp-block-loop-label">%2$s</span></span>',
						// translators: %s page number.
						esc_attr( sprintf( __( 'Page %s', 'visual-portfolio' ), $link['label'] ) ),
						esc_html( $link['label'] )
					);
				} else {
					$output .= sprintf(
						'<a aria-label="%1$s" href="%2$s" data-wp-interactive="%3$s" data-wp-on--click="actions.navigate"><span class="vp-block-loop-label">%4$s</span></a>',
						// translators: %s page number.
						esc_attr( sprintf( __( 'Page %s', 'visual-portfolio' ), $link['label'] ) ),
						$url,
						esc_attr( Visual_Portfolio_Block_Loop::STORE ),
						esc_html( $link['label'] )
					);
				}
			}
		}

		return sprintf(
			'<div %1$s>%2$s</div>',
			$wrapper_attributes,
			$output
		);
	}
}
new Visual_Portfolio_Block_Loop_Pagination_Numbers();
