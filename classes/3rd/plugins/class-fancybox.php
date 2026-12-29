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
				if (!$) {
					return;
				}

				// Captions are ready here and not shown yet. One that a theme builds keeps the markup of the theme.
				$(document).on("onInit.fb", function (e, instance) {
					$.each(instance.group, function (index, { opts }) {
						const $link = opts.$orig;

						if (!$link || !$link.is("[data-fancybox]") || "string" !== typeof opts.caption) {
							return;
						}

						const { caption, options } = $link.data();

						// jQuery reads a caption such as {"a":1} as an object, so its text comes from the attribute.
						[
							[options && options.caption, options && options.caption],
							[caption, $link.attr("data-caption")]
						].forEach(function ([value, text]) {
							if (value && text) {
								opts.caption = opts.caption.split(String(value)).join($("<i>").text(text).html());
							}
						});
					});
				});
			}(window.jQuery));'
		);
	}
}

new Visual_Portfolio_Fancybox();
