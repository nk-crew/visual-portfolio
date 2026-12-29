<?php
/**
 * Fancybox script.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_Fancybox
 */
class Visual_Portfolio_Fancybox {
	/**
	 * Visual_Portfolio_Fancybox constructor.
	 */
	public function __construct() {
		add_action( 'wp_enqueue_scripts', array( $this, 'wp_enqueue_scripts' ), 20 );
	}

	/**
	 * Show the captions of `data-fancybox` links as text, for every link of a
	 * group and wherever its caption is set. Fancybox is no longer updated, and
	 * inserts them as HTML. Items opened by a script keep their captions.
	 */
	public function wp_enqueue_scripts() {
		$wp_scripts       = wp_scripts();
		$fancybox_handler = 'fancybox';

		if ( ! isset( $wp_scripts->registered[ $fancybox_handler ] ) ) {
			return;
		}

		wp_add_inline_script(
			$fancybox_handler,
			'(function($){
				const defaults = $ && $.fancybox && $.fancybox.defaults;

				if (!defaults) {
					return;
				}

				// Fancybox calls it for an item without a caption too, which then has this function for one.
				defaults.caption = function (instance, item) {
					const { $orig, caption } = item.opts;

					if ("function" === typeof caption) {
						return "";
					}

					return $orig && "string" === typeof caption ? $("<i>").text(caption).html() : caption;
				};
			}(window.jQuery));'
		);
	}
}

new Visual_Portfolio_Fancybox();
