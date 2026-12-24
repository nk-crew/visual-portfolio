<?php
/**
 * Admin
 *
 * @package visual-portfolio/admin
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_Admin
 */
class Visual_Portfolio_Admin {
	/**
	 * Visual_Portfolio_Admin constructor.
	 */
	public function __construct() {
		add_action( 'admin_enqueue_scripts', array( $this, 'admin_enqueue_scripts' ) );
		add_action( 'enqueue_block_assets', array( $this, 'saved_layouts_editor_enqueue_scripts' ) );
		add_filter( 'admin_body_class', array( $this, 'admin_body_class' ) );
		add_action( 'in_admin_header', array( $this, 'print_list_header' ) );
		add_action( 'admin_notices', array( $this, 'show_loop_version_notice' ) );
		add_action( 'enqueue_block_editor_assets', array( $this, 'show_loop_version_notice' ) );
		add_filter( 'admin_footer_text', array( $this, 'admin_footer_text' ) );

		// Pro link.
		add_filter( 'plugin_action_links_' . visual_portfolio()->plugin_basename, array( $this, 'add_go_pro_link_plugins_page' ) );
		add_action( 'admin_menu', array( $this, 'pro_admin_menu' ), 12 );
		add_action( 'admin_menu', array( $this, 'add_menu_if_portfolio_post_type_unregistered' ), 7 );

		// Add Pro links to menu.
		add_action( 'admin_menu', array( $this, 'add_go_pro_url' ), 100 );

		// ajax actions.
		add_action( 'wp_ajax_vp_find_oembed', array( $this, 'ajax_find_oembed' ) );
	}

	/**
	 * Add hight level Portfolio admin menu if portfolio post type unregistered.
	 *
	 * @return void
	 */
	public function add_menu_if_portfolio_post_type_unregistered() {
		if ( ! Visual_Portfolio_Custom_Post_Type::portfolio_post_type_is_registered() ) {
			add_menu_page(
				visual_portfolio()->plugin_name,
				visual_portfolio()->plugin_name,
				'edit_vp_lists',
				'visual-portfolio-settings',
				array( 'Visual_Portfolio_Settings', 'print_settings_page' ),
				'dashicons-visual-portfolio',
				25
			);
		}
	}

	/**
	 * Enqueue styles and scripts
	 */
	public function admin_enqueue_scripts() {
		$data_init = array(
			'nonce' => wp_create_nonce( 'vp-ajax-nonce' ),
		);

		Visual_Portfolio_Assets::enqueue_script( 'visual-portfolio-admin', 'build/assets/admin/js/script' );
		wp_localize_script( 'visual-portfolio-admin', 'VPAdminVariables', $data_init );
		Visual_Portfolio_Assets::enqueue_style( 'visual-portfolio-admin', 'build/assets/admin/css/style' );
		wp_style_add_data( 'visual-portfolio-admin', 'rtl', 'replace' );

		global $plugin_page;

		if ( in_array( $plugin_page, self::FRAMED_PAGES, true ) || self::get_list_screen() ) {
			Visual_Portfolio_Assets::enqueue_style( 'visual-portfolio-admin-page', 'build/assets/admin/css/admin-page', array( 'wp-components' ) );
			wp_style_add_data( 'visual-portfolio-admin-page', 'rtl', 'replace' );
		}
	}

	/**
	 * Enqueue styles and scripts on saved layouts editor.
	 */
	public function saved_layouts_editor_enqueue_scripts() {
		if ( ! is_admin() ) {
			return;
		}

		if ( 'vp_lists' === get_post_type() && Visual_Portfolio_Saved_Layouts::is_legacy_editor() ) {
			// The style is enqueued on both passes of this hook: WordPress runs
			// it a second time to collect what the editor canvas iframe needs,
			// and the saved layout is drawn in there. The script is editor
			// chrome, and core marks that pass by turning this flag off.
			Visual_Portfolio_Assets::enqueue_style( 'visual-portfolio-saved-layouts', 'build/gutenberg/style-layouts-editor' );
			wp_style_add_data( 'visual-portfolio-saved-layouts', 'rtl', 'replace' );

			if ( ! wp_should_load_block_editor_scripts_and_styles() ) {
				return;
			}

			Visual_Portfolio_Assets::enqueue_script( 'visual-portfolio-saved-layouts', 'build/gutenberg/layouts-editor' );

			$post_id    = get_the_ID();
			$block_data = Visual_Portfolio_Query::get_options( array( 'id' => $post_id ) );
			$data_init  = array(
				'nonce' => wp_create_nonce( 'vp-ajax-nonce' ),
			);

			wp_localize_script(
				'visual-portfolio-saved-layouts',
				'VPSavedLayoutVariables',
				array(
					'nonce'            => $data_init['nonce'],
					'data'             => $block_data,
					'hasSavedSettings' => metadata_exists( 'post', $post_id, 'vp_content_source' ),
				)
			);
		}
	}

