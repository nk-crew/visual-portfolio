<?php
/**
 * Gutenberg utilities and enqueue block assets.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_Gutenberg
 */
class Visual_Portfolio_Gutenberg {
	/**
	 * Cached block attributes, we will use it when register block in PHP and in JS.
	 *
	 * @var array
	 */
	private static $cached_attributes = array();

	/**
	 * Constructor.
	 */
	public function __construct() {
		add_action( 'enqueue_block_assets', array( $this, 'enqueue_block_editor_assets' ) );
		add_action( 'init', array( $this, 'register_block_patterns' ) );
		add_filter( 'wp_theme_json_data_default', array( $this, 'add_default_block_gap' ) );
		add_filter( 'register_block_type_args', array( $this, 'set_legacy_block_labels' ), 10, 2 );
	}

	/**
	 * Use the current plugin name in the legacy block labels sent to the editor.
	 *
	 * @param array  $args Block registration arguments.
	 * @param string $name Block name.
	 * @return array
	 */
	public function set_legacy_block_labels( $args, $name ) {
		if ( ! str_starts_with( $name, 'visual-portfolio/' ) && 'nk/visual-portfolio' !== $name ) {
			return $args;
		}

		$plugin_name = wp_specialchars_decode( visual_portfolio()->plugin_name, ENT_QUOTES );

		switch ( $name ) {
			case 'visual-portfolio/block':
				/* translators: %s: Plugin name. */
				$args['title'] = sprintf( __( '%s (Legacy)', 'visual-portfolio' ), $plugin_name );
				break;
			case 'visual-portfolio/saved':
			case 'nk/visual-portfolio':
				/* translators: %s: Plugin name. */
				$args['title'] = sprintf( __( '%s Saved Layout (Legacy)', 'visual-portfolio' ), $plugin_name );
				/* translators: %s: Plugin name. */
				$args['description'] = sprintf( __( 'Display saved %s layouts.', 'visual-portfolio' ), $plugin_name );
				break;
			case 'visual-portfolio/saved-editor':
				/* translators: %s: Plugin name. */
				$args['title'] = sprintf( __( '%s Editor', 'visual-portfolio' ), $plugin_name );
				/* translators: %s: Plugin name. */
				$args['description'] = sprintf( __( 'Edit saved %s layouts.', 'visual-portfolio' ), $plugin_name );
				break;
		}

		return $args;
	}

	/**
	 * Tell the editor the gap a gallery has before one is set.
	 *
	 * The layouts fall back to 1.5rem in their stylesheet, which the editor
	 * cannot read: its Block spacing control stood at zero, and the first step
	 * up made the gap smaller. Core prints no CSS for the gap of a block
	 * without layout support, so this changes only what the control shows.
	 *
	 * @param WP_Theme_JSON_Data $theme_json - core's default theme.json data.
	 *
	 * @return WP_Theme_JSON_Data
	 */
	public function add_default_block_gap( $theme_json ) {
		return $theme_json->update_with(
			array(
				'version' => WP_Theme_JSON::LATEST_SCHEMA,
				'styles'  => array(
					'blocks' => array(
						'visual-portfolio/item-template' => array(
							'spacing' => array( 'blockGap' => '1.5rem' ),
						),
					),
				),
			)
		);
	}

