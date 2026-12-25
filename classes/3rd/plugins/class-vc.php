<?php
/**
 * Shortcode for Visual Composer
 *
 * @package visual-portfolio/vc
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_3rd_VC
 */
class Visual_Portfolio_3rd_VC {
	/**
	 * Visual_Portfolio_3rd_VC constructor.
	 */
	public function __construct() {
		$this->init_hooks();
	}

	/**
	 * Hooks.
	 */
	public function init_hooks() {
		add_action( 'init', array( $this, 'add_shortcode' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'admin_enqueue_scripts' ) );
		add_action( 'vc_load_iframe_jscss', array( $this, 'enqueue_preview_style' ) );
		add_filter( 'pre_do_shortcode_tag', array( $this, 'preview_gallery_loop' ), 10, 3 );
	}

	/**
	 * Enqueue the preview style on the page inside the frontend editor.
	 */
	public function enqueue_preview_style() {
		Visual_Portfolio_Assets::enqueue_style( 'visual-portfolio-vc-frontend', 'build/assets/admin/css/vc-frontend' );
		wp_style_add_data( 'visual-portfolio-vc-frontend', 'rtl', 'replace' );
	}

	/**
	 * Show a Gallery Loop in the frontend editor through the plugin preview.
	 *
	 * WPBakery puts the markup of every element into the page again, on load and
	 * after each save. It runs script modules as classic scripts, and WordPress
	 * starts interactive blocks once per page, so a loop printed there never
	 * gets its layout or controls.
	 *
	 * @param false|string $output - shortcode output, false to render it.
	 * @param string       $tag - shortcode name.
	 * @param array|string $atts - shortcode attributes.
	 *
	 * @return false|string
	 */
	public function preview_gallery_loop( $output, $tag, $atts ) {
		if ( 'visual_portfolio' !== $tag || ! function_exists( 'vc_is_page_editable' ) || ! vc_is_page_editable() ) {
			return $output;
		}

		$id = (int) Visual_Portfolio_3rd_WPML::get_layout_id( $atts['id'] ?? 0 );

		if ( ! Visual_Portfolio_Saved_Layouts::is_block_layout( $id ) || ! Visual_Portfolio_Saved_Layouts::is_visible( $id ) ) {
			return $output;
		}

		$url = add_query_arg(
			array(
				// The edited page, for a gallery that depends on where it is.
				'p'                   => get_the_ID(),
				'vp_preview_frame'    => 'true',
				'vp_preview_type'     => 'wpbakery',
				'vp_preview_frame_id' => $id,
				'vp_preview_nonce'    => wp_create_nonce( 'vp-ajax-nonce' ),
			),
			Visual_Portfolio_Preview::get_preview_url()
		);

		$class = $atts['class'] ?? '';

		if ( function_exists( 'vc_shortcode_custom_css_class' ) && isset( $atts['vc_css'] ) ) {
			$class .= ' ' . vc_shortcode_custom_css_class( $atts['vc_css'] );
		}

		return sprintf(
			'<div class="%1$s"><div class="visual-portfolio-vc-preview"><iframe src="%2$s" title="%3$s"></iframe></div></div>',
			esc_attr( trim( $class ) ),
			esc_url( $url ),
			esc_attr( get_the_title( $id ) )
		);
	}

	/**
	 * Enqueue script for frontend VC
	 *
	 * @param object $page - page object.
	 */
	public function admin_enqueue_scripts( $page ) {
		if ( 'post.php' === $page || 'post-new.php' === $page ) {
			Visual_Portfolio_Assets::enqueue_script( 'visual-portfolio-vc-frontend', 'build/assets/admin/js/vc-frontend' );
		}
	}

	/**
	 * Add shortcode to the visual composer
	 */
	public function add_shortcode() {
		if ( function_exists( 'vc_map' ) ) {
			$data_vc = array( array( '', __( 'Select a gallery…', 'visual-portfolio' ) ) );
			foreach ( Visual_Portfolio_Saved_Layouts::get_published() as $post ) {
				$data_vc[] = array( $post->ID, $post->post_title . ' · #' . $post->ID );
			}

			vc_map(
				array(
					'name'     => visual_portfolio()->plugin_name,
					'base'     => 'visual_portfolio',
					'controls' => 'full',
					'icon'     => 'icon-visual-portfolio',
					'params'   => array(
						array(
							'type'        => 'dropdown',
							'heading'     => esc_html__( 'Saved Layout', 'visual-portfolio' ),
							'param_name'  => 'id',
							'value'       => $data_vc,
							'settings'    => array( 'search' => true ),
							'admin_label' => true,
						),
						array(
							'type'        => 'textfield',
							'heading'     => esc_html__( 'Custom Classes', 'visual-portfolio' ),
							'param_name'  => 'class',
							'value'       => '',
							'description' => '',
						),
						array(
							'type'       => 'css_editor',
							'heading'    => esc_html__( 'CSS', 'visual-portfolio' ),
							'param_name' => 'vc_css',
							'group'      => esc_html__( 'Design Options', 'visual-portfolio' ),
						),
					),
				)
			);
		}
	}
}

new Visual_Portfolio_3rd_VC();
