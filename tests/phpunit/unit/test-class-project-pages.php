<?php
/**
 * Tests of the ready project pages and of related projects.
 *
 * @package Visual Portfolio
 */

/**
 * Project pages test case.
 */
class ClassProjectPages extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Ids of the project categories, by name.
	 *
	 * @var int[]
	 */
	private $terms = array();

	/**
	 * Register what a fresh test database may not, and create the categories.
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		// The test site starts with the plugin, so it is a new one.
		delete_option( Visual_Portfolio_Project_Pages::OPTION );

		if ( ! post_type_exists( 'portfolio' ) ) {
			register_post_type( 'portfolio', array( 'public' => true ) );
		}

		// Other test cases register it without a hierarchy.
		register_taxonomy(
			'portfolio_category',
			'portfolio',
			array(
				'public'       => true,
				'hierarchical' => true,
			)
		);

		foreach ( array( 'Interiors', 'Objects' ) as $name ) {
			$this->terms[ $name ] = self::factory()->term->create(
				array(
					'taxonomy' => 'portfolio_category',
					'name'     => $name,
				)
			);
		}

		$this->terms['Kitchens'] = self::factory()->term->create(
			array(
				'taxonomy' => 'portfolio_category',
				'name'     => 'Kitchens',
				'parent'   => $this->terms['Interiors'],
			)
		);
	}

	/**
	 * Unregister the templates a test registered.
	 */
	public function tear_down() {
		$this->unregister_templates();
		$this->reset_loop_state();

		parent::tear_down();
	}

	/**
	 * Forget the templates of the plugin.
	 */
	private function unregister_templates() {
		foreach ( array( 'single-portfolio', 'visual-portfolio-project' ) as $slug ) {
			if ( WP_Block_Templates_Registry::get_instance()->is_registered( 'visual-portfolio//' . $slug ) ) {
				unregister_block_template( 'visual-portfolio//' . $slug );
			}
		}
	}

	/**
	 * Forget what the gallery pipeline memoized, as a new request would.
	 */
	private function reset_loop_state() {
		foreach ( array(
			'loop_items_cache' => array(),
			'used_posts'       => array(),
			'check_main_query' => true,
		) as $name => $value ) {
			$property = new ReflectionProperty( 'loop_items_cache' === $name ? 'Visual_Portfolio_Items' : 'Visual_Portfolio_Query', $name );

			if ( PHP_VERSION_ID < 80100 ) {
				$property->setAccessible( true );
			}

			$property->setValue( null, $value );
		}
	}

	/**
	 * Create a published project.
	 *
	 * @param string   $title      - project title.
	 * @param string[] $categories - names of its categories.
	 *
	 * @return int
	 */
	private function create_project( $title, $categories ) {
		$id = self::factory()->post->create(
			array(
				'post_type'  => 'portfolio',
				'post_title' => $title,
			)
		);

		wp_set_object_terms( $id, array_values( array_intersect_key( $this->terms, array_flip( $categories ) ) ), 'portfolio_category' );

		return $id;
	}

	/**
	 * Render the Related Projects pattern on the page of a post.
	 *
	 * @param int    $post_id - viewed post.
	 * @param string $extra   - blocks added to the gallery.
	 *
	 * @return string
	 */
	private function render_related( $post_id, $extra = '' ) {
		$this->reset_loop_state();
		$this->go_to( home_url( '?post_type=portfolio&p=' . $post_id ) );

		$content = WP_Block_Patterns_Registry::get_instance()->get_registered( 'visual-portfolio/project-related' )['content'];

		return trim( do_blocks( str_replace( '<!-- /wp:visual-portfolio/item-template -->', '<!-- /wp:visual-portfolio/item-template -->' . $extra, $content ) ) );
	}

	/**
	 * Related projects share a category of their own with the viewed one.
	 */
	public function test_related_projects_share_a_category_with_the_viewed_one() {
		$current = $this->create_project( 'Viewed Project', array( 'Interiors' ) );

		$this->create_project( 'Shared Project', array( 'Interiors', 'Objects' ) );
		$this->create_project( 'Child Project', array( 'Kitchens' ) );
		$this->create_project( 'Other Project', array( 'Objects' ) );
		$this->create_project( 'Loose Project', array() );

		$html = $this->render_related( $current );

		$this->assertStringContainsString( 'Related projects', $html );
		$this->assertStringContainsString( 'Shared Project', $html );

		foreach ( array( 'Viewed', 'Child', 'Other', 'Loose' ) as $name ) {
			$this->assertStringNotContainsString( "$name Project", $html );
		}
	}

	/**
	 * A project nothing is related to shows no gallery and no heading.
	 */
	public function test_a_project_without_related_ones_shows_no_heading() {
		$alone = $this->create_project( 'Alone Project', array( 'Objects' ) );
		$loose = $this->create_project( 'Loose Project', array() );

		$this->create_project( 'Interior Project', array( 'Interiors' ) );

		$this->assertSame( '', $this->render_related( $alone ) );
		$this->assertSame( '', $this->render_related( $loose ) );
		$this->assertStringContainsString(
			'Nothing related',
			$this->render_related( $loose, '<!-- wp:visual-portfolio/loop-no-results --><!-- wp:paragraph --><p>Nothing related</p><!-- /wp:paragraph --><!-- /wp:visual-portfolio/loop-no-results -->' )
		);
	}

	/**
	 * A sticky post of another category stays out of the related ones.
	 */
	public function test_a_sticky_post_is_not_related() {
		$categories = self::factory()->category->create_many( 2 );
		$create     = function ( $title, $category ) {
			return self::factory()->post->create(
				array(
					'post_title'    => $title,
					'post_category' => array( $category ),
				)
			);
		};

		$current = $create( 'Viewed Post', $categories[0] );

		$create( 'Shared Post', $categories[0] );
		stick_post( $create( 'Sticky Post', $categories[1] ) );

		$this->reset_loop_state();
		$this->go_to( home_url( '?p=' . $current ) );

		$content = WP_Block_Patterns_Registry::get_instance()->get_registered( 'visual-portfolio/project-related' )['content'];
		$html    = do_blocks( str_replace( '"source":"portfolio"', '"source":"post"', $content ) );

		$this->assertStringContainsString( 'Shared Post', $html );
		$this->assertStringNotContainsString( 'Sticky Post', $html );

		// A project without categories has nothing related, sticky or not.
		$this->reset_loop_state();
		$this->go_to( home_url( '?post_type=portfolio&p=' . $this->create_project( 'Loose Project', array() ) ) );

		$this->assertSame( '', trim( do_blocks( str_replace( '"source":"portfolio"', '"source":"post"', $content ) ) ) );
	}

	/**
	 * A category of a related project opens its archive, not a filter of the
	 * page being viewed.
	 */
	public function test_categories_of_a_related_project_link_to_their_archive() {
		$current = $this->create_project( 'Viewed Project', array( 'Interiors' ) );

		$this->create_project( 'Shared Project', array( 'Interiors' ) );

		$html = $this->render_related( $current );

		$this->assertStringContainsString( 'href="' . esc_url( get_term_link( $this->terms['Interiors'] ) ) . '"', $html );
		$this->assertStringNotContainsString( 'vp_filter', $html );
	}

	/**
	 * Ask the editor preview for related projects.
	 *
	 * @param array|null $related_to - post the preview is on.
	 *
	 * @return string[] Titles.
	 */
	private function preview_related( $related_to ) {
		global $wp_rest_server;

		$wp_rest_server = new WP_REST_Server();
		do_action( 'rest_api_init', $wp_rest_server );

		$request = new WP_REST_Request( 'POST', '/visual-portfolio/v1/get_loop_items' );

		$request->set_body_params(
			array(
				'queryType'  => 'posts',
				'baseQuery'  => array( 'perPage' => 3 ),
				'postsQuery' => array(
					'source'           => 'portfolio',
					'relatedToCurrent' => true,
				),
				'fresh'      => true,
				'relatedTo'  => $related_to,
			)
		);

		$this->reset_loop_state();

		$data = rest_do_request( $request )->get_data();

		$wp_rest_server = null;

		return wp_list_pluck( $data['response']['items'], 'itemTitle' );
	}

	/**
	 * The editor follows the categories chosen there, before they are saved.
	 */
	public function test_the_editor_preview_follows_unsaved_categories() {
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );

		$current = $this->create_project( 'Edited Project', array( 'Interiors' ) );

		$this->create_project( 'Interior Project', array( 'Interiors' ) );
		$this->create_project( 'Object Project', array( 'Objects' ) );

		$this->assertSame(
			array( 'Object Project' ),
			$this->preview_related(
				array(
					'id'    => $current,
					'terms' => array( 'portfolio_category' => array( $this->terms['Objects'] ) ),
				)
			)
		);
		$this->assertSame(
			array(),
			$this->preview_related(
				array(
					'id'    => $current,
					'terms' => array( 'portfolio_category' => array() ),
				)
			)
		);

		// A template has no post, so its preview shows any projects.
		$this->assertCount( 3, $this->preview_related( null ) );
	}

	/**
	 * Slug of the template registered on this site.
	 *
	 * @return string[]
	 */
	private function get_templates() {
		$this->unregister_templates();
		( new Visual_Portfolio_Project_Pages() )->register_template();

		return array_values(
			array_filter(
				array( 'single-portfolio', 'visual-portfolio-project' ),
				function ( $slug ) {
					return WP_Block_Templates_Registry::get_instance()->is_registered( 'visual-portfolio//' . $slug );
				}
			)
		);
	}

	/**
	 * Only a site that starts with the plugin gets the template on every project.
	 */
	public function test_existing_projects_keep_the_page_of_their_theme() {
		switch_theme( 'empty-theme' );

		if ( ! wp_is_block_theme() || ! Visual_Portfolio_Custom_Post_Type::portfolio_post_type_is_registered() ) {
			$this->markTestSkipped( 'Needs the block test theme and the portfolio post type.' );
		}

		$this->assertSame( array( 'visual-portfolio-project' ), $this->get_templates() );

		$draft = self::factory()->post->create(
			array(
				'post_type'   => 'portfolio',
				'post_status' => 'draft',
			)
		);

		( new Visual_Portfolio_Project_Pages() )->set_up_new_site();
		$this->assertSame( array( 'visual-portfolio-project' ), $this->get_templates(), 'A site that ran the plugin before is not a new one.' );

		delete_option( 'vpf_db_version' );
		( new Visual_Portfolio_Project_Pages() )->set_up_new_site();
		$this->assertSame( array( 'visual-portfolio-project' ), $this->get_templates(), 'A site with a project is not a new one.' );

		wp_delete_post( $draft, true );
		( new Visual_Portfolio_Project_Pages() )->set_up_new_site();
		$this->assertSame( array( 'single-portfolio' ), $this->get_templates() );
	}

	/**
	 * The template has the header and footer of the site, however they are named.
	 */
	public function test_the_template_uses_the_header_and_footer_of_the_site() {
		switch_theme( 'empty-theme' );

		if ( ! wp_is_block_theme() || ! Visual_Portfolio_Custom_Post_Type::portfolio_post_type_is_registered() ) {
			$this->markTestSkipped( 'Needs the block test theme and the portfolio post type.' );
		}

		$part = self::factory()->post->create(
			array(
				'post_type'    => 'wp_template_part',
				'post_name'    => 'site-footer',
				'post_title'   => 'Site Footer',
				'post_content' => '<!-- wp:paragraph --><p>Site contacts</p><!-- /wp:paragraph -->',
			)
		);

		wp_set_object_terms( $part, get_stylesheet(), 'wp_theme' );
		wp_set_object_terms( $part, WP_TEMPLATE_PART_AREA_FOOTER, 'wp_template_part_area' );

		// WordPress reads a pattern once a request, and another test may have.
		unregister_block_pattern( 'visual-portfolio/project-template' );
		register_block_pattern(
			'visual-portfolio/project-template',
			array(
				'title'    => 'Project Page',
				'filePath' => visual_portfolio()->plugin_path . 'gutenberg/patterns/project-template.php',
			)
		);

		$this->get_templates();

		$template = WP_Block_Templates_Registry::get_instance()->get_registered( 'visual-portfolio//visual-portfolio-project' );
		$blocks   = resolve_pattern_blocks( parse_blocks( $template->content ) );
		$parts    = array_values( wp_list_filter( $blocks, array( 'blockName' => 'core/template-part' ) ) );

		$this->assertSame( array( 'header', 'site-footer' ), array_column( array_column( $parts, 'attrs' ), 'slug' ) );
		$this->assertStringContainsString( 'Site contacts', do_blocks( $template->content ) );
	}

	/**
	 * A classic theme keeps its own page.
	 */
	public function test_a_classic_theme_gets_no_template() {
		update_option( Visual_Portfolio_Project_Pages::OPTION, 1 );
		switch_theme( 'empty-theme-php' );

		$this->assertFalse( wp_is_block_theme() );
		$this->assertSame( array(), $this->get_templates() );
	}
}