	/**
	 * Register the Gallery Loop block patterns.
	 *
	 * Patterns are plain PHP files in `gutenberg/patterns/`, described by file
	 * headers the same way theme patterns are. The layouts of a gallery carry
	 * `Block Types: visual-portfolio/loop`, which is what puts them in the
	 * loop's own inserter; the `project-` ones make a project page, see
	 * `Visual_Portfolio_Project_Pages`.
	 */
	public function register_block_patterns() {
		// Every pattern is built out of loop blocks, so they follow the family gate.
		if ( ! visual_portfolio()->supports_loop_blocks() ) {
			return;
		}

		register_block_pattern_category(
			'visual-portfolio',
			array(
				// Read on `init`, after Pro's white label renamed the plugin.
				// The name is escaped for HTML, the label is printed as text.
				'label' => wp_specialchars_decode( visual_portfolio()->plugin_name, ENT_QUOTES ),
			)
		);

		$pattern_files = glob( visual_portfolio()->plugin_path . 'gutenberg/patterns/*.php' );

		if ( empty( $pattern_files ) ) {
			return;
		}

		foreach ( $pattern_files as $pattern_file ) {
			$pattern_data = get_file_data(
				$pattern_file,
				array(
					'title'         => 'Title',
					'slug'          => 'Slug',
					'description'   => 'Description',
					'categories'    => 'Categories',
					'blockTypes'    => 'Block Types',
					'postTypes'     => 'Post Types',
					'templateTypes' => 'Template Types',
					'inserter'      => 'Inserter',
					'viewportWidth' => 'Viewport Width',
				)
			);

			if ( empty( $pattern_data['title'] ) || empty( $pattern_data['slug'] ) ) {
				continue;
			}

			$categories = array( 'visual-portfolio' );

			if ( ! empty( $pattern_data['categories'] ) ) {
				$categories = array_merge( $categories, array_map( 'trim', explode( ',', $pattern_data['categories'] ) ) );
			}

			$block_types = empty( $pattern_data['blockTypes'] )
				? array()
				: array_map( 'trim', explode( ',', $pattern_data['blockTypes'] ) );

			$pattern = array(
				// Untranslated on purpose: `make-pot` only collects pattern
				// headers from a `patterns/` directory at the plugin root, so
				// wrapping these would produce strings no catalogue can carry.
				'title'       => $pattern_data['title'],
				'description' => $pattern_data['description'],

				// The path rather than the markup: core reads the file the first
				// time a pattern's content is actually asked for, which on a
				// front-end request is never. Including all thirteen here cost
				// every page of the site thirteen includes and thirteen output
				// buffers to build something nobody looked at.
				'filePath'    => $pattern_file,
				'categories'  => $categories,
				'blockTypes'  => $block_types,
			);

			foreach ( array( 'postTypes', 'templateTypes' ) as $types ) {
				if ( ! empty( $pattern_data[ $types ] ) ) {
					$pattern[ $types ] = array_map( 'trim', explode( ',', $pattern_data[ $types ] ) );
				}
			}

			if ( 'no' === $pattern_data['inserter'] ) {
				$pattern['inserter'] = false;
			}

			// The width a preview of the pattern is drawn at. Left out, the
			// editor assumes 1200px, and a gallery meant for a column of a page
			// is then previewed as a wall.
			if ( ! empty( $pattern_data['viewportWidth'] ) ) {
				$pattern['viewportWidth'] = (int) $pattern_data['viewportWidth'];
			}

			register_block_pattern( $pattern_data['slug'], $pattern );
		}
	}

	/**
	 * Get block attributes.
	 *
	 * @return array
	 */
	public static function get_block_attributes() {
		if ( ! empty( self::$cached_attributes ) ) {
			return self::$cached_attributes;
		}

		// Default attributes.
		$attributes = array(
			'block_id' => array(
				'type' => 'string',
			),
			'align' => array(
				'type' => 'string',
			),
			'className' => array(
				'type' => 'string',
			),
			'anchor' => array(
				'type' => 'string',
			),
		);

		// Add dynamic attributes from registered controls.
		$controls = Visual_Portfolio_Controls::get_registered_array();

		foreach ( $controls as $control ) {
			if ( isset( $attributes[ $control['name'] ] ) ) {
				continue;
			}

			if (
				'html' === $control['type'] ||
				'notice' === $control['type'] ||
				'pro_note' === $control['type'] ||
				'category_tabs' === $control['type'] ||
				'category_toggle_group' === $control['type'] ||
				'category_collapse' === $control['type'] ||
				'category_navigator' === $control['type']
			) {
				continue;
			}

			$attribute_data = apply_filters(
				'vpf_register_block_attribute_data',
				array(
					'type' => 'string',
				),
				$control
			);

			if ( ! $attribute_data ) {
				continue;
			}

			$attributes[ $control['name'] ] = $attribute_data;

			switch ( $control['type'] ) {
				case 'checkbox':
				case 'toggle':
					$attributes[ $control['name'] ]['type'] = 'boolean';
					break;
				case 'number':
				case 'range':
					$attributes[ $control['name'] ]['type'] = 'number';
					break;
				case 'select':
				case 'select2':
					if ( $control['multiple'] ) {
						$attributes[ $control['name'] ]['type']  = 'array';
						$attributes[ $control['name'] ]['items'] = array(
							'type' => 'string',
						);
					}
					break;
				case 'sortable':
					$attributes[ $control['name'] ]['type']  = 'array';
					$attributes[ $control['name'] ]['items'] = array(
						'type' => 'string',
					);
					break;
				case 'gallery':
					$attributes[ $control['name'] ]['type']  = 'array';
					$attributes[ $control['name'] ]['items'] = array(
						'type' => 'object',
					);
					break;
				case 'elements_selector':
					$attributes[ $control['name'] ]['type']  = 'object';
					$attributes[ $control['name'] ]['items'] = array(
						'type' => 'object',
					);
					break;
			}

			if ( isset( $control['default'] ) ) {
				$attributes[ $control['name'] ]['default'] = $control['default'];
			}
		}

		$attributes = apply_filters(
			'vpf_register_block_attributes',
			$attributes,
			$controls
		);

		self::$cached_attributes = $attributes;

		return self::$cached_attributes;
	}

