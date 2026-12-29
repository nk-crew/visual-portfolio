<?php
/**
 * Block Item Template.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Visual Portfolio Item Template block.
 */
class Visual_Portfolio_Block_Item_Template {
	/**
	 * Handle of the block stylesheet.
	 */
	const STYLE = 'visual-portfolio-block-item-template';

	/**
	 * Identifier of the layout script module.
	 */
	const VIEW_MODULE = 'visual-portfolio-block-item-template-view';

	/**
	 * Identifier of the masonry and justified script module.
	 */
	const LAYOUTS_MODULE = 'visual-portfolio-block-item-template-layouts-view';

	/**
	 * Interactivity store of the layouts.
	 *
	 * A store of its own rather than the family store: the layouts are the one
	 * part of the item template with a front end, and keeping them here is what
	 * lets a gallery that needs no layout script load none.
	 */
	const VIEW_MODULE_STORE = 'visual-portfolio/item-template';

	/**
	 * Handle of the carousel stylesheet.
	 */
	const CAROUSEL_STYLE = 'visual-portfolio-reuse-carousel';

	/**
	 * Version of the vendored carousel assets.
	 */
	private const CAROUSEL_VERSION = '0.2.6';

	/**
	 * Handle of the script that keeps the timelines of an effect where the
	 * browser has none - Firefox, Safari before 26.
	 */
	const TIMELINES = 'visual-portfolio-carousel-timelines';

	/**
	 * Constructor.
	 */
	public function __construct() {
		add_action( 'init', array( $this, 'register_block' ), 11 );

		// editor. Late, so that the editor bundle it attaches to is registered.
		add_action( 'enqueue_block_assets', array( $this, 'enqueue_tiles_presets' ), 20 );

		// styles. On the page and in the editor canvas alike. Early, so that
		// Pro's screen counts, printed at the same weight, come after the
		// ladder steps and win over them.
		add_action( 'enqueue_block_assets', array( $this, 'add_screen_style' ), 5 );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_classic_carousel_style' ) );
	}

	/**
	 * Load carousel CSS before paint on classic templates that print late styles in the footer.
	 *
	 * @return void
	 */
	public function enqueue_classic_carousel_style() {
		if ( wp_is_block_theme() || ( wp_should_load_block_assets_on_demand() && has_action( 'wp_template_enhancement_output_buffer_started', 'wp_hoist_late_printed_styles' ) ) ) {
			return;
		}

		wp_enqueue_style( self::STYLE . '-carousel' );
	}

	/**
	 * The rules a narrower screen is drawn by, inside the media query of each
	 * screen.
	 *
	 * The last two steps of the column ladder - two columns at most on a
	 * tablet, one on a phone - and the gap a gallery was given for a screen.
	 * Printed with the stylesheet rather than written into it, because a
	 * stylesheet cannot read the breakpoints of a theme, and these have to
	 * match the editor's Tablet and Mobile previews. The gap outweighs the
	 * gallery's own, which is an inline style.
	 *
	 * @return string CSS.
	 */
	public static function get_screen_rules() {
		$steps = array(
			'tablet' => 2,
			'mobile' => 1,
		);
		$rules = '';

		// The queries are built by the editor out of breakpoints it has
		// checked are plain lengths, and the screen names are this class's own.
		foreach ( self::get_screen_queries() as $screen => $query ) {
			$rules .= sprintf(
				'%1$s{.wp-block-visual-portfolio-item-template:not(.vp-layout-auto-columns){--vp-layout-current-columns:min(var(--vp-layout-columns, 3), %2$d)}.wp-block-visual-portfolio-item-template.vp-has-%3$s-gap{--vp-layout-gap:var(--vp-layout-gap-%3$s)!important}.wp-block-visual-portfolio-item-template.vp-has-%3$s-row-gap{--vp-layout-row-gap:var(--vp-layout-row-gap-%3$s)!important}}',
				$query,
				$steps[ $screen ],
				$screen
			);
		}

		return $rules;
	}

	/**
	 * Attach the rules of the narrower screens to the stylesheet.
	 *
	 * @return void
	 */
	public function add_screen_style() {
		static $added = false;

		if ( $added ) {
			return;
		}

		$added = true;
		$rules = self::get_screen_rules();

		if ( $rules ) {
			wp_add_inline_style( self::STYLE, $rules );
		}
	}

	/**
	 * The screens a column count can be set for, and the media query each
	 * one answers to.
	 *
	 * The screens are the editor's own. Since 7.1 the editor styles a block
	 * per viewport - Responsive styles in its View menu, the Tablet and Mobile
	 * previews cut at the breakpoints the theme declares in `settings.viewport`
	 * of `theme.json`, or at the 782px and 480px the editor falls back to -
	 * and a count set for a screen has to apply exactly where the editor
	 * showed it. So the queries are asked of the editor rather than written
	 * here, which is also what keeps them in step with a theme that moves
	 * the breakpoints.
	 *
	 * The queries are ranges, the way the editor's are: the tablet count is
	 * the tablet's alone, and a phone with no count of its own steps the
	 * desktop count down the ladder the stylesheet walks.
	 *
	 * @return array screen name to media query, `@media` included.
	 */
	public static function get_screen_queries() {
		$queries = method_exists( 'WP_Theme_JSON', 'get_viewport_media_queries' )
			? WP_Theme_JSON::get_viewport_media_queries( wp_get_global_settings( array( 'viewport' ) ) )
			: array();

		$screens = array();

		foreach ( array( 'tablet', 'mobile' ) as $screen ) {
			if ( ! empty( $queries[ '@' . $screen ] ) ) {
				$screens[ $screen ] = $queries[ '@' . $screen ];
			}
		}

		return $screens;
	}

	/**
	 * Hand the tiles patterns to the picker.
	 *
	 * Alongside the editor bundle rather than through `block_editor_settings_all`:
	 * the editor passes the block editor a fixed list of settings and drops
	 * everything it does not know, so a filter written for our own data would
	 * never arrive.
	 *
	 * @return void
	 */
	public function enqueue_tiles_presets() {
		if ( ! wp_script_is( 'visual-portfolio-gutenberg', 'registered' ) ) {
			return;
		}

		wp_localize_script(
			'visual-portfolio-gutenberg',
			'VPGalleryTilesPresets',
			$this->get_tiles_presets()
		);
	}