	/**
	 * Admin footer text.
	 *
	 * @param string $text The admin footer text.
	 *
	 * @return string
	 */
	public function admin_footer_text( $text ) {
		if ( ! function_exists( 'get_current_screen' ) ) {
			return $text;
		}

		$screen = get_current_screen();

		// Determine if the current page being viewed is "Visual Portfolio" related.
		if ( isset( $screen->post_type ) && ( 'portfolio' === $screen->post_type || 'vp_lists' === $screen->post_type || 'vp_proofing' === $screen->post_type ) ) {
			$footer_text = esc_attr__( 'and', 'visual-portfolio' ) . ' <a href="https://www.visualportfolio.com/" target="_blank">' . visual_portfolio()->plugin_name . '</a>';

			// Use RegExp to append "Visual Portfolio" after the <a> element allowing translations to read correctly.
			return preg_replace( '/(<a[\S\s]+?\/a>)/', '$1 ' . $footer_text, $text, 1 );
		}

		return $text;
	}

	/**
	 * Pages the plugin draws in its own frame, by `page` slug.
	 */
	const FRAMED_PAGES = array( 'visual-portfolio-settings', 'vpf_proofing_page', 'vpf-saved-layouts', 'visual-portfolio-welcome' );

	/**
	 * Warn editors where Gallery Loop blocks are unavailable on this version of WordPress.
	 */
	public function show_loop_version_notice() {
		if ( visual_portfolio()->supports_loop_blocks() || ! is_wp_version_compatible( '6.6' ) ) {
			return;
		}

		global $plugin_page;

		$block_editor = doing_action( 'enqueue_block_editor_assets' );
		$screen       = get_current_screen();
		if ( ! $screen || ( ! $block_editor && $screen->is_block_editor() ) ) {
			return;
		}

		$is_plugin_screen = in_array( $plugin_page, self::FRAMED_PAGES, true ) ||
			in_array( $screen->post_type, array( 'portfolio', 'vp_lists', 'vp_proofing' ), true ) ||
			self::get_list_screen();
		$post             = 'post' === $screen->base ? get_post() : null;

		if ( ! $block_editor && $is_plugin_screen ) {
			if ( ! Visual_Portfolio_Security::current_user_can_edit_content() ) {
				return;
			}
		} elseif ( ! $post || ! current_user_can( 'edit_post', $post->ID ) || ! has_block( 'visual-portfolio/loop', $post ) ) {
			return;
		}

		$message = __( 'Gallery Loop blocks require WordPress 7.1 or later.', 'visual-portfolio' );
		if ( $block_editor ) {
			wp_enqueue_script( 'wp-notices' );
			wp_add_inline_script(
				'wp-notices',
				"wp.data.dispatch('core/notices').createWarningNotice(" . wp_json_encode( $message, JSON_HEX_TAG ) . ", { id: 'vpf-loop-version', isDismissible: true });"
			);
			return;
		}

		wp_admin_notice(
			esc_html( $message ),
			array(
				'type'        => 'warning',
				'dismissible' => true,
			)
		);
	}

	/**
	 * Mark the plugin's framed pages, so they share one look.
	 *
	 * @param string $classes - body classes.
	 *
	 * @return string
	 */
	public function admin_body_class( $classes ) {
		global $plugin_page;

		if ( in_array( $plugin_page, self::FRAMED_PAGES, true ) ) {
			return $classes . ' vpf-admin-page-screen';
		}

		return self::get_list_screen() ? $classes . ' vpf-admin-list-screen' : $classes;
	}

	/**
	 * The WordPress list screen on view, when it gets the frame's header above
	 * WordPress's own markup.
	 *
	 * @return array|null The screen's entry from `get_list_screens()`, with
	 *                    `sections_label`, the title of its first section's screen.
	 */
	private static function get_list_screen() {
		if ( ! function_exists( 'get_current_screen' ) ) {
			return null;
		}

		$screen = get_current_screen();

		if ( ! $screen || ! in_array( $screen->base, array( 'edit', 'edit-tags' ), true ) ) {
			return null;
		}

		$screens = self::get_list_screens();
		$key     = 'edit' === $screen->base ? 'post:' . $screen->post_type : 'term:' . $screen->taxonomy;

		if ( ! isset( $screens[ $key ] ) ) {
			return null;
		}

		$list  = $screens[ $key ];
		$first = $list['sections'][0]['key'] ?? $key;

		$list['sections_label'] = $screens[ $first ]['title'] ?? $list['title'];

		return $list;
	}

