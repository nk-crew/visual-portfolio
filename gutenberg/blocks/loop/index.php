<?php
/**
 * Block Loop.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Visual Portfolio Loop block.
 */
class Visual_Portfolio_Block_Loop {
	/**
	 * Interactivity API store of the whole loop family.
	 */
	const STORE = 'visual-portfolio/loop';

	/**
	 * Whether a loop orders randomly, keyed by its query context.
	 *
	 * Every control of a loop asks the same question, and answering it means
	 * converting the whole loop context to options.
	 *
	 * @var array
	 */
	private static $random_order_cache = array();

	/**
	 * Legacy options of a loop, keyed by its query context.
	 *
	 * The controls ask about their loop once per link.
	 *
	 * @var array
	 */
	private static $options_cache = array();

	/**
	 * How many ids a loop takes, whatever it holds.
	 */
	const ID_ROOM = 1000;

	/**
	 * Number the blocks after the loop being rendered start from, 0 outside of one.
	 *
	 * @var int
	 */
	private $next_id = 0;

	/**
	 * Constructor.
	 */
	public function __construct() {
		add_action( 'init', array( $this, 'register_block' ), 11 );

		add_filter( 'template_include', array( $this, 'prepare_canvas_imports' ), PHP_INT_MAX );
		add_action( 'vpf_preview_template', array( $this, 'prepare_canvas_imports' ) );

		add_filter( 'render_block_visual-portfolio/loop', array( $this, 'hide_unrelated' ), 9, 2 );

		// Last, since another filter can replace the block.
		add_filter( 'render_block_data', array( $this, 'reserve_ids' ), PHP_INT_MAX );
		add_filter( 'render_block_visual-portfolio/loop', array( $this, 'take_reserved_ids' ), PHP_INT_MAX, 2 );

		// front-end behaviour, see `gutenberg/blocks/loop/view.js`.
		add_filter( 'render_block_visual-portfolio/loop', array( $this, 'add_directives' ), 10, 2 );
	}

	/**
	 * Register Block.
	 */
	public function register_block() {
		$view_module = 'build/gutenberg/blocks/loop/view';
		$asset       = Visual_Portfolio_Assets::get_asset_file( $view_module, 'script' );

		// One module for the family: it serves the directives of the loop, of
		// every control block and of the item template.
		wp_register_script_module(
			'visual-portfolio-block-loop-view',
			visual_portfolio()->plugin_url . $view_module . '.js',
			$asset['dependencies'],
			$asset['version']
		);

		// The look the fields of the control blocks share, Pro's included.
		Visual_Portfolio_Assets::register_style( 'visual-portfolio-loop-field', 'build/assets/css/loop-field' );
		wp_style_add_data( 'visual-portfolio-loop-field', 'rtl', 'replace' );

		Visual_Portfolio_Assets::register_style( 'visual-portfolio-block-loop', 'build/gutenberg/blocks/loop/style' );
		wp_style_add_data( 'visual-portfolio-block-loop', 'rtl', 'replace' );

		register_block_type_from_metadata(
			visual_portfolio()->plugin_path . 'gutenberg/blocks/loop'
		);
	}

	/**
	 * Include the gallery modules in the import map when a PHP canvas renders blocks after wp_head().
	 *
	 * @param string $template Selected template path, empty for the plugin preview.
	 * @return string
	 */
	public function prepare_canvas_imports( $template = '' ) {
		if ( wp_is_block_theme() && ABSPATH . WPINC . '/template-canvas.php' !== $template ) {
			// A source-less handle declares imports without loading a gallery on pages that have none.
			wp_register_script(
				'visual-portfolio-loop-imports',
				false,
				array(),
				null,
				array(
					'in_footer'           => true,
					'module_dependencies' => array(
						'visual-portfolio-block-loop-view',
						Visual_Portfolio_Block_Item_Template::VIEW_MODULE,
						Visual_Portfolio_Block_Item_Template::LAYOUTS_MODULE,
						Visual_Portfolio_Block_Item_Cover::VIEW_MODULE,
					),
				)
			);
			wp_enqueue_script( 'visual-portfolio-loop-imports' );
		}

		return $template;
	}