	/**
	 * The tiles patterns the picker offers.
	 *
	 * The catalogue of the legacy layout, in the same notation, so a gallery
	 * that used a preset there finds it here. Pro and themes add their own -
	 * the picker draws whatever the filter returns.
	 *
	 * @return array
	 */
	public function get_tiles_presets() {
		$presets = array(
			'1|1,0.5|',
			'2|1,1|',
			'2|1,0.8|',
			'2|1,1.34|',
			'2|1,1.2|1,1.2|1,0.67|1,0.67|',
			'2|1,1.2|1,0.67|1,1.2|1,0.67|',
			'2|1,0.67|1,1|1,1|1,1|1,1|1,0.67|',
			'3|1,1|',
			'3|1,0.8|',
			'3|1,1.3|',
			'3|1,1|1,1|1,1|1,1.3|1,1.3|1,1.3|',
			'3|1,1|1,1|1,2|1,1|1,1|1,1|1,1|1,1|',
			'3|1,2|1,1|1,1|1,1|1,1|1,1|1,1|1,1|',
			'3|1,1|1,2|1,1|1,1|1,1|1,1|1,1|1,1|',
			'3|1,1|1,2|1,1|1,1|1,1|1,1|2,0.5|',
			'3|1,0.8|1,1.6|1,0.8|1,0.8|1,1.6|1,0.8|1,0.8|1,0.8|1,0.8|1,0.8|',
			'3|1,0.8|1,1.6|1,0.8|1,0.8|1,1.6|1,1.6|1,0.8|1,0.8|1,0.8|',
			'3|1,0.8|1,0.8|1,1.6|1,0.8|1,0.8|1,1.6|1,1.6|1,0.8|1,0.8|',
			'3|1,0.8|1,0.8|1,1.6|1,0.8|1,0.8|1,0.8|1,1.6|1,1.6|1,0.8|',
			'3|1,1|2,1|1,1|2,0.5|1,1|',
			'3|1,1|2,1|1,1|1,1|1,1|1,1|2,0.5|1,1|',
			'3|1,2|2,0.5|1,1|1,2|2,0.5|',
			// The Tiles Mosaic pattern, so a gallery started from it finds its
			// shape among the presets.
			'3|1,1|2,0.5|1,1|1,2|1,1|',
			'4|1,1|',
			'4|1,1|1,1.34|1,1|1,1.34|1,1.34|1,1.34|1,1|1,1|',
			'4|1,0.8|1,1|1,0.8|1,1|1,1|1,1|1,0.8|1,0.8|',
			'4|1,1|1,1|2,1|1,1|1,1|2,1|1,1|1,1|1,1|1,1|',
			'4|2,1|2,0.5|2,0.5|2,0.5|2,1|2,0.5|',
		);

		/**
		 * Filters the tiles patterns offered by the layout picker.
		 *
		 * Values are the tiles notation - columns, then the width and height of
		 * every tile of the repeating pattern, as in `3|1,1|2,0.5|`.
		 *
		 * @param array $presets tiles notations.
		 */
		return array_values(
			array_unique( array_filter( (array) apply_filters( 'vpf_loop_tiles_presets', $presets ) ) )
		);
	}

	/**
	 * Register Block.
	 */
	public function register_block() {
		Visual_Portfolio_Assets::register_style( self::STYLE, 'build/gutenberg/blocks/item-template/style' );
		wp_style_add_data( self::STYLE, 'rtl', 'replace' );

		Visual_Portfolio_Assets::register_style( self::STYLE . '-carousel', 'build/gutenberg/blocks/item-template/carousel', array( self::STYLE ) );
		wp_style_add_data( self::STYLE . '-carousel', 'rtl', 'replace' );

		Visual_Portfolio_Assets::register_style( self::STYLE . '-editor', 'build/gutenberg/blocks/item-template/editor', array( self::STYLE . '-carousel' ) );
		wp_style_add_data( self::STYLE . '-editor', 'rtl', 'replace' );

		wp_register_style(
			self::CAROUSEL_STYLE,
			visual_portfolio()->plugin_url . 'assets/vendor/reuse-carousel/styles.css',
			array(),
			self::CAROUSEL_VERSION
		);

		// A classic script rather than a part of the view module, so it runs
		// for every effect an install adds, on the events the module
		// announces, and does nothing where the browser has the timelines.
		Visual_Portfolio_Assets::register_script( self::TIMELINES, 'build/gutenberg/blocks/item-template/timelines' );

		$modules = array(
			self::VIEW_MODULE    => 'view',
			self::LAYOUTS_MODULE => 'layouts-view',
		);

		foreach ( $modules as $module => $name ) {
			$path  = 'build/gutenberg/blocks/item-template/' . $name;
			$asset = Visual_Portfolio_Assets::get_asset_file( $path, 'script' );

			wp_register_script_module( $module, visual_portfolio()->plugin_url . $path . '.js', $asset['dependencies'], $asset['version'] );
			wp_interactivity()->add_client_navigation_support_to_script_module( $module );
		}

		register_block_type_from_metadata(
			visual_portfolio()->plugin_path . 'gutenberg/blocks/item-template',
			array(
				'render_callback'   => array( $this, 'block_render' ),

				// Inner blocks are rendered per item with the item context, the
				// same way the core Post Template block does it.
				'skip_inner_blocks' => true,
			)
		);
	}

	/**
	 * The blocks a carousel is steered with.
	 *
	 * Dropped inside the item template they are not items: the template renders
	 * each of them once, beside the list rather than in it, and inside the
	 * frame the list scrolls in - which is what lays them over the slides.
	 *
	 * @var array
	 */
	const CONTROL_BLOCKS = array(
		'visual-portfolio/loop-carousel-nav',
		'visual-portfolio/loop-carousel-previous',
		'visual-portfolio/loop-carousel-next',
		'visual-portfolio/loop-carousel-indicator',
		'visual-portfolio/loop-carousel-autoplay',
		'visual-portfolio/loop-carousel-thumbnails',
	);

	/**
	 * Take the carousel controls out of a parsed item template.
	 *
	 * `innerContent` is the inner blocks in order with the markup between
	 * them, so both lists are walked together: a control leaves both, and
	 * everything else keeps its place.
	 *
	 * @param array $parsed_block - parsed block of the item template.
	 *
	 * @return array The parsed block without its controls, and the controls.
	 */
	private static function split_controls( $parsed_block ) {
		$inner_blocks  = $parsed_block['innerBlocks'] ?? array();
		$inner_content = $parsed_block['innerContent'] ?? array_fill( 0, count( $inner_blocks ), null );
		$kept          = array();
		$content       = array();
		$controls      = array();
		$index         = 0;

		foreach ( $inner_content as $chunk ) {
			if ( null !== $chunk ) {
				$content[] = $chunk;
				continue;
			}

			$inner = $inner_blocks[ $index ] ?? null;
			++$index;

			if ( ! $inner ) {
				continue;
			}

			if ( in_array( $inner['blockName'] ?? '', self::CONTROL_BLOCKS, true ) ) {
				$controls[] = $inner;
				continue;
			}

			$kept[]    = $inner;
			$content[] = null;
		}

		$parsed_block['innerBlocks']  = $kept;
		$parsed_block['innerContent'] = $content;

		return array( $parsed_block, $controls );
	}

