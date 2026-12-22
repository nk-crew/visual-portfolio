<?php
/**
 * Hello Elementor Theme.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_3rd_Hello_Elementor
 */
class Visual_Portfolio_3rd_Hello_Elementor {
	/**
	 * Handle of the theme styles that reset every button.
	 */
	const THEME_STYLE = 'hello-elementor';

	/**
	 * Visual_Portfolio_3rd_Hello_Elementor constructor.
	 */
	public function __construct() {
		if ( 'hello-elementor' !== get_template() ) {
			return;
		}

		// After the theme, which enqueues its styles at the default priority.
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_styles' ), 20 );
	}

	/**
	 * Keep the button styles of the theme off the galleries.
	 */
	public function enqueue_styles() {
		// The theme settings can turn this file off.
		if ( ! wp_style_is( self::THEME_STYLE ) ) {
			return;
		}

		Visual_Portfolio_Assets::enqueue_style( 'visual-portfolio-3rd-hello-elementor', 'build/assets/css/3rd/theme-hello-elementor' );

		// The theme resets `[type="button"]` with the weight of one class, the
		// same as the carousel controls have: the later of the two files wins.
		$carousel = wp_styles()->query( 'visual-portfolio-block-loop-carousel', 'registered' );

		if ( $carousel ) {
			$carousel->deps[] = self::THEME_STYLE;
		}
	}
}

new Visual_Portfolio_3rd_Hello_Elementor();