	/**
	 * Transform block context to attributes array.
	 *
	 * @param array  $context Block context.
	 * @param string $context_namespace Context namespace.
	 * @return array
	 */
	public static function transform_context_to_attributes( $context, $context_namespace = 'vp' ) {
		if ( empty( $context ) || ! is_array( $context ) ) {
			return array();
		}

		$transformed_attributes = array();
		$namespace_prefix       = $context_namespace . '/';

		foreach ( $context as $key => $value ) {
			// Check if the context key belongs to our namespace.
			if ( strpos( $key, $namespace_prefix ) === 0 ) {
				// Remove namespace from key.
				$attribute_key = str_replace( $namespace_prefix, '', $key );

				// Add to transformed attributes.
				$transformed_attributes[ $attribute_key ] = $value;
			}
		}

		// Only convert to legacy format with defaults if we found namespace attributes.
		// This check prevents attributes from being filled with default values.
		// When there is no valid context matching the namespace.
		if ( ! empty( $transformed_attributes ) ) {
			$transformed_attributes = Visual_Portfolio_Convert_Attributes::modern_to_legacy( $transformed_attributes, true );
		}

		return $transformed_attributes;
	}

	/**
	 * Whether the site's language reads right to left.
	 *
	 * The front end speaks the site's language and the editor the user's, and
	 * `is_rtl()` answers for whichever is loaded: an Arabic profile on an
	 * English site read as RTL. The editor asks about the page it previews.
	 *
	 * @return bool
	 */
	public static function is_site_rtl() {
		$switched = switch_to_locale( get_locale() );
		$rtl      = is_rtl();

		if ( $switched ) {
			restore_previous_locale();
		}

		return $rtl;
	}

	/**
	 * Sort options the Gallery Sort block offers in the editor.
	 *
	 * An ordered list rather than a slug-keyed map: the default sorting has an
	 * empty slug, which is an awkward object key, and the order the options are
	 * registered in is the order the block renders them in.
	 *
	 * The editor asks without a loop, so a `vpf_loop_sort_options` callback that
	 * answers differently per loop offers everything it has here.
	 *
	 * @return array
	 */
	private static function get_loop_sort_options() {
		$result = array();

		foreach ( Visual_Portfolio_Get::get_loop_sort_options() as $value => $label ) {
			$result[] = array(
				'value' => (string) $value,
				'label' => $label,
			);
		}

		return $result;
	}