	/**
	 * Note where the ids of a loop end.
	 *
	 * WordPress numbers section styles, such as `is-style-dark--4`, with
	 * `wp_unique_id()`. A filter or a page changes how many ids a loop takes, and
	 * with them the numbers of every block after it. The router then applies the
	 * styles of the new page, while those blocks keep the classes of the old one
	 * and lose their look. A loop that always takes the same room keeps them.
	 *
	 * Only a loop with an id is a region of the router. One inside another counts
	 * toward the outer one.
	 *
	 * @param array $block - parsed block.
	 *
	 * @return array
	 */
	public function reserve_ids( $block ) {
		if ( ! $this->next_id && 'visual-portfolio/loop' === ( $block['blockName'] ?? '' ) && ! empty( $block['attrs']['block_id'] ) ) {
			$this->next_id      = (int) wp_unique_id() + self::ID_ROOM;
			$block['vpfNextId'] = $this->next_id;
		}

		return $block;
	}

	/**
	 * Use up the ids a loop left, see `reserve_ids()`.
	 *
	 * @param string $block_content - rendered block.
	 * @param array  $block - parsed block.
	 *
	 * @return string
	 */
	public function take_reserved_ids( $block_content, $block ) {
		if ( isset( $block['vpfNextId'] ) ) {
			while ( (int) wp_unique_id() < $block['vpfNextId'] ) {
				continue;
			}

			$this->next_id = 0;
		}

		return $block_content;
	}

	/**
	 * Leave out a gallery of related posts that has none, its heading included.
	 *
	 * It stays when it has a No Results block to show, when its items were
	 * replaced, as Pro does with a password form, or when the visitor's own page,
	 * filter or search emptied it.
	 *
	 * @param string $block_content - rendered block.
	 * @param array  $block - parsed block.
	 *
	 * @return string
	 */
	public function hide_unrelated( $block_content, $block ) {
		if (
			empty( $block['attrs']['postsQuery']['relatedToCurrent'] ) ||
			in_array( $block['attrs']['postsQuery']['source'] ?? '', array( 'ids', 'custom_query', 'current_query' ), true ) ||
			'posts' !== ( $block['attrs']['queryType'] ?? 'posts' )
		) {
			return $block_content;
		}

		foreach ( array( 'page', 'filter', 'search' ) as $name ) {
            // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			if ( isset( $_GET[ Visual_Portfolio_Request::get_query_var_name( $name, $block['attrs']['queryId'] ?? null ) ] ) ) {
				return $block_content;
			}
		}

		$has_class = static function ( $class_name ) use ( $block_content ) {
			return ( new WP_HTML_Tag_Processor( $block_content ) )->next_tag( array( 'class_name' => $class_name ) );
		};

		$is_empty = $has_class( 'wp-block-visual-portfolio-item-template' ) &&
			! $has_class( 'wp-block-visual-portfolio-item-template__item' ) &&
			! $has_class( 'wp-block-visual-portfolio-loop-no-results' );