	/**
	 * Whether anything inside the item opens the lightbox.
	 *
	 * Asked once for the list rather than per item: resolving the popup of an
	 * item reads the attachment and its meta, and a gallery whose items are
	 * plain links has nothing to open.
	 *
	 * @param array $blocks - inner blocks of the item template.
	 *
	 * @return bool
	 */
	private static function opens_a_popup( $blocks ) {
		foreach ( $blocks as $inner ) {
			if ( isset( $inner['attrs']['clickAction'] ) && in_array( $inner['attrs']['clickAction'], array( 'popup', Visual_Portfolio_Popup::URL_OR_POPUP ), true ) ) {
				return true;
			}

			if ( ! empty( $inner['innerBlocks'] ) && self::opens_a_popup( $inner['innerBlocks'] ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Map a resolved loop item to the block context of the item blocks.
	 *
	 * The single mapping of item data to context: the render callback and the
	 * editor preview endpoint both go through here, so an item block cannot see
	 * different data on the two sides.
	 *
	 * @param array  $item    - item data, see `Visual_Portfolio_Items::default_item_args()`.
	 * @param array  $options - portfolio options the item was resolved with.
	 * @param string $prefix  - prefix of the returned keys. Block context is namespaced,
	 *                          a REST response is not.
	 * @param array  $popup   - the item's popup, see `Visual_Portfolio_Popup::get_item_popup()`,
	 *                          when anything in the item opens the lightbox.
	 *
	 * @return array
	 */
	public static function map_item_to_context( $item, $options, $prefix = 'vp/', $popup = array() ) {
		$context = array(
			'vp/itemId'            => $item['uid'] ?? '',
			'vp/itemPostId'        => $item['post_id'] ?? '',

			// May be an integer or a string: the Pro social sources address remote
			// images by ids like `vpf_pro_social_instagram_123`. Never cast it.
			'vp/itemImgId'         => $item['image_id'] ?? '',
			'vp/itemImgUrl'        => self::get_item_image_url( $item ),

			// Known only for an image inserted from a URL, which has no
			// attachment to answer with its size.
			'vp/itemImgWidth'      => $item['image_width'] ?? 0,
			'vp/itemImgHeight'     => $item['image_height'] ?? 0,
			'vp/itemImgAlt'        => $item['alt'] ?? '',
			'vp/itemNoImgId'       => $item['no_image'] ?? '',
			'vp/itemFocalPoint'    => $item['focal_point'] ?? '',
			'vp/itemUrl'           => $item['url'] ?? '',
			'vp/itemAriaLabel'     => Visual_Portfolio_Items::get_item_aria_label( $item ),
			'vp/itemNumber'        => $item['number'] ?? 0,
			'vp/itemTitle'         => $item['title'] ?? '',
			'vp/itemContent'       => $item['content'] ?? '',
			'vp/itemExcerpt'       => $item['excerpt'] ?? '',
			'vp/itemCategories'    => $item['categories'] ?? array(),
			'vp/itemFormat'        => $item['format'] ?? '',
			'vp/itemVideoUrl'      => $item['video'] ?? '',
			'vp/itemAuthor'        => $item['author'] ?? '',
			'vp/itemAuthorUrl'     => $item['author_url'] ?? '',
			'vp/itemAuthorAvatar'  => $item['author_avatar'] ?? '',
			'vp/itemPublishedTime' => $item['published_time'] ?? '',
			'vp/itemModifiedTime'  => $item['modified_time'] ?? '',
			'vp/itemCommentsCount' => $item['comments_count'] ?? '',
			'vp/itemCommentsUrl'   => $item['comments_url'] ?? '',
			'vp/itemViewsCount'    => $item['views_count'] ?? '',
			'vp/itemReadingTime'   => $item['reading_time'] ?? '',

			// Resolved by the caller, so that an item block only has to decide
			// whether to open it, and a gallery with nothing to open asks for
			// nothing.
			'vp/itemPopupData'     => $popup,
		);

		/**
		 * Filters the block context of a single loop item.
		 *
		 * The extension point for item data the free plugin does not have, such
		 * as the Pro hover image, album and popup keys. Keys are always
		 * namespaced here, whichever prefix the caller asked for.
		 *
		 * @param array $context context keys of the item.
		 * @param array $item    item data.
		 * @param array $options portfolio options.
		 */
		$context = apply_filters( 'vpf_loop_item_context', $context, $item, $options );

		// Settings > Discussion > Show Avatars decides for the whole site, the way
		// `get_avatar()` does for core's blocks, and that holds for an avatar a
		// filter added too.
		if ( ! get_option( 'show_avatars' ) ) {
			$context['vp/itemAuthorAvatar'] = '';
		}

		if ( 'vp/' === $prefix ) {
			return $context;
		}

		$result = array();

		foreach ( $context as $key => $value ) {
			if ( 0 === strpos( $key, 'vp/' ) ) {
				$key = substr( $key, 3 );
			}

			$result[ $prefix . $key ] = $value;
		}

		return $result;
	}

	/**
	 * Core post context for an item in a rendered or editor gallery.
	 *
	 * @param array $item    - resolved item data.
	 * @param array $options - portfolio options the item was resolved with.
	 * @return array
	 */
	public static function get_item_post_context( $item, $options ) {
		$post_id   = (int) ( $item['post_id'] ?? 0 );
		$post_type = $item['post_type'] ?? '';

		if ( ! $post_id && 'images' === ( $options['content_source'] ?? '' ) ) {
			$image_id = (int) ( $item['image_id'] ?? 0 );

			if ( $image_id > 0 && 'attachment' === get_post_type( $image_id ) ) {
				$post_id   = $image_id;
				$post_type = 'attachment';
			}
		}

		if ( $post_id > 0 && ! $post_type ) {
			$post_type = get_post_type( $post_id );
		}

		return array(
			'postId'   => $post_id > 0 ? $post_id : null,
			'postType' => $post_id > 0 && $post_type ? $post_type : null,
		);
	}

	/**
	 * Whether the template includes a block that consumes core post context.
	 *
	 * @param array $blocks - parsed inner blocks.
	 * @return bool
	 */
	private static function uses_post_context( $blocks ) {
		$registry = WP_Block_Type_Registry::get_instance();

		foreach ( $blocks as $block ) {
			$type = $registry->get_registered( $block['blockName'] ?? '' );

			if ( array_intersect( array( 'postId', 'postType' ), $type->uses_context ?? array() ) || self::uses_post_context( $block['innerBlocks'] ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Every context key a gallery item can carry.
	 *
	 * Written out rather than read off `map_item_to_context()`: the block
	 * bindings source declares the keys it needs at registration time, before
	 * any item exists, and mapping an empty item to find out would run the
	 * `vpf_loop_item_context` callbacks of Pro and themes with nothing to map.
	 * `test-class-block-bindings.php` holds the two lists together.
	 *
	 * The trailing four are the keys reserved for Pro in `03-pro-integration.md`
	 * - free never fills them, and declaring them here means a Pro item value
	 * can be bound without Pro touching this source.
	 *
	 * @return array
	 */
	public static function get_context_keys() {
		return array(
			'vp/itemId',
			'vp/itemPostId',
			'vp/itemImgId',
			'vp/itemImgUrl',
			'vp/itemImgWidth',
			'vp/itemImgHeight',
			'vp/itemImgAlt',
			'vp/itemNoImgId',
			'vp/itemFocalPoint',
			'vp/itemUrl',
			'vp/itemAriaLabel',
			'vp/itemNumber',
			'vp/itemTitle',
			'vp/itemContent',
			'vp/itemExcerpt',
			'vp/itemCategories',
			'vp/itemFormat',
			'vp/itemVideoUrl',
			'vp/itemAuthor',
			'vp/itemAuthorUrl',
			'vp/itemAuthorAvatar',
			'vp/itemPublishedTime',
			'vp/itemModifiedTime',
			'vp/itemCommentsCount',
			'vp/itemCommentsUrl',
			'vp/itemViewsCount',
			'vp/itemReadingTime',
			'vp/itemHoverImgId',
			'vp/itemHoverImgFocalPoint',
			'vp/itemHoverVideoUrl',
			'vp/itemPopupData',
			'vp/itemAlbumUrl',
		);
	}

	/**
	 * Fallback image URL of an item.
	 *
	 * Item blocks render images through `Visual_Portfolio_Images`, which resolves
	 * sizes, srcset and the remote images of the Pro sources. This URL is for the
	 * places that need a plain address, such as the editor preview.
	 *
	 * @param array $item - item data.
	 *
	 * @return string
	 */
	private static function get_item_image_url( $item ) {
		$image_id = $item['image_id'] ?? '';

		// An image inserted from a URL carries its address.
		if ( ! $image_id ) {
			return (string) ( $item['image_url'] ?? '' );
		}

		// Remote images of the Pro sources have no attachment to resolve - their
		// URL arrives with `vpf_loop_item_context`.
		if ( ! is_numeric( $image_id ) ) {
			return '';
		}

		$url = Visual_Portfolio_Images::wp_get_attachment_image_url( $image_id, $item['img_size'] ?? 'vp_xl' );

		return $url ? $url : '';
	}

	/**
	 * Layout the block was saved with.
	 *
	 * @param array $attributes - block attributes.
	 *
	 * @return string
	 */
	private function get_layout_type( $attributes ) {
		$layout_type = isset( $attributes['layoutType'] ) ? (string) $attributes['layoutType'] : 'grid';

		return in_array( $layout_type, array( 'grid', 'masonry', 'tiles', 'justified', 'carousel' ), true ) ? $layout_type : 'grid';
	}

	/**
	 * Whether the columns of a layout follow the container rather than a count.
	 *
	 * Tiles carry their columns in the notation and justified has none, so
	 * neither has a mode to choose.
	 *
	 * @param array  $attributes  - block attributes.
	 * @param string $layout_type - resolved layout.
	 *
	 * @return bool
	 */
	private function is_auto_columns( $attributes, $layout_type ) {
		if ( 'tiles' === $layout_type || 'justified' === $layout_type ) {
			return false;
		}

		return 'auto' === ( $attributes['layoutColumnsMode'] ?? 'auto' );
	}

	/**
	 * Columns of a layout.
	 *
	 * A count in manual mode, and the most the layout may reach in auto mode -
	 * where how many there really are is a question only the container can
	 * answer. Tiles are the exception: the number is written into the tiles
	 * notation rather than chosen with the controls.
	 *
	 * @param array  $attributes  - block attributes.
	 * @param string $layout_type - resolved layout.
	 *
	 * @return int
	 */
	private function get_layout_columns( $attributes, $layout_type ) {
		if ( 'tiles' === $layout_type ) {
			$parsed = Visual_Portfolio_Tiles_Parser::parse( $attributes['layoutTiles'] ?? '' );

			return $parsed['columns'];
		}

		$columns = isset( $attributes['layoutColumnCount'] ) ? (int) $attributes['layoutColumnCount'] : 3;

		return max( 1, min( Visual_Portfolio_Tiles_Parser::MAX_COLUMNS, $columns ) );
	}

	/**
	 * How many slides of a repeating carousel sit at its seam.
	 *
	 * The loop is carried by moving trailing slides round to the front, and
	 * the library moves as many of them as it takes to cover the padding it
	 * rests behind - half the width of the list, which is roughly half a
	 * screenful of slides and one more. Those are the slides drawn before the
	 * first one, where nothing that loads an image on sight will look.
	 *
	 * Sized by the frame rather than by the gallery, so forty slides at four
	 * across warm three images and not forty.
	 *
	 * @param array $attributes - block attributes.
	 * @param int   $columns    - slides across the frame.
	 * @param int   $total      - slides in the gallery.
	 *
	 * @return int Slides at the end of the list to load up front.
	 */
	private function get_seam_size( $attributes, $columns, $total ) {
		// Two answers the server cannot work out: auto columns with no maximum
		// come back as one column, and slides of their own width have no count
		// at all. Three across is the shape of the default gallery, and it is
		// the honest guess for both.
		if (
			! empty( $attributes['carouselAutoWidth'] ) ||
			( 'auto' === ( $attributes['layoutColumnsMode'] ?? 'auto' ) && empty( $attributes['layoutColumnCount'] ) )
		) {
			$columns = 3;
		}

		return max( 1, min( $total, (int) ceil( $columns / 2 ) + 1 ) );
	}

	/**
	 * Loading attributes the image of an item should carry.
	 *
	 * The first row is above the fold whatever the page around it looks like, so
	 * it is loaded rather than deferred, and the very first picture is announced
	 * as the one worth fetching first - the candidate for the largest paint.
	 * Exactly one image is ever marked: a page where everything is urgent has
	 * nothing urgent on it.
	 *
	 * Core decides for every other item on its own, through
	 * `wp_get_loading_optimization_attributes()`, which counts the images before
	 * this gallery on the page as well - so a loop under a hero image does not
	 * take the priority away from it.
	 *
	 * `fetchpriority="high"` doubles as the marker that keeps our own lazy
	 * loading off the image, see `get_image_blocked_attributes()`.
	 *
	 * @param int  $index     - position of the item on the rendered page, from zero.
	 * @param int  $first_row - number of items in the first row.
	 * @param bool $up_front    - whether this image is loaded up front regardless.
	 *
	 * @return array Attributes to merge into the image, possibly empty.
	 */
	private function get_image_loading_attributes( $index, $first_row, $up_front = false ) {
		// Core's own flag rather than a counter of ours: it is per request, so a
		// second gallery does not split the priority budget with the first, and
		// it is the same flag a hero image above the loop claims - whoever comes
		// first keeps it.
		if ( 0 === $index && wp_high_priority_element_flag() ) {
			wp_high_priority_element_flag( false );

			return array(
				'loading'       => 'eager',
				'fetchpriority' => 'high',
			);
		}

		// A carousel that repeats shows its last slides before its first,
		// moved there by a transform - which is where nothing that loads an
		// image on sight looks. Those are loaded up front, and kept from the
		// plugin's own lazy loading.
		if ( $up_front ) {
			return array(
				'loading'        => 'eager',
				'data-skip-lazy' => 'true',
			);
		}

		return $index < $first_row ? array( 'loading' => 'eager' ) : array();
	}

	/**
	 * Layout classes and variables printed on the list.
	 *
	 * A public contract: themes override a gallery by redeclaring these,
	 * without touching the markup.
	 *
	 * @param array  $attributes  - block attributes.
	 * @param string $layout_type - resolved layout.
	 *
	 * @return array `[ classes, styles ]`.
	 */
	private function get_layout_props( $attributes, $layout_type ) {
		$columns = $this->get_layout_columns( $attributes, $layout_type );
		$classes = array();
		$gap     = visual_portfolio_get_block_gap( $attributes['style']['spacing']['blockGap'] ?? '' );
		$row_gap = visual_portfolio_get_block_gap( $attributes['style']['spacing']['blockGap'] ?? '', 'top' );

		// Auto mode reads the count as a maximum, and zero lifts it - which is
		// what the control promises. `get_layout_columns()` floors it at one,
		// because its other caller needs a real count for the first row.
		$is_auto = $this->is_auto_columns( $attributes, $layout_type );
		$maximum = $is_auto && empty( $attributes['layoutColumnCount'] ) ? 0 : $columns;

		$styles = sprintf( '--vp-layout-columns:%d;', $maximum );

		if ( '' !== $gap ) {
			$styles .= sprintf( '--vp-layout-gap:%s;', $gap );
		}

		// Unset or the same, the rows keep the gap of the columns.
		if ( '' !== $row_gap && $row_gap !== $gap ) {
			$styles .= sprintf( '--vp-layout-row-gap:%s;', $row_gap );
		}

		// A gap of its own for a narrower screen, applied by the rules of
		// `get_screen_rules()`, each axis by a class of its own: an axis the
		// theme decides is left to the theme. The rows are written even where
		// they match the columns, to outweigh a row gap of the desktop's.
		foreach ( visual_portfolio_get_screen_block_gaps( $attributes['style'] ?? array() ) as $screen => $screen_gap ) {
			if ( '' !== $screen_gap['left'] ) {
				$classes[] = 'vp-has-' . $screen . '-gap';
				$styles   .= sprintf( '--vp-layout-gap-%1$s:%2$s;', $screen, $screen_gap['left'] );
			}

			if ( '' !== $screen_gap['top'] ) {
				$classes[] = 'vp-has-' . $screen . '-row-gap';
				$styles   .= sprintf( '--vp-layout-row-gap-%1$s:%2$s;', $screen, $screen_gap['top'] );
			}
		}

		if ( $is_auto ) {
			$minimum = $this->get_css_length( $attributes['layoutMinimumColumnWidth'] ?? '', '16rem' );

			$classes[] = 'vp-layout-auto-columns';

			$styles .= sprintf( '--vp-layout-min-column-width:%s;', $minimum );

			// The track a grid repeats. A maximum column count gives it a lower
			// bound of its own, so the grid stops growing at the count rather
			// than at the width. Without a maximum the width is the only bound.
			$styles .= $maximum
				? sprintf(
					'--vp-layout-track:max(min(%1$s, 100%%), (100%% - (var(--vp-layout-gap, 1.5rem) * %2$d)) / %3$d);',
					$minimum,
					$maximum - 1,
					$maximum
				)
				: sprintf( '--vp-layout-track:min(%s, 100%%);', $minimum );

			if ( ! empty( $attributes['layoutAutoFit'] ) ) {
				$classes[] = 'vp-layout-auto-fit';
			}
		}

		if ( 'justified' === $layout_type ) {
			$styles .= sprintf(
				'--vp-layout-row-height:%dpx;',
				max( 40, (int) ( $attributes['justifiedRowHeight'] ?? 320 ) )
			);
		}

		if ( 'carousel' === $layout_type ) {
			$styles .= sprintf( '--vp-carousel-snap-align:%s;', $this->get_carousel_snap_align( $attributes ) );
		}

		return array( $classes, $styles );
	}

	/**
	 * Where a slide of a carousel comes to rest.
	 *
	 * @param array $attributes - block attributes.
	 *
	 * @return string `start` or `center`.
	 */
	private function get_carousel_snap_align( $attributes ) {
		return 'center' === ( $attributes['carouselSnapAlign'] ?? 'start' ) ? 'center' : 'start';
	}

	/**
	 * The room a carousel keeps beside its slides, so that a gallery running
	 * the full width of the page still starts where the text above it does.
	 *
	 * A container is a width, and the room beside it is whatever the frame has
	 * over that width, halved. Never negative: a frame no wider than the
	 * container - a gallery that is not full width, a phone - is left alone,
	 * and a theme that names no width of its own is read as the frame itself,
	 * which comes to the same thing.
	 *
	 * The slides are not clipped to it. The scroll container keeps the whole
	 * width, so the slides that have not been reached yet run on past the
	 * container and off the edge of the page, which is the point of a full
	 * width carousel.
	 *
	 * @param array $attributes - block attributes.
	 *
	 * @return string CSS length, or an empty string for no room at all.
	 */
	private function get_carousel_inset( $attributes ) {
		// A container is the edge a slide starts from, and two carousels have
		// no such edge: a centred one rests every slide in the middle of the
		// frame, and one that repeats is padded by half its width at each end
		// to carry the loop.
		if ( ! empty( $attributes['carouselRepeat'] ) || 'center' === $this->get_carousel_snap_align( $attributes ) ) {
			return '';
		}

		switch ( (string) ( $attributes['carouselContainer'] ?? 'none' ) ) {
			case 'content':
				$width = 'var(--wp--style--global--content-size, 100cqw)';
				break;

			case 'wide':
				$width = 'var(--wp--style--global--wide-size, 100cqw)';
				break;

			case 'custom':
				$width = $this->get_css_length( $attributes['carouselContainerWidth'] ?? '', '' );
				break;

			default:
				$width = '';
				break;
		}

		return '' === $width ? '' : sprintf( 'max(0px, (100cqw - %s) / 2)', $width );
	}

	/**
	 * A CSS length, reduced to what a length can be made of.
	 *
	 * The value is typed in the editor and printed into an inline style.
	 *
	 * @param string $value    - raw value.
	 * @param string $fallback - value used when nothing usable is left.
	 *
	 * @return string
	 */
	private function get_css_length( $value, $fallback ) {
		$value = preg_replace( '/[^0-9a-z.%\-]/i', '', (string) $value );

		return '' === $value ? $fallback : $value;
	}

	/**
	 * Load the layout module, and answer its state the way a page without it
	 * would.
	 *
	 * Directives are evaluated on the server as well as in the browser, so a
	 * class bound to state nobody seeded would be stripped from the markup
	 * before it ever reached a browser. What is seeded here is the answer that
	 * is right with no JavaScript running: the controls that need the script
	 * stay hidden. The module overwrites it as it loads - client state wins over
	 * server state - so the browser sees its own answer before the first
	 * directive runs.
	 *
	 * @return void
	 */
	private function enqueue_view_module() {
		static $done = false;

		wp_enqueue_script_module( self::VIEW_MODULE );

		if ( $done ) {
			return;
		}

		$done = true;

		wp_interactivity_state(
			self::VIEW_MODULE_STORE,
			array(
				'hasScript' => false,
			)
		);
	}

	/**
	 * The proportion of an item's first picture, as the style of a justified item.
	 *
	 * The layout library reads it, and so does its stylesheet before any script
	 * runs, which is what lays the rows out on the first paint.
	 *
	 * @param string $item_content rendered item.
	 *
	 * @return string style attribute with a leading space, or an empty string.
	 */
	private function get_item_ratio_style( $item_content ) {
		$tags = new WP_HTML_Tag_Processor( $item_content );

		if ( ! $tags->next_tag( 'img' ) ) {
			return '';
		}

		$width  = (int) $tags->get_attribute( 'width' );
		$height = (int) $tags->get_attribute( 'height' );

		if ( $width <= 0 || $height <= 0 ) {
			return '';
		}

		return sprintf( ' style="--re-ratio:%s"', esc_attr( round( $width / $height, 4 ) ) );
	}

	/**
	 * Get the row initializer that runs as the parser reaches it.
	 *
	 * @return string
	 */
	private function get_justified_paint_script() {
		static $source;

		if ( null === $source ) {
			$path = visual_portfolio()->plugin_path . '/build/gutenberg/blocks/item-template/justified-paint.js';
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Read the generated local script.
			$source = is_readable( $path ) ? file_get_contents( $path ) : false;
		}

		// WordPress texturizes inline operators in block output outside HTML comments.
		return $source ? wp_get_inline_script_tag( "<!--\n" . $source . "\n//-->", array( 'data-cfasync' => 'false' ) ) : '';
	}

	/**
	 * Rules of a tiles pattern, ready to be printed next to the list.
	 *
	 * Scoped by a class derived from the pattern, so the rules are written once
	 * however many galleries on the page use it, and a gallery that arrives with
	 * a region swap brings the rules it needs with it.
	 *
	 * @param string $tiles - tiles notation.
	 *
	 * @return string
	 */
	private function get_tiles_style( $tiles ) {
		$class = Visual_Portfolio_Tiles_Parser::get_class( $tiles );

		// Printed beside every list rather than once per pattern per request.
		// Nothing here can tell a discarded render from the real one - an SEO
		// plugin running `the_content` in `wp_head` used to consume the only
		// copy, leaving the gallery carrying a class with no rules behind it.
		// Two galleries sharing a pattern repeat a few hundred bytes; the
		// alternative was a tile pattern that silently collapsed to a grid.
		return sprintf(
			'<style>%s</style>',
			// The parser writes selectors, spans and ratios out of numbers it
			// produced itself - there is no path from the notation to a `<`.
			Visual_Portfolio_Tiles_Parser::to_css( $tiles, '.' . $class )
		);
	}

	/**
	 * The effects a carousel can be drawn with.
	 *
	 * Every one of them is a pair of scroll driven animations over two boxes
	 * rendered inside the item, so an effect an install adds needs a stylesheet
	 * and this filter and nothing else.
	 *
	 * `columns` says whether the effect leaves the column count to the gallery.
	 * An effect that shows one slide at a time and spreads it over the width -
	 * a slideshow, a deck of cards - owns that width, and a count set beside it
	 * would only cut the effect into pieces.
	 *
	 * `repeat` says whether the effect can be run round in a loop. A loop is
	 * carried by moving the slides one end has run out of to the other, and an
	 * effect that pins its slides in place - a deck - has nothing to move, so
	 * the loop is left out of it.
	 *
	 * @return array effect name to its settings.
	 */
	public static function get_carousel_effects() {
		/**
		 * Filters the carousel effects a gallery offers.
		 *
		 * The key is the value of the `carouselEffect` attribute, and the class
		 * the list is given is `vp-carousel-` and that name.
		 *
		 * @param array $effects effect name to `array( 'columns' => bool, 'repeat' => bool, 'peek' => bool )`.
		 */
		$effects = apply_filters(
			'vpf_carousel_effects',
			array(
				'coverflow' => array(
					'columns' => true,
					'peek'    => false,
				),
				'slideshow' => array( 'columns' => false ),
				'fade'      => array(
					'columns' => false,
					'peek'    => false,
				),
			)
		);

		$known = array();

		foreach ( (array) $effects as $name => $settings ) {
			if ( ! is_string( $name ) || '' === $name ) {
				continue;
			}

			$known[ $name ] = array(
				'columns' => ! isset( $settings['columns'] ) || (bool) $settings['columns'],
				'repeat'  => ! isset( $settings['repeat'] ) || (bool) $settings['repeat'],
				'peek'    => ! isset( $settings['peek'] ) || (bool) $settings['peek'],
			);
		}

		return $known;
	}

	/**
	 * The effect a gallery is drawn with, once it is one this install has.
	 *
	 * @param array  $attributes - block attributes.
	 * @param string $layout_type - resolved layout.
	 *
	 * @return string effect name, or an empty string.
	 */
	private function get_carousel_effect( $attributes, $layout_type ) {
		if ( 'carousel' !== $layout_type ) {
			return '';
		}

		$effect = (string) ( $attributes['carouselEffect'] ?? 'none' );

		return isset( self::get_carousel_effects()[ $effect ] ) ? $effect : '';
	}

	/**
	 * Whether an effect leaves the column count to the gallery.
	 *
	 * @param string $effect - effect name.
	 *
	 * @return bool
	 */
	private function effect_takes_columns( $effect ) {
		$effects = self::get_carousel_effects();

		return ! isset( $effects[ $effect ] ) || $effects[ $effect ]['columns'];
	}

	/**
	 * Whether an effect can be run round in a loop.
	 *
	 * @param string $effect - effect name.
	 *
	 * @return bool
	 */
	private function effect_repeats( $effect ) {
		$effects = self::get_carousel_effects();

		return ! isset( $effects[ $effect ] ) || $effects[ $effect ]['repeat'];
	}

	/**
	 * Whether an effect leaves room for a slide of the next one at the edge.
	 *
	 * @param string $effect - effect name.
	 *
	 * @return bool
	 */
	private function effect_peeks( $effect ) {
		$effects = self::get_carousel_effects();

		return ! isset( $effects[ $effect ] ) || $effects[ $effect ]['peek'];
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
		global $post;

		$atts = Visual_Portfolio_Gutenberg::transform_context_to_attributes( $block->context );

		// Options are resolved before the query so that a gallery whose output is
		// replaced - Pro content protection - never runs one.
		$options       = empty( $atts ) ? false : Visual_Portfolio_Query::get_options( $atts );
		$query_options = $options;

		if ( $options ) {
			// Replacement callbacks may change the options that the query resolves.
			if ( has_filter( 'vpf_loop_custom_output' ) || has_filter( 'all' ) ) {
				$query_options = null;
			}

			/**
			 * Filters the entire output of the item template.
			 *
			 * Returning a string replaces the items, and it replaces them before
			 * a single one is rendered. Pro content protection relies on this.
			 *
			 * @param bool|string $output  replacement output, or false to render the items.
			 * @param array       $options portfolio options.
			 * @param WP_Block    $block   block instance.
			 */
			$custom_output = apply_filters( 'vpf_loop_custom_output', false, $options, $block );

			if ( $custom_output ) {
				return $custom_output;
			}
		}

		$result = $options ? Visual_Portfolio_Items::get_loop_items_with_options( $atts, Visual_Portfolio_Block_Loop::get_query_id( $block->context ), $query_options ) : false;

		// An empty list is still printed: it is the node the front end replaces
		// when the loop navigates. A no results block is a later phase.
		$items   = $result && ! empty( $result['items'] ) ? $result['items'] : array();
		$content = '';
		$index   = 0;

		$layout_type = $this->get_layout_type( $attributes );

		// An effect is played on two boxes inside the item rather than on the
		// item, which stays the box the browser snaps to and the module
		// measures. Nothing else in the family renders them.
		$effect = $this->get_carousel_effect( $attributes, $layout_type );

		if ( $effect ) {
			wp_enqueue_script( self::TIMELINES );
		}

		// An effect that spreads one slide over the width of the gallery owns
		// that width. Left to a count, it drew the slideshow and the decks as
		// several fractions of themselves side by side.
		if ( $effect && ! $this->effect_takes_columns( $effect ) ) {
			$attributes['layoutColumnsMode'] = 'manual';
			$attributes['layoutColumnCount'] = 1;
		}

		// An effect that pins its slides in place cannot be run round: the
		// loop moves the slides one end has run out of to the other, and a
		// pinned slide stays where it is - so the loop was drawn as an empty
		// list. The setting is kept and comes back with an effect that moves.
		// Nor can an RTL site's: the carousel library carries its loop in the
		// scroll positions of LTR only. A block made RTL on an LTR page is left
		// to the module.
		if ( ( $effect && ! $this->effect_repeats( $effect ) ) || is_rtl() ) {
			$attributes['carouselRepeat'] = false;
		}

		// An effect that lays the slides out itself - over the frame, in a
		// pile, or turned about the middle - leaves no edge for the next one
		// to show at, and the padding a peek adds only moved its slides off
		// the middle. The setting is kept for the next effect.
		if ( $effect && ! $this->effect_peeks( $effect ) ) {
			$attributes['carouselPeek'] = 0;
		}

		// The widest the layout ever gets, which is the row a desktop sees first.
		$first_row = $this->get_layout_columns( $attributes, $layout_type );

		// A loop of slides that all fit the frame has nothing to run round,
		// but whether they fit is the frame's to say. Three slides fit three
		// columns on a desktop and overflow the one column of a phone, so the
		// module counts them, and the request is printed whatever the count.
		$repeats = 'carousel' === $layout_type && ! empty( $attributes['carouselRepeat'] );
		$last    = count( $items ) - 1;
		$warm    = $repeats ? $this->get_seam_size( $attributes, $first_row, count( $items ) ) : 0;

		$with_popup = self::opens_a_popup( $block->parsed_block['innerBlocks'] ?? array() );
		$lightbox   = $block->context['vp/lightbox'] ?? array();
		$sources    = array(
			'title'       => $lightbox['titleSource'] ?? '',
			'description' => $lightbox['descriptionSource'] ?? '',
		);

		// The controls are rendered once, after the list, with the context of
		// the gallery rather than of an item.
		list( $template, $controls ) = self::split_controls( $block->parsed_block );
		$uses_post_context           = self::uses_post_context( $template['innerBlocks'] );

		$controls_content = '';

		foreach ( $controls as $control ) {
			$controls_content .= ( new WP_Block( $control, $block->context ) )->render();
		}

		foreach ( $items as $item ) {
			$popup        = $with_popup ? Visual_Portfolio_Popup::get_item_popup( $item, $result['options'], $sources, $lightbox ) : array();
			$post_context = self::get_item_post_context( $item, $result['options'] );
			$item_context = array_merge(
				self::map_item_to_context( $item, $result['options'], 'vp/', $popup ),
				$post_context,
				array( 'vp/itemImageLoading' => $this->get_image_loading_attributes( $index, $first_row, $warm && $index > $last - $warm ) )
			);

			++$index;

			$block_instance = $template;

			// A name no block is registered under, so that the per item copies of
			// the inner blocks do not render the block supports of this one.
			$block_instance['blockName'] = 'visual-portfolio/null';

			$filter_block_context = static function ( $context ) use ( $item_context ) {
				return array_merge( $context, $item_context );
			};

			// Early priority, so the other `render_block_context` callbacks see
			// the item values.
			add_filter( 'render_block_context', $filter_block_context, 1 );

			// Core's Post Title still gets its text from the global post.
			$previous_post = $post;
			if ( $uses_post_context ) {
				$post = $post_context['postId'] ? get_post( $post_context['postId'] ) : null;
			}

			try {
				// `dynamic` off renders the inner blocks only, without calling this
				// callback again and without a wrapper of their own. The loop's
				// context goes along, as it does in the editor.
				$item_content = ( new WP_Block( $block_instance, $block->context ) )->render( array( 'dynamic' => false ) );
			} finally {
				$post = $previous_post;
				remove_filter( 'render_block_context', $filter_block_context, 1 );
			}

			// A child of the item, where the lightbox looks first, and the last
			// one, so no `:first-child` rule of an item block meets it.
			$popup_markup = $popup['markup'] ?? '';

			$content .= $effect
				? sprintf(
					// The place in the pile, for the effects that deal the
					// items into one.
					'<li class="wp-block-visual-portfolio-item-template__item" style="--vp-slide-index:%1$d"><div class="wp-block-visual-portfolio-item-template__slide"><div class="wp-block-visual-portfolio-item-template__card">%2$s</div></div>%3$s</li>',
					$index - 1,
					$item_content,
					$popup_markup
				)
				: sprintf(
					'<li class="wp-block-visual-portfolio-item-template__item"%1$s>%2$s%3$s</li>',
					'justified' === $layout_type ? $this->get_item_ratio_style( $item_content ) : '',
					$item_content,
					$popup_markup
				);
		}

		list( $layout_classes, $layout_styles ) = $this->get_layout_props( $attributes, $layout_type );

		$classes = array_merge( array( 'vp-layout-' . $layout_type ), $layout_classes );

		// The classes the layout library styles. Printed rather than added by
		// its script, so the rows and lanes hold before the script runs.
		if ( 'justified' === $layout_type ) {
			$classes[] = 're-justified';
		} elseif ( 'masonry' === $layout_type ) {
			$classes[] = 're-masonry';
		}
		$extra  = array();
		$before = '';

		// A grid row is as tall as its tallest item. Left unset, the others
		// stretch to fill it; aligned, they keep their height and sit where asked.
		if ( 'grid' === $layout_type && in_array( $attributes['verticalAlignment'] ?? '', array( 'top', 'center', 'bottom' ), true ) ) {
			$classes[] = 'are-vertically-aligned-' . $attributes['verticalAlignment'];
		}

		// A control beside a list that is not a carousel is rendered switched
		// off and stays that way - see the nav block - so it is printed all
		// the same, and comes back when the layout does.
		$after = $controls_content;

		// Grid and tiles are stylesheet alone. The layouts that need a browser
		// are the module's end to end, and point the list's init directive at it.
		$init = '';

		switch ( $layout_type ) {
			case 'masonry':
				wp_enqueue_script_module( self::LAYOUTS_MODULE );
				$init = self::VIEW_MODULE_STORE . '::callbacks.initLayout';
				break;

			case 'tiles':
				$before = $this->get_tiles_style( $attributes['layoutTiles'] ?? '' );

				$classes[] = Visual_Portfolio_Tiles_Parser::get_class( $attributes['layoutTiles'] ?? '' );
				break;

			case 'justified':
				wp_enqueue_script_module( self::LAYOUTS_MODULE );
				$init = self::VIEW_MODULE_STORE . '::callbacks.initLayout';

				if ( $items && ! wp_is_serving_rest_request() && ! wp_doing_ajax() && ! is_feed() ) {
					$after = $this->get_justified_paint_script() . $after;
				}

				$last_row = isset( $attributes['justifiedLastRow'] ) ? (string) $attributes['justifiedLastRow'] : 'left';

				$extra['data-vp-justified-tolerance'] = max( 0, min( 1, (float) ( $attributes['justifiedRowHeightTolerance'] ?? 0.25 ) ) );
				$extra['data-vp-justified-max-rows']  = max( 0, (int) ( $attributes['justifiedMaxRowsCount'] ?? 0 ) );
				$extra['data-vp-justified-last-row']  = in_array( $last_row, array( 'left', 'center', 'right', 'justify', 'hide' ), true ) ? $last_row : 'left';
				break;

			case 'carousel':
				wp_enqueue_style( self::STYLE . '-carousel' );
				wp_enqueue_style( self::CAROUSEL_STYLE );
				$this->enqueue_view_module();

				if ( ! empty( $attributes['carouselAutoWidth'] ) ) {
					$classes[] = 'vp-carousel-auto-width';
				}

				if ( ! empty( $attributes['carouselFreeScroll'] ) ) {
					$classes[] = 'vp-carousel-free-scroll';
				}

				if ( ! empty( $attributes['carouselEdgeFade'] ) ) {
					$classes[] = 'vp-carousel-edge-fade';
				}

				// A centred carousel is padded so that its first and its last
				// slide can reach the middle - see the stylesheet.
				if ( 'center' === $this->get_carousel_snap_align( $attributes ) ) {
					$classes[] = 'vp-carousel-snap-center';
				}

				if ( $effect ) {
					$classes[] = 'vp-carousel-effect';
					$classes[] = 'vp-carousel-' . $effect;
				}

				$peek = max( 0, min( 200, (int) ( $attributes['carouselPeek'] ?? 0 ) ) );

				if ( $peek ) {
					// Appended rather than set through `$extra`, which is merged
					// over the wrapper attributes and would drop the layout
					// variables with it.
					$layout_styles .= sprintf( '--vp-carousel-peek:%dpx;', $peek );
				}

				// The height of the frame a slide is drawn in, which is not
				// the shape of the picture inside it - that is the image
				// block's own aspect ratio. Empty leaves the slide as tall as
				// its contents, which is what a carousel of cards wants.
				$slide_height = $this->get_css_length( $attributes['carouselSlideHeight'] ?? '', '' );

				if ( '' !== $slide_height ) {
					$layout_styles .= sprintf( '--vp-carousel-slide-height:%s;', $slide_height );
				}

				// Every slide is already as tall as the tallest - the list is a
				// flex row and stretches them. What this asks for is the blocks
				// inside a slide filling the height they were given, rather
				// than sitting at the top of it.
				if ( ! empty( $attributes['carouselStretchSlides'] ) ) {
					$classes[] = 'vp-carousel-stretch-slides';
				}

				// How many slides an arrow moves at a press. One is what a
				// carousel has always done, so it is written only when it is
				// something else - the markup of every gallery already out
				// there stays exactly as it was. Zero asks for a whole screen,
				// which the module measures.
				$group = max( 0, min( 6, (int) ( $attributes['carouselSlidesPerGroup'] ?? 1 ) ) );

				if ( 1 !== $group ) {
					$extra['data-vp-carousel-group'] = $group;
				}

				if ( ! empty( $attributes['carouselRepeat'] ) ) {
					$extra['data-vp-carousel-repeat'] = 'true';
				}

				if ( ! empty( $attributes['carouselAutoplay'] ) ) {
					$extra['data-vp-carousel-autoplay'] = max( 2, min( 60, (float) ( $attributes['carouselAutoplayDelay'] ?? 5 ) ) );
				}

				// A scroll container has to be reachable by keyboard, and a
				// name has to say what the arrow keys are about to move.
				$extra['tabindex']   = '0';
				$extra['aria-label'] = __( 'Gallery carousel', 'visual-portfolio' );

				$carousel_src = visual_portfolio()->plugin_url . 'assets/vendor/reuse-carousel/carousel.js?ver=' . self::CAROUSEL_VERSION;

				// The module loads the address in its config. The attribute marks a carousel.
				wp_interactivity_config( self::VIEW_MODULE_STORE, array( 'carouselSrc' => $carousel_src ) );
				$extra['data-vp-carousel-src'] = $carousel_src;

				$init = self::VIEW_MODULE_STORE . '::callbacks.initLayout';

				$extra['data-wp-class--vp-has-script'] = self::VIEW_MODULE_STORE . '::state.hasScript';

				// The frame the list scrolls inside. It clips: dragging past the
				// last slide pulls the whole scroll container along as a rubber
				// band, and a scroll container carries its own clipping with it -
				// so without a box that stays put, the slides walked out of the
				// gallery instead of stretching inside it. It is also the width a
				// slide is measured against.
				//
				// The controls go inside it, after the list: over the slides,
				// pinned to the box that stays put.
				//
				// The room a container keeps is carried here rather than on the
				// list: the list inherits it, and so do the controls pinned to
				// the frame, which line up with the slides instead of with the
				// edge of the page.
				$inset = $this->get_carousel_inset( $attributes );

				$before = sprintf(
					'<div class="wp-block-visual-portfolio-item-template__carousel-frame"%s>',
					'' === $inset ? '' : sprintf( ' style="%s"', esc_attr( '--vp-carousel-inset:' . $inset . ';' ) )
				);
				$after  = $controls_content . '</div>';
				break;
		}

		$wrapper_attributes = get_block_wrapper_attributes(
			array_merge(
				array(
					// `get_block_wrapper_attributes()` escapes the values itself.
					'class'          => implode( ' ', $classes ),
					'style'          => $layout_styles,
					'data-vp-layout' => $layout_type,
				),
				// Before the init directive on purpose: both are applied by an
				// effect, and the effects run in the order the attributes are read.
				$extra,
				array_filter(
					array(
						'data-wp-interactive'     => Visual_Portfolio_Block_Loop::STORE,
						'data-wp-init'            => $init,
						'data-wp-init---images'   => 'callbacks.watchImages',
						'data-wp-bind--aria-busy' => 'state.isLoading',
					)
				)
			)
		);

		// One live region per loop, next to the list rather than inside it: the
		// items are appended into the list, and a region that moves with them
		// announces nothing. Sitting outside the list also puts it outside the
		// list's interactivity namespace, so it names the store itself.
		return sprintf(
			'%1$s<ul %2$s>%3$s</ul>%4$s<div class="wp-block-visual-portfolio-item-template__live-region" aria-live="polite" data-wp-interactive="%5$s" data-wp-text="state.ariaLiveMessage"></div>',
			$before,
			$wrapper_attributes,
			$content,
			$after,
			esc_attr( Visual_Portfolio_Block_Loop::STORE )
		);
	}
}
new Visual_Portfolio_Block_Item_Template();