	/**
	 * Enqueue script for Gutenberg editor
	 */
	public function enqueue_block_editor_assets() {
		if ( ! is_admin() ) {
			return;
		}

		// Styles are enqueued on both passes of this hook. WordPress runs it a
		// second time to collect what the editor canvas iframe needs, and the
		// block's editor styles have to be in there - the canvas is a document
		// of its own, and as of 7.1 the post editor always has one.
		Visual_Portfolio_Assets::enqueue_style(
			'visual-portfolio-gutenberg',
			'build/gutenberg/index'
		);
		wp_style_add_data( 'visual-portfolio-gutenberg', 'rtl', 'replace' );
		wp_style_add_data( 'visual-portfolio-gutenberg', 'suffix', '.min' );

		Visual_Portfolio_Assets::enqueue_style(
			'visual-portfolio-gutenberg-custom-post-meta',
			'build/gutenberg/custom-post-meta'
		);
		wp_style_add_data( 'visual-portfolio-gutenberg-custom-post-meta', 'rtl', 'replace' );
		wp_style_add_data( 'visual-portfolio-gutenberg-custom-post-meta', 'suffix', '.min' );

		// The editor bundle belongs to the editor around the canvas, not inside
		// it. Core marks the collecting pass by turning this flag off, so a
		// script left past here would be downloaded and run a second time in
		// the iframe, registering every block again in a registry nothing reads.
		if ( ! wp_should_load_block_editor_scripts_and_styles() ) {
			return;
		}

		$attributes = self::get_block_attributes();

		// Block. The code editor control loads Ace as a webpack chunk of its own
		// when it first renders, so no vendor script is enqueued here.
		Visual_Portfolio_Assets::enqueue_script(
			'visual-portfolio-gutenberg',
			'build/gutenberg/index',
			array( 'masonry' )
		);
		wp_set_script_translations( 'visual-portfolio-gutenberg', 'visual-portfolio', visual_portfolio()->plugin_path . 'languages' );

		// Asking for the sort options fires `vpf_loop_sort_options`, and the
		// block that reads them ships with the Gallery Loop family.
		$loop_blocks  = visual_portfolio()->supports_loop_blocks();
		$notice_state = get_user_meta( get_current_user_id(), 'vpf_items_count_notice_state', true );

		wp_localize_script(
			'visual-portfolio-gutenberg',
			'VPGutenbergVariables',
			array(
				'nonce'                    => wp_create_nonce( 'vp-ajax-nonce' ),

				// Developer tooling is on: the editor speaks up about mistakes
				// only a developer can make, such as a loop control that ended
				// up outside its loop.
				'debug'                    => defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG,
				'plugin_version'           => VISUAL_PORTFOLIO_VERSION,
				'wp_version'               => get_bloginfo( 'version' ),
				'block_theme'              => wp_is_block_theme(),
				'plugin_name'              => visual_portfolio()->plugin_name,
				'pro_plugin_name'          => esc_html( visual_portfolio()->get_pro_plugin_name() ),
				'plugin_url'               => visual_portfolio()->plugin_url,
				'pro'                      => visual_portfolio()->is_pro(),
				'loop_blocks'              => $loop_blocks,
				'portfolio_post_type'      => post_type_exists( 'portfolio' ),
				'loop_sort_options'        => $loop_blocks ? self::get_loop_sort_options() : array(),
				'loop_source_supports'     => $loop_blocks ? Visual_Portfolio_Request::get_loop_source_supports() : array(),
				'site_rtl'                 => $loop_blocks && self::is_site_rtl(),
				'admin_url'                => get_admin_url(),
				'attributes'               => $attributes,
				'controls'                 => Visual_Portfolio_Controls::get_registered_array(),
				'controls_categories'      => Visual_Portfolio_Controls::get_registered_categories(),
				'items_count_notice'       => $notice_state ? $notice_state : get_option( 'visual_portfolio_items_count_notice_state', 'show' ),
				'items_count_notice_limit' => 40,
			)
		);

		// Meta.
		Visual_Portfolio_Assets::enqueue_script(
			'visual-portfolio-gutenberg-custom-post-meta',
			'build/gutenberg/custom-post-meta'
		);
		wp_set_script_translations( 'visual-portfolio-gutenberg-custom-post-meta', 'visual-portfolio', visual_portfolio()->plugin_path . 'languages' );

		// The video panel shows the players of sites WordPress does not know with this script.
		wp_enqueue_script( 'wp-embed' );

		wp_localize_script(
			'visual-portfolio-gutenberg-custom-post-meta',
			'VPGutenbergMetaVariables',
			array(
				'nonce'       => wp_create_nonce( 'vp-ajax-nonce' ),
				'plugin_name' => visual_portfolio()->plugin_name,
			)
		);
	}
}

new Visual_Portfolio_Gutenberg();
