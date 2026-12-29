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
	 * Leave only text formatting, links and images in the captions of
	 * `data-fancybox` links, wherever a caption is set. Fancybox is no longer
	 * updated, and inserts them as they are. Items a script opens without such
	 * a link keep their captions.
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

				const tags = "a,b,blockquote,br,cite,code,del,div,em,h1,h2,h3,h4,h5,h6,hr,i,img,ins,li,mark,ol,p,q,s,small,span,strong,sub,sup,time,u,ul";
				const attributes = /^(alt|aria-label|class|dir|height|href|lang|rel|src|style|target|title|width)$/;

				function clean(html) {
					// Nothing loads or runs in this document.
					const { body } = new DOMParser().parseFromString(html, "text/html");

					body.querySelectorAll("*").forEach(function (el) {
						if (el.matches("script,style")) {
							el.remove();
						} else if (!(el instanceof HTMLElement) || !el.matches(tags)) {
							el.replaceWith(...el.childNodes);
						} else {
							[...el.attributes].forEach(function ({ name, value }) {
								const link = document.createElement("a");

								link.href = value;

								if (!attributes.test(name) || ("href" === name && "javascript:" === link.protocol)) {
									el.removeAttribute(name);
								}
							});
						}
					});

					return body.innerHTML;
				}

				function cleanCaption(options) {
					const { caption } = options || {};

					if ("string" === typeof caption || Array.isArray(caption) || $.isPlainObject(caption)) {
						options.caption = clean(String(caption));
					}
				}

				function cleanBeforeOpen(fancybox) {
					const { open } = fancybox || {};

					if (!open) {
						return;
					}

					fancybox.open = function (items) {
						$.each($.makeArray(items), function (index, item) {
							if (!(item instanceof $ || item instanceof Element)) {
								return;
							}

							$(item).filter("[data-fancybox]").each(function () {
								const $link = $(this);
								const data = $link.data();

								if ($link.is("[data-caption]")) {
									// jQuery reads a caption such as {"a":1} as an object. Its text is in the attribute.
									if ("object" === typeof data.caption && !(data.caption instanceof $)) {
										data.caption = $link.attr("data-caption");
									}

									$link.attr("data-caption", clean($link.attr("data-caption")));
								}

								[data, data.mobile, data.options, data.options && data.options.mobile].forEach(cleanCaption);
							});
						});

						return open.apply(this, arguments);
					};
				}

				if ($.fancybox) {
					cleanBeforeOpen($.fancybox);
					return;
				}

				// With `defer` or `async`, which optimizers add, Fancybox comes after this script.
				Object.defineProperty($, "fancybox", {
					configurable: true,
					enumerable: true,
					set(fancybox) {
						Object.defineProperty($, "fancybox", { configurable: true, enumerable: true, writable: true, value: fancybox });
						cleanBeforeOpen(fancybox);
					},
				});
			}(window.jQuery));'
		);
	}
}

new Visual_Portfolio_Fancybox();
