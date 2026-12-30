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
	 *
	 * The other options in the attributes of a link hold words, numbers and
	 * addresses only. The options a script sets are not limited.
	 */
	public function wp_enqueue_scripts() {
		$wp_scripts       = wp_scripts();
		$fancybox_handler = 'fancybox';

		if ( ! isset( $wp_scripts->registered[ $fancybox_handler ] ) ) {
			return;
		}

		wp_add_inline_script(
			$fancybox_handler,
			'(function cleanLinks($, isLate){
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

				// The same address, without the characters that end an attribute or start a tag.
				function encodeAddress(address) {
					return address.replace(/["<]/g, (char) => encodeURIComponent(char));
				}

				function isScript(address) {
					return /^javascript:/i.test(address.replace(/[\0-\x20]/g, ""));
				}

				// Unlike in `$.isPlainObject` of older jQuery, any object of an attribute counts.
				function isList(value) {
					return Array.isArray(value) || (!!value && Object.prototype === Object.getPrototypeOf(value));
				}

				// jQuery before 3.4 merges this name into every object of the page.
				function dropPrototypes(values, marked) {
					delete values["__proto__"];

					Object.keys(marked).forEach(function (name) {
						if (isList(marked[name]) && isList(values[name])) {
							dropPrototypes(values[name], marked[name]);
						}
					});
				}

				// `marked` are the same values as the attributes hold them. A value that differs is set by a script, and stays.
				function cleanValues(values, marked) {
					const result = Array.isArray(values) ? [] : {};

					Object.entries(values).forEach(function ([name, value]) {
						const isObject = isList(value);

						if (!(name in marked) || "function" === typeof value || (!isObject && value !== marked[name])) {
							result[name] = value;
						} else if (/^(ajax|media|\$.*|on.*|.*tpl)$/i.test(name)) {
							return;
						} else if (isObject) {
							result[name] = cleanValues(value, Object(marked[name]));
						} else if (!("parentEl" === name ? /</ : /["<]|javascript:/i).test(String(value).replace(/[\0-\x20]/g, ""))) {
							result[name] = value;
						}
					});

					return result;
				}

				function cleanOptions(options, marked) {
					const result = {};

					Object.entries(Object(options)).forEach(function ([name, value]) {
						const isOption = name in $.fancybox.defaults || /^(\$thumb|\$trigger|srcset|thumb|videoFormat)$/.test(name);
						const cleaned = cleanValues({ [name]: value }, marked);

						if (!isOption || "caption" === name) {
							// Captions are clean by now, and Fancybox does not use the rest.
							result[name] = value;
						} else if ("mobile" === name && isList(value)) {
							result.mobile = cleanOptions(value, Object(marked.mobile));

							["type", "defaultType"].forEach(function (key) {
								if (key in Object(marked.mobile)) {
									delete result.mobile[key];
								}
							});
						} else if ("i18n" === name && JSON.stringify(cleaned.i18n) !== JSON.stringify(value)) {
							// Fancybox prints the name of a text it does not find, so all of them go.
							return;
						} else if (!("defaultType" === name && value === marked[name] && /^(ajax|html)$/.test(value))) {
							Object.assign(result, cleaned);
						}
					});

					return result;
				}

				// Only an HTML page of the site itself opens in an `ajax` link.
				function getAjaxOptions() {
					let request;

					return {
						settings: {
							dataType: "html",
							xhr() {
								request = $.ajaxSettings.xhr();

								return request;
							},
							converters: {
								"text html"(html) {
									if (new URL(request.responseURL).origin !== location.origin || !/^text\/html/i.test(request.getResponseHeader("Content-Type"))) {
										throw new Error("Not a page of the site");
									}

									return html;
								},
							},
						},
					};
				}

				// The data of a link for Fancybox, without what only a script may set.
				function getCleanData($link, settings) {
					const data = $link.data();
					const marked = $($link[0].cloneNode(false)).data();
					const { isMobile, defaults } = $.fancybox;

					dropPrototypes(data, marked);

					const result = cleanOptions(data, marked);

					result.options = cleanOptions(data.options, Object(marked.options));

					// Merged in the order of Fancybox: the options of a script, then those of the link.
					const own = $.extend(true, {}, defaults, settings);
					$.extend(true, own, isMobile && own.mobile);
					const used = $.extend(true, {}, own, result, result.options);
					$.extend(true, used, isMobile && used.mobile);

					// An option of the link, and whether it comes from an attribute.
					function read(name) {
						const [values, attributes] = undefined === Object(data.options)[name] ? [data, marked] : [data.options, Object(marked.options)];
						const value = values[name];

						return { value, isMarked: value === attributes[name] || "object" === typeof attributes[name] };
					}

					// Fancybox writes the address of the picture in a link into its thumbnails.
					$link.add(own.$trigger).find("img").each(function () {
						if (/["<]/.test(this.src)) {
							this.src = encodeAddress(this.src);
						}
					});

					const type = read("type");
					const src = read("src");
					const address = String(src.value || $link.attr("href") || "");

					if (own.src || (src.value && !src.isMarked) || !address) {
						return result;
					}

					const usedType = used.type || (!address.startsWith("#") && "html" === used.defaultType && "html");
					const isInline = "inline" === usedType || (!usedType && address.startsWith("#"));

					if (("html" === type.value && type.isMarked) || isScript(address) || (address.includes("<") && (isInline || "ajax" === usedType))) {
						// Fancybox shows its message about content that cannot be loaded.
						result.options.type = "error";
						result.options.mobile = $.extend({}, result.options.mobile, { type: "error" });
					} else if (isInline || "ajax" === usedType || "html" === usedType) {
						result.options.src = address;
					} else {
						result.options.src = encodeAddress(address);
					}

					if ("ajax" === type.value && type.isMarked) {
						result.options.ajax = getAjaxOptions();
					}

					return result;
				}

				// A value a script has set in the meantime stays.
				function replaceData(data, from, to) {
					Object.keys({ ...from, ...to }).forEach(function (name) {
						if (data[name] !== from[name]) {
							return;
						}

						if (name in to) {
							data[name] = to[name];
						} else {
							delete data[name];
						}
					});
				}

				function cleanBeforeOpen(fancybox) {
					const { open } = fancybox || {};

					if (!open || fancybox.hasCleanLinks) {
						return;
					}

					fancybox.hasCleanLinks = true;
					fancybox.open = function (items, settings) {
						const originals = new Map();

						// Fancybox puts the name of a group into a selector. With a quote in it, links without the attribute can match too.
						const hasQuote = $("[data-fancybox]").is(function () {
							return $(this).attr("data-fancybox").includes("\"");
						});

						try {
							$.each($.makeArray(items), function (index, item) {
								if (!(item instanceof $ || item instanceof Element)) {
									return;
								}

								$(item).filter(hasQuote ? "*" : "[data-fancybox]").each(function () {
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

								const $link = $(item).first();

								// Version 2 reads other attributes.
								if ($link[0] instanceof Element && !originals.has($link[0]) && /^3\./.test(fancybox.version)) {
									const data = $link.data();
									const original = { ...data };
									const cleaned = getCleanData($link, settings);

									originals.set($link[0], [data, cleaned, original]);
									replaceData(data, original, cleaned);
								}
							});

							return open.apply(this, arguments);
						} finally {
							// Fancybox has copied the options. The scripts of a theme read the link as it was.
							originals.forEach((values) => replaceData(...values));
						}
					};
				}

				cleanBeforeOpen($.fancybox);

				if (isLate) {
					return;
				}

				// An optimizer can load Fancybox after another script has set `$.fancybox`, or into another copy of jQuery.
				// The click is for a script without a `load` event, such as an inline one.
				["load", "click"].forEach(function (type) {
					document.addEventListener(type, function () {
						const { jQuery } = window;

						if (jQuery && jQuery.fancybox && jQuery.fancybox.open && !jQuery.fancybox.hasCleanLinks) {
							cleanLinks(jQuery, true);
						}
					}, true);
				});

				if ($.fancybox) {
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