		return $is_empty ? '' : $block_content;
	}

	/**
	 * Attach the store to the loop wrapper.
	 *
	 * The saved markup is not touched - it is a static block, and changing what
	 * `save.js` produces would invalidate every loop already in a post.
	 *
	 * @param string $block_content - rendered block.
	 * @param array  $block - parsed block.
	 *
	 * @return string
	 */
	public function add_directives( $block_content, $block ) {
		$block_id = $block['attrs']['block_id'] ?? '';

		// The region id has to survive a page load for the router to find the
		// loop again. Without an id there is nothing stable to name it by, and
		// the controls stay plain links.
		if ( ! $block_content || ! $block_id ) {
			return $block_content;
		}

		$processor = new WP_HTML_Tag_Processor( $block_content );

		if ( ! $processor->next_tag() ) {
			return $block_content;
		}

		$processor->set_attribute( 'data-wp-interactive', self::STORE );
		$processor->set_attribute( 'data-wp-router-region', 'vp-loop-' . $block_id );
		// The keys the store writes while it loads, declared here so a write from
		// a control with a context of its own lands on the loop.
		$processor->set_attribute(
			'data-wp-context',
			wp_json_encode(
				array(
					'loopId'          => $block_id,
					'isLoading'       => false,
					'ariaLiveMessage' => '',
				)
			)
		);
		$processor->set_attribute( 'data-wp-class--vp-is-loading', 'state.isLoading' );

		return $processor->get_updated_html();
	}

	/**
	 * Query id of the loop a block belongs to.
	 *
	 * Every control resolves its state through this: with an id the loop reads
	 * and writes `vp-{id}-page|filter|sort`, so paging one gallery leaves the
	 * other galleries on the page where they are. A loop saved before the
	 * attribute existed has none, and keeps the legacy global parameters.
	 *
	 * @param array $context - block context of the control.
	 *
	 * @return int|null
	 */
	public static function get_query_id( $context ) {
		if ( empty( $context ) || ! is_array( $context ) ) {
			return null;
		}

		return Visual_Portfolio_Request::sanitize_query_id( $context['vp/queryId'] ?? null );
	}

	/**
	 * Add the random seed to a control link.
	 *
	 * A randomly ordered loop reshuffles on every request, so without the seed
	 * in the link the second page would be drawn from a different order. The
	 * seed travels in the URL, which keeps the order stable with JavaScript off
	 * as well.
	 *
	 * @param string $url - control link, unescaped.
	 * @param array  $context - block context of the control.
	 *
	 * @return string
	 */
	public static function add_random_seed( $url, $context ) {
		$seed = self::get_control_random_seed( $context );

		if ( ! $url || '#' === $url || ! $seed ) {
			return $url;
		}

		return add_query_arg( 'vpf_random_seed', $seed, $url );
	}

	/**
	 * URL of one page of a loop.
	 *
	 * The controls that link to a single page ask for it here rather than
	 * through `get_pagination_links()`: that one runs `paginate_links()` and
	 * reads its markup back with a regular expression to hand out the whole set
	 * of anchors, and a block that wants one address would build and parse the
	 * lot to throw all but one of them away.
	 *
	 * @param int   $page    - page number.
	 * @param array $context - block context of the control.
	 *
	 * @return string URL, already escaped, or `#` when there is none.
	 */
	public static function get_page_url( $page, $context ) {
		$page = (int) $page;

		if ( $page < 1 ) {
			return '#';
		}

		$url = self::get_link( array( 'vp_page' => $page ), $context );

		return $url ? esc_url( $url ) : '#';
	}

	/**
	 * Link to a state of a loop, with the random seed.
	 *
	 * @param array $query_arg - what the link sets, under the legacy names `vp_filter`, `vp_page` and `vp_sort`, values encoded.
	 * @param array $context   - block context of the control.
	 *
	 * @return string Unescaped URL.
	 */
	public static function get_link( $query_arg, $context ) {
		return self::add_random_seed( self::get_state_url( $query_arg, $context ), $context );
	}

	/**
	 * URL of a state of a loop, without the random seed.
	 *
	 * @param array $query_arg - what the link sets, under the legacy names `vp_filter`, `vp_page` and `vp_sort`, values encoded.
	 * @param array $context   - block context of the control.
	 *
	 * @return string Unescaped URL.
	 */
	public static function get_state_url( $query_arg, $context ) {
		$query_id = self::get_query_id( $context );

		// The portfolio archive gives its states addresses of their own.
		return Visual_Portfolio_Archive_Mapping::is_archive_loop( self::get_options( $context ) )
			? Visual_Portfolio_Archive_Mapping::get_loop_link( $query_arg, $query_id )
			: Visual_Portfolio_Request::get_pagenum_link( $query_arg, $query_id );
	}

	/**
	 * The page a loop shows.
	 *
	 * @param array $context - block context of a control.
	 *
	 * @return int
	 */
	public static function get_current_page( $context ) {
		// The portfolio archive keeps its page in the address, and its items
		// show that page. WordPress reads /portfolio/page/2/ into `paged`, the
		// archive's own rules into `vp_page_query`.
		$archive_page = Visual_Portfolio_Archive_Mapping::is_archive_loop( self::get_options( $context ) ) ? (int) ( get_query_var( 'vp_page_query' ) ? get_query_var( 'vp_page_query' ) : get_query_var( 'paged' ) ) : 0;

		return $archive_page > 0 ? $archive_page : Visual_Portfolio_Request::get_current_page_number( self::get_query_id( $context ) );
	}

	/**
	 * The filter a loop is narrowed by.
	 *
	 * A gallery of the current query also reads it from the main query, the way
	 * its items do. The portfolio archive puts the category of its address
	 * there.
	 *
	 * @param array $context - block context of a control.
	 *
	 * @return string|false Filter value, or false for none.
	 */
	public static function get_active_filter( $context ) {
		global $wp_query;

		$query_opts = 'current_query' === ( self::get_options( $context )['posts_source'] ?? '' ) && $wp_query instanceof WP_Query ? $wp_query->query_vars : array();

		return Visual_Portfolio_Request::get_filter_active_item( $query_opts, self::get_query_id( $context ) );
	}

	/**
	 * Legacy options of the loop a control belongs to.
	 *
	 * @param array $context - block context of the control.
	 *
	 * @return array
	 */
	private static function get_options( $context ) {
		$identity = wp_json_encode( $context );

		if ( false === $identity ) {
			return Visual_Portfolio_Gutenberg::transform_context_to_attributes( $context );
		}

		$cache_key = md5( $identity );

		if ( ! isset( self::$options_cache[ $cache_key ] ) ) {
			self::$options_cache[ $cache_key ] = Visual_Portfolio_Gutenberg::transform_context_to_attributes( $context );
		}

		return self::$options_cache[ $cache_key ];
	}

	/**
	 * Rebuild the context a loop provides, out of its saved attributes.
	 *
	 * Classic themes call `wp_head` before rendering the content. Use the
	 * registered block type's mappings and defaults to resolve the same
	 * query attributes when generating head links.
	 *
	 * @param array $attributes - saved attributes of a loop block.
	 *
	 * @return array Block context, keyed the way `providesContext` names it.
	 */
	public static function get_context_from_attributes( $attributes ) {
		$block_type = WP_Block_Type_Registry::get_instance()->get_registered( 'visual-portfolio/loop' );

		if ( ! $block_type || empty( $block_type->provides_context ) ) {
			return array();
		}

		$context = array();

		foreach ( $block_type->provides_context as $key => $attribute ) {
			if ( isset( $attributes[ $attribute ] ) ) {
				$context[ $key ] = $attributes[ $attribute ];
			} elseif ( isset( $block_type->attributes[ $attribute ]['default'] ) ) {
				$context[ $key ] = $block_type->attributes[ $attribute ]['default'];
			}
		}

		return $context;
	}

	/**
	 * The random seed a control of this loop has to carry, if any.
	 *
	 * Links get it through `add_random_seed()`; a control that submits a form
	 * carries it as a hidden input instead.
	 *
	 * @param array $context - block context of the control.
	 *
	 * @return string Seed, or an empty string when the loop is not random.
	 */
	public static function get_control_random_seed( $context ) {
		return self::is_random_order( $context ) ? (string) Visual_Portfolio_Request::get_random_seed() : '';
	}

	/**
	 * Hidden inputs that carry the rest of the URL through a form submit.
	 *
	 * A GET form sends its own fields and nothing else. Without these, sorting
	 * one gallery would send every other gallery on the page back to page one -
	 * and on a site with plain permalinks it would lose the query string the
	 * page itself is addressed by.
	 *
	 * @param array $exclude - parameter names the form writes itself.
	 * @param array $extra   - parameters to add or override, name => value.
	 *
	 * @return string
	 */
	public static function get_preserved_inputs( $exclude = array(), $extra = array() ) {
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$params = isset( $_GET ) && is_array( $_GET ) ? wp_unslash( $_GET ) : array();

		foreach ( $exclude as $name ) {
			unset( $params[ $name ] );
		}

		// Assigned one by one rather than merged: a query string may name a
		// parameter `0`, and merging would renumber it into something else.
		foreach ( $extra as $name => $value ) {
			$params[ $name ] = $value;
		}

		return self::render_hidden_inputs( $params );
	}

	/**
	 * A control that sets one parameter of the loop from a select.
	 *
	 * A form is what makes a select work without JavaScript. Submitting it lands
	 * on the very URL the selected option carries. The parameter the select
	 * writes and the page are left out of the carried query string - a new
	 * filter or order starts at page one - and everything else is carried along,
	 * including the state of the other loops on the page.
	 *
	 * A GET form throws away the query string of its action and replaces it
	 * with its own fields, so the action is an address alone and everything the
	 * form has to keep travels as a hidden input. The address is the one the
	 * loop starts over from, which on the portfolio archive leaves the category
	 * out for a filter.
	 *
	 * With the store running, changing the select swaps the loop and the button
	 * has nothing left to do. It is rendered shown and hidden from there rather
	 * than the other way round, since a module that never arrives has to leave
	 * a working form behind, not a dead one.
	 *
	 * @param string $role    - `filter` or `sort`, what the select sets.
	 * @param string $options - option tags, escaped.
	 * @param array  $texts   - `label`, the accessible name of the select;
	 *                          `prompt`, the option shown while none is selected;
	 *                          `submit`, the text of the button.
	 * @param string $block   - class name of the block, the button's is built on it.
	 * @param array  $context - block context of the control.
	 *
	 * @return string
	 */
	public static function get_select_form( $role, $options, $texts, $block, $context ) {
		$name   = Visual_Portfolio_Request::get_query_var_name( $role, self::get_query_id( $context ) );
		$action = explode(
			'?',
			self::get_link(
				array(
					'vp_' . $role => '',
					'vp_page'     => 1,
				),
				$context
			),
			2
		);
		$seed   = self::get_control_random_seed( $context );
		$hidden = self::get_preserved_inputs(
			array( $name, Visual_Portfolio_Request::get_query_var_name( 'page', self::get_query_id( $context ) ) ),
			$seed ? array( 'vpf_random_seed' => $seed ) : array()
		);

		// Without an option for the current state a select shows its first
		// option as chosen, and that option could not be chosen then, since
		// picking the one already shown changes nothing.
		if ( ! self::has_selected_option( $options ) ) {
			$options = '<option value="" disabled selected>' . esc_html( $texts['prompt'] ) . '</option>' . $options;
		}

		return sprintf(
			'<form method="get" action="%1$s" data-wp-interactive="%2$s">%3$s<select class="vp-loop-field" name="%4$s" aria-label="%5$s" data-wp-on--change="actions.navigate">%6$s</select><button type="submit" class="%7$s__submit" data-wp-bind--hidden="state.isEnhanced">%8$s</button></form>',
			esc_url( $action[0] ),
			esc_attr( self::STORE ),
			$hidden,
			esc_attr( $name ),
			esc_attr( $texts['label'] ),
			$options,
			esc_attr( $block ),
			esc_html( $texts['submit'] )
		);
	}

	/**
	 * Whether one of the given options is selected.
	 *
	 * @param string $options - option tags.
	 *
	 * @return bool
	 */
	private static function has_selected_option( $options ) {
		$processor = new WP_HTML_Tag_Processor( $options );

		while ( $processor->next_tag( 'option' ) ) {
			if ( null !== $processor->get_attribute( 'selected' ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Flatten parameters into hidden inputs, arrays included.
	 *
	 * @param array  $params - parameters.
	 * @param string $prefix - name of the array these parameters came out of.
	 *
	 * @return string
	 */
	private static function render_hidden_inputs( $params, $prefix = '' ) {
		$html = '';

		foreach ( $params as $name => $value ) {
			$field = '' === $prefix ? (string) $name : $prefix . '[' . $name . ']';

			if ( is_array( $value ) ) {
				$html .= self::render_hidden_inputs( $value, $field );
				continue;
			}

			$html .= Visual_Portfolio_Security::encode_brackets(
				sprintf(
					'<input type="hidden" name="%1$s" value="%2$s" />',
					esc_attr( $field ),
					esc_attr( sanitize_text_field( (string) $value ) )
				)
			);
		}

		return $html;
	}

	/**
	 * Whether the loop of a control orders its items randomly.
	 *
	 * @param array $context - block context of the control.
	 *
	 * @return bool
	 */
	private static function is_random_order( $context ) {
		if ( empty( $context ) || ! is_array( $context ) ) {
			return false;
		}

		$identity  = wp_json_encode( $context );
		$cache_key = false === $identity ? '' : md5( $identity );

		if ( $cache_key && isset( self::$random_order_cache[ $cache_key ] ) ) {
			return self::$random_order_cache[ $cache_key ];
		}

		$options = Visual_Portfolio_Gutenberg::transform_context_to_attributes( $context );

		// The same pair of options `Visual_Portfolio_Query::get_query_params()`
		// checks before it seeds the order of posts and of images.
		$is_random = (
			(
				'post-based' === ( $options['content_source'] ?? '' ) &&
				'rand' === ( $options['posts_order_by'] ?? '' )
			) ||
			(
				! empty( $options['images'] ) &&
				is_array( $options['images'] ) &&
				'rand' === ( $options['images_order_by'] ?? '' )
			)
		);

		if ( $cache_key ) {
			self::$random_order_cache[ $cache_key ] = $is_random;
		}

		return $is_random;
	}
}
new Visual_Portfolio_Block_Loop();