	/**
	 * The list screens that get the frame's header, keyed by `post:<post type>`
	 * or `term:<taxonomy>`, with the title resolved and the sections and
	 * actions that do not fit the shape of `vpf_admin_list_screens` left out.
	 *
	 * @return array
	 */
	private static function get_list_screens() {
		$projects = array(
			array(
				'label'     => __( 'All projects', 'visual-portfolio' ),
				'url'       => admin_url( 'edit.php?post_type=portfolio' ),
				'post_type' => 'portfolio',
			),
			array(
				'label'    => __( 'Categories', 'visual-portfolio' ),
				'url'      => admin_url( 'edit-tags.php?taxonomy=portfolio_category&post_type=portfolio' ),
				'taxonomy' => 'portfolio_category',
			),
			array(
				'label'    => __( 'Tags', 'visual-portfolio' ),
				'url'      => admin_url( 'edit-tags.php?taxonomy=portfolio_tag&post_type=portfolio' ),
				'taxonomy' => 'portfolio_tag',
			),
		);

		/**
		 * Filters the WordPress list screens that get the header of the
		 * plugin's admin pages above WordPress's own markup. The body of such a
		 * screen gets the class `vpf-admin-list-screen`, which puts the screen on
		 * white and hides WordPress's own title and Add New link.
		 *
		 * Each screen is an array with:
		 * - `taxonomy` (string) or `post_type` (string): the taxonomy's list
		 *   (`edit-tags.php`) or the post type's list (`edit.php`) it frames. An
		 *   entry with both frames the taxonomy's list.
		 * - `title` (string, optional): the post type's or taxonomy's name label
		 *   by default.
		 * - `description` (string, optional): one line on what the screen is for.
		 * - `sections` (array, optional): the underline tabs under the title, each
		 *   with `label`, `url`, and the `taxonomy` or `post_type` of the screen it
		 *   opens, which marks the tab of the screen on view. Screens that share
		 *   tabs list the same sections. A tab is printed only for the screen on
		 *   view and for screens the current user can open (`show_ui`, and the
		 *   post type's `edit_posts` or the taxonomy's `manage_terms`), and the tab
		 *   bar only when two tabs or more remain. Its accessible name is the
		 *   title of the first section's screen.
		 * - `actions` (array, optional): buttons on the right of the title, each
		 *   with `label` and `url`, the first one primary. They are printed as
		 *   given, so add only actions the current user may use. Without this key
		 *   a post type's list gets its Add New link when the user can create
		 *   posts of that type; an empty array leaves no action.
		 *
		 * A later entry for the same post type or taxonomy replaces an earlier one
		 * whole.
		 *
		 * @param array $screens List screens.
		 */
		$screens = apply_filters(
			'vpf_admin_list_screens',
			array(
				array(
					'post_type'   => 'portfolio',
					'title'       => __( 'Projects', 'visual-portfolio' ),
					'description' => __( 'The works your galleries show.', 'visual-portfolio' ),
					'sections'    => $projects,
				),
				array(
					'taxonomy'    => 'portfolio_category',
					'description' => __( 'Group projects, so a gallery can show or filter by them.', 'visual-portfolio' ),
					'sections'    => $projects,
				),
				array(
					'taxonomy'    => 'portfolio_tag',
					'description' => __( 'Label projects, so a gallery can show or filter by them.', 'visual-portfolio' ),
					'sections'    => $projects,
				),
				array(
					'post_type' => 'vp_proofing',
				),
			)
		);
		$result  = array();

		foreach ( (array) $screens as $entry ) {
			$key    = self::get_list_screen_key( $entry );
			$object = $key ? self::get_list_screen_object( $key ) : null;

			if ( ! $object ) {
				continue;
			}

			$sections = array();
			$actions  = null;

			foreach ( (array) ( $entry['sections'] ?? array() ) as $section ) {
				$section_key = self::get_list_screen_key( $section );

				if ( $section_key && is_string( $section['label'] ?? null ) && is_string( $section['url'] ?? null ) ) {
					$sections[] = array(
						'key'   => $section_key,
						'label' => $section['label'],
						'url'   => $section['url'],
					);
				}
			}

			if ( is_array( $entry['actions'] ?? null ) ) {
				$actions = array();

				foreach ( $entry['actions'] as $action ) {
					if ( is_array( $action ) && is_string( $action['label'] ?? null ) && is_string( $action['url'] ?? null ) ) {
						$actions[] = array(
							'label' => $action['label'],
							'url'   => $action['url'],
						);
					}
				}
			}

			$result[ $key ] = array(
				'key'         => $key,
				'object'      => $object,
				'title'       => is_string( $entry['title'] ?? null ) ? $entry['title'] : $object->labels->name,
				'description' => is_string( $entry['description'] ?? null ) ? $entry['description'] : '',
				'sections'    => $sections,
				'actions'     => $actions,
			);
		}

		return $result;
	}

