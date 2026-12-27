<?php
/**
 * Ready pages of single projects
 *
 * @package visual-portfolio/project-pages
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The block template of a project. Its starter patterns are the `project-` files
 * of `gutenberg/patterns/`.
 */
class Visual_Portfolio_Project_Pages {
	/**
	 * Option set on a site where every project uses the template of the plugin.
	 */
	const OPTION = 'visual_portfolio_project_template';

	/**
	 * Constructor.
	 */
	public function __construct() {
		add_action( 'init', array( $this, 'set_up_new_site' ) );
		add_action( 'init', array( $this, 'register_template' ), 20 );
	}

	/**
	 * Give every project the template on a site that starts with the plugin.
	 *
	 * Runs on `init`, because the first project can come over REST, before any
	 * page runs the migrations.
	 *
	 * Projects that are there already, from an earlier install or another
	 * plugin, keep the page their theme gives them.
	 */
	public function set_up_new_site() {
		global $wpdb;

		// The first migration on a site saves its version.
		if ( false !== get_option( 'vpf_db_version' ) ) {
			return;
		}

        // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Asked only until the first migration.
		if ( ! $wpdb->get_var( "SELECT ID FROM {$wpdb->posts} WHERE post_type = 'portfolio' LIMIT 1" ) ) {
			update_option( self::OPTION, 1 );
		}
	}

	/**
	 * Register the template of a project.
	 *
	 * On a new site it is `single-portfolio`, which WordPress picks for every
	 * project unless the theme or the user has a template of that name. On any
	 * other site that name would change pages people have already filled, so it
	 * is a template to choose for a project by hand.
	 */
	public function register_template() {
		if (
			! wp_is_block_theme() ||
			! visual_portfolio()->supports_loop_blocks() ||
			! Visual_Portfolio_Custom_Post_Type::portfolio_post_type_is_registered()
		) {
			return;
		}

		$template = array(
			'title'       => __( 'Project', 'visual-portfolio' ),
			'description' => __( 'Displays a project with its title, categories and featured image, without the date, the author and comments.', 'visual-portfolio' ),
			// A pattern is read only when a page or the editor needs it.
			'content'     => '<!-- wp:pattern {"slug":"visual-portfolio/project-template"} /-->',
		);

		// WordPress puts a block template before a PHP file of the same name.
		if ( get_option( self::OPTION ) && ! locate_template( 'single-portfolio.php' ) ) {
			register_block_template( 'visual-portfolio//single-portfolio', $template );
			return;
		}

		register_block_template( 'visual-portfolio//visual-portfolio-project', $template + array( 'post_types' => array( 'portfolio' ) ) );
	}

	/**
	 * The template part the site has for an area, however the theme names it.
	 *
	 * @param string $area - `header` or `footer`.
	 *
	 * @return string Empty without one.
	 */
	public static function get_template_part( $area ) {
		$parts = wp_list_pluck( get_block_templates( array(), 'wp_template_part' ), 'area', 'slug' );

		return isset( $parts[ $area ] ) ? $area : (string) array_search( $area, $parts, true );
	}
}

new Visual_Portfolio_Project_Pages();