	/**
	 * The key of a list screen or a section of `vpf_admin_list_screens`.
	 *
	 * @param mixed $entry - screen or section.
	 *
	 * @return string|null `post:<post type>`, `term:<taxonomy>`, or null when the entry names neither.
	 */
	private static function get_list_screen_key( $entry ) {
		if ( ! is_array( $entry ) ) {
			return null;
		}

		if ( is_string( $entry['taxonomy'] ?? null ) ) {
			return 'term:' . $entry['taxonomy'];
		}

		if ( is_string( $entry['post_type'] ?? null ) ) {
			return 'post:' . $entry['post_type'];
		}

		return null;
	}

	/**
	 * Whether the current user passes the check WordPress's `edit.php` or
	 * `edit-tags.php` makes before it shows a list screen.
	 *
	 * @param string $key - `post:<post type>` or `term:<taxonomy>`.
	 *
	 * @return bool
	 */
	private static function current_user_can_open( $key ) {
		$object = self::get_list_screen_object( $key );

		if ( ! $object || ! $object->show_ui ) {
			return false;
		}

		return current_user_can( $object instanceof WP_Post_Type ? $object->cap->edit_posts : $object->cap->manage_terms );
	}

	/**
	 * The post type or taxonomy of a list screen key.
	 *
	 * @param string $key - `post:<post type>` or `term:<taxonomy>`.
	 *
	 * @return WP_Post_Type|WP_Taxonomy|null|false Null or false when the post type or taxonomy is not registered.
	 */
	private static function get_list_screen_object( $key ) {
		list( $type, $name ) = explode( ':', $key, 2 );

		return 'post' === $type ? get_post_type_object( $name ) : get_taxonomy( $name );
	}

	/**
	 * Print the frame's header on the list screens of `vpf_admin_list_screens`.
	 * The screen's own title and Add New link are hidden by the stylesheet.
	 */
	public function print_list_header() {
		$list = self::get_list_screen();

		if ( ! $list ) {
			return;
		}

		$object   = $list['object'];
		$actions  = $list['actions'];
		$sections = '';

		if ( null === $actions ) {
			$actions = array();

			if ( $object instanceof WP_Post_Type && current_user_can( $object->cap->create_posts ) ) {
				$actions[] = array(
					'label' => $object->labels->add_new_item,
					'url'   => admin_url( 'post-new.php?post_type=' . $object->name ),
				);
			}
		}

		foreach ( $actions as $i => $action ) {
			$actions[ $i ] = sprintf(
				'<a class="components-button %1$s is-next-40px-default-size" href="%2$s">%3$s</a>',
				0 === $i ? 'is-primary' : 'is-secondary',
				esc_url( $action['url'] ),
				esc_html( $action['label'] )
			);
		}

		$tabs = array();

		foreach ( $list['sections'] as $section ) {
			if ( $section['key'] !== $list['key'] && ! self::current_user_can_open( $section['key'] ) ) {
				continue;
			}

			$tabs[] = sprintf(
				'<a href="%1$s"%2$s>%3$s</a>',
				esc_url( $section['url'] ),
				$section['key'] === $list['key'] ? ' aria-current="page"' : '',
				esc_html( $section['label'] )
			);
		}

		if ( count( $tabs ) > 1 ) {
			$sections = '<nav class="vpf-admin-page__sections" aria-label="' . esc_attr( $list['sections_label'] ) . '">' . implode( '', $tabs ) . '</nav>';
		}

		echo '<div class="vpf-admin-page">';
		self::print_page_header(
			array(
				'title'       => $list['title'],
				'description' => $list['description'],
				'actions'     => implode( '', $actions ),
				'sections'    => $sections,
			)
		);
		echo '</div>';
	}

	/**
	 * Print the header of a framed page: the title, what the page is for, its
	 * actions and its sections. The markup is the one of the React frame,
	 * `assets/admin/pages/components/page.js`.
	 *
	 * @param array $args - `title`, `description`, and the HTML of `actions` and `sections`, escaped by the caller.
	 */
	public static function print_page_header( $args ) {
		?>
		<header class="vpf-admin-page__header">
			<div class="vpf-admin-page__heading">
				<div class="vpf-admin-page__titles">
					<h1><?php echo esc_html( $args['title'] ); ?></h1>
					<?php if ( ! empty( $args['description'] ) ) : ?>
						<p><?php echo esc_html( $args['description'] ); ?></p>
					<?php endif; ?>
				</div>
				<?php if ( ! empty( $args['actions'] ) ) : ?>
					<div class="vpf-admin-page__actions">
						<?php
						// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped by the caller.
						echo $args['actions'];
						?>
					</div>
				<?php endif; ?>
			</div>
			<?php
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped by the caller.
			echo $args['sections'] ?? '';
			?>
		</header>
		<?php
	}

	/**
	 * Add Go Pro link to plugins page.
	 *
	 * @param array $links - available links.
	 *
	 * @return array
	 */
	public function add_go_pro_link_plugins_page( $links ) {
		return array_merge(
			$links,
			array(
				'<a target="_blank" href="' . self::get_plugin_site_url( array( 'utm_medium' => 'plugins_list' ) ) . '">' . esc_html__( 'Go Pro', 'visual-portfolio' ) . '</a>',
			)
		);
	}

	/**
	 * Get URL to main site with UTM tags.
	 *
	 * @param array $args - Arguments of link.
	 * @return string
	 */
	public static function get_plugin_site_url( $args = array() ) {
		$args       = array_merge(
			array(
				'sub_path'     => 'pricing',
				'utm_source'   => 'plugin',
				'utm_medium'   => 'admin_menu',
				'utm_campaign' => 'go_pro',
				'utm_content'  => VISUAL_PORTFOLIO_VERSION,
			),
			$args
		);
		$url        = 'https://www.visualportfolio.com/';
		$first_flag = true;

		if ( isset( $args['sub_path'] ) && ! empty( $args['sub_path'] ) ) {
			$url .= $args['sub_path'] . '/';
		}

		foreach ( $args as $key => $value ) {
			if ( 'sub_path' !== $key && ! empty( $value ) ) {
				$url       .= ( $first_flag ? '?' : '&' );
				$url       .= $key . '=' . $value;
				$first_flag = false;
			}
		}

		return $url;
	}

	/**
	 * Register the admin settings menu Pro link.
	 *
	 * @return void
	 */
	public function pro_admin_menu() {
		add_submenu_page(
			Visual_Portfolio_Custom_Post_Type::get_menu_slug(),
			'',
			'<span class="dashicons dashicons-star-filled" style="font-size: 17px"></span> ' . esc_html__( 'Go Pro', 'visual-portfolio' ),
			'manage_options',
			'visual_portfolio_go_pro'
		);
	}

	/**
	 * Add go pro links to admin menu.
	 *
	 * @return void
	 */
	public function add_go_pro_url() {
		global $submenu;
		$menu_slug = Visual_Portfolio_Custom_Post_Type::get_menu_slug();

		if ( ! isset( $submenu[ $menu_slug ] ) ) {
			return;
		}

		$plugin_submenu = &$submenu[ $menu_slug ];

		if ( is_array( $plugin_submenu ) && ! empty( $plugin_submenu ) ) {
			foreach ( $plugin_submenu as $key => $submenu_item ) {
				if ( 'visual_portfolio_go_pro' === $submenu_item[2] ) {
					$plugin_submenu[ $key ][2] = self::get_plugin_site_url( array( 'utm_medium' => 'admin_menu' ) );
				}
			}
		}
	}

	/**
	 * Find taxonomies ajax
	 */
	public function ajax_find_oembed() {
		check_ajax_referer( 'vp-ajax-nonce', 'nonce' );

		// The lookup sends a request from the site, for the video post format field.
		if ( ! Visual_Portfolio_Security::current_user_can_edit_content() ) {
			wp_die( -1, 403 );
		}

		if ( ! isset( $_POST['q'] ) ) {
			wp_die();
		}

		$oembed = visual_portfolio()->get_oembed_data( sanitize_text_field( wp_unslash( $_POST['q'] ) ) );

		if ( ! isset( $oembed ) || ! $oembed || ! isset( $oembed['html'] ) ) {
			wp_die();
		}

		echo wp_json_encode( $oembed );

		wp_die();
	}
}

new Visual_Portfolio_Admin();
