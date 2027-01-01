<?php
/**
 * Tests for Visual_Portfolio_Archive_Mapping class
 *
 * @package Visual Portfolio
 */

/**
 * Test case for Visual Portfolio Archive Mapping class.
 */
class Test_Visual_Portfolio_Archive_Mapping extends WP_UnitTestCase {
	/**
	 * Archive page ID for testing.
	 *
	 * @var int
	 */
	private $archive_page_id;

	/**
	 * Set up test environment.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		// Make sure the class is loaded.
		if ( ! class_exists( 'Visual_Portfolio_Archive_Mapping' ) ) {
			require_once VP_PATH . 'classes/class-archive-mapping.php';
		}

		// Reset static cache before each test.
		$this->reset_static_cache();
	}

	/**
	 * Tear down test environment.
	 *
	 * @return void
	 */
	public function tear_down() {
		// Reset options.
		delete_option( 'vp_general' );

		// Reset static cache.
		$this->reset_static_cache();

		parent::tear_down();
	}

	/**
	 * Reset static cache in get_portfolio_slug and get_portfolio_label methods.
	 *
	 * @return void
	 */
	private function reset_static_cache() {
		Visual_Portfolio_Archive_Mapping::reset_cache();
	}

	/**
	 * Portfolio bases must keep ordinary pages and portfolio URLs reachable.
	 *
	 * @dataProvider portfolio_bases
	 * @param string $base            - Stored portfolio base.
	 * @param string $project_base    - Expected project URL base.
	 * @param bool   $has_stale_rules - Whether conflicting rules already exist.
	 * @return void
	 */
	public function test_portfolio_bases_keep_pages_and_projects_reachable( $base, $project_base, $has_stale_rules ) {
		global $wp_rewrite;

		$previous_rewrite = $wp_rewrite;
		$wp_rewrite       = new WP_Rewrite();

		try {
			update_option( 'vp_general', array( 'register_portfolio_post_type' => 'on' ) );
			update_option( 'portfolio_permalinks', array( 'portfolio_base' => $base ) );
			$this->set_permalink_structure( '/%postname%/' );
			delete_transient( 'vp_flush_rewrite_rules' );

			$post_type = new Visual_Portfolio_Custom_Post_Type();
			$post_type->add_custom_post_type();

			$page = self::factory()->post->create(
				array(
					'post_type'   => 'page',
					'post_name'   => 'about',
					'post_status' => 'publish',
				)
			);
			$project = self::factory()->post->create(
				array(
					'post_type'   => 'portfolio',
					'post_name'   => 'sample-project',
					'post_status' => 'publish',
				)
			);
			$category = self::factory()->term->create( array( 'taxonomy' => 'portfolio_category', 'slug' => 'wildlife' ) );
			wp_set_object_terms( $project, array( $category ), 'portfolio_category' );
			if ( $has_stale_rules ) {
				update_option( 'rewrite_rules', array( '([^/]+)(?:/([0-9]+))?/?$' => 'index.php?name=$matches[1]&page=$matches[2]' ) );
				visual_portfolio()->run_deferred_rewrite_rules();
			} else {
				flush_rewrite_rules( false );
			}

			$this->go_to( home_url( '/about/' ) );
			$this->assertSame( $page, get_queried_object_id() );
			$this->assertTrue( is_page() );

			$this->go_to( home_url( '/' . $project_base . '/sample-project/' ) );
			$this->assertSame( $project, get_queried_object_id() );
			$this->assertTrue( is_singular( 'portfolio' ) );

			$this->go_to( home_url( '/portfolio-category/wildlife/' ) );
			$this->assertSame( $category, get_queried_object_id() );
			$this->assertTrue( is_tax( 'portfolio_category' ) );

			Visual_Portfolio_Archive_Mapping::get_permalink_structure();
			$this->assertFalse( get_transient( 'vp_flush_rewrite_rules' ) );
		} finally {
			$wp_rewrite = $previous_rewrite;
		}
	}

	/**
	 * A new archive page gets its addresses even when other requests run during the save.
	 *
	 * @return void
	 */
	public function test_new_archive_page_flush_survives_requests_during_the_save() {
		$request_time = $_SERVER['REQUEST_TIME_FLOAT'];
		$request      = static function ( $started_at ) {
			wp_cache_flush();
			$_SERVER['REQUEST_TIME_FLOAT'] = $started_at;
			visual_portfolio()->run_deferred_rewrite_rules();
		};
		// Uses up the flag behind the back of the saving request, whose cache still has it.
		$during_save  = static function ( $value ) {
			global $wpdb;
			$wpdb->delete( $wpdb->options, array( 'option_name' => '_transient_vp_flush_rewrite_rules' ) );
			return $value;
		};

		try {
			// No archive page yet: this save picks the first one.
			update_option( 'vp_general', array( 'register_portfolio_post_type' => 'on' ) );
			update_option( '_vp_trying_to_add_archive_page', true );
			$mapping = new Visual_Portfolio_Archive_Mapping();
			$mapping->init();

			$began_before_save = microtime( true );
			add_filter( 'pre_update_option_vp_general', $during_save );
			$page = Visual_Portfolio_Archive_Mapping::save_archive_page_option( self::factory()->post->create( array( 'post_type' => 'page' ) ) );
			update_option( 'vp_general', array( 'portfolio_archive_page' => $page ) );

			$request( $began_before_save );
			$this->assertNotFalse( get_transient( 'vp_flush_rewrite_rules' ), 'A request with the old settings used up the flush.' );

			$request( microtime( true ) );
			$this->assertFalse( get_transient( 'vp_flush_rewrite_rules' ), 'The first request after the save did not flush.' );
		} finally {
			remove_filter( 'pre_update_option_vp_general', $during_save );
			$_SERVER['REQUEST_TIME_FLOAT'] = $request_time;
		}
	}

	/**
	 * Saving the settings again keeps the archive page marked when the cache already holds the mark.
	 *
	 * @return void
	 */
	public function test_archive_page_stays_marked_after_another_save() {
		$page = self::factory()->post->create( array( 'post_type' => 'page' ) );

		Visual_Portfolio_Archive_Mapping::save_archive_page_option( $page );
		$this->assertSame( 'portfolio', get_post_meta( $page, '_vp_post_type_mapped', true ) );

		Visual_Portfolio_Archive_Mapping::save_archive_page_option( $page );
		wp_cache_flush();

		$this->assertSame( 'portfolio', get_post_meta( $page, '_vp_post_type_mapped', true ) );
	}

	/**
	 * A site that lost the mark in 4.1.0, while its cache still holds it, gets it back with
	 * a save, and the page it replaces is not left marked.
	 *
	 * @return void
	 */
	public function test_archive_page_mark_recovers_from_a_stale_cache() {
		global $wpdb;

		$old = self::factory()->post->create( array( 'post_type' => 'page' ) );
		$new = self::factory()->post->create( array( 'post_type' => 'page' ) );

		foreach ( array( $old, $new ) as $page ) {
			update_post_meta( $page, '_vp_post_type_mapped', 'portfolio' );
			get_post_meta( $page, '_vp_post_type_mapped', true );
		}
		$wpdb->delete( $wpdb->postmeta, array( 'meta_key' => '_vp_post_type_mapped' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key
		update_option( 'vp_general', array( 'portfolio_archive_page' => $old ) );

		Visual_Portfolio_Archive_Mapping::save_archive_page_option( $new );
		$this->assertSame( '', get_post_meta( $old, '_vp_post_type_mapped', true ) );

		wp_cache_flush();
		$this->assertSame( 'portfolio', get_post_meta( $new, '_vp_post_type_mapped', true ) );
	}

	/**
	 * After the portfolio address changes, an old project link leads to the project,
	 * not to an attachment of the same name.
	 *
	 * @return void
	 */
	public function test_old_project_link_redirects_after_base_change() {
		global $wp_rewrite;

		$previous_rewrite = $wp_rewrite;
		$wp_rewrite       = new WP_Rewrite();
		$redirect         = static function ( $location ) {
			throw new RuntimeException( $location );
		};

		try {
			$archive = self::factory()->post->create(
				array(
					'post_type'   => 'page',
					'post_name'   => 'portfolio',
					'post_status' => 'publish',
				)
			);
			update_option(
				'vp_general',
				array(
					'register_portfolio_post_type' => 'on',
					'portfolio_archive_page'       => $archive,
				)
			);
			delete_option( 'portfolio_permalinks' );
			$this->set_permalink_structure( '/%postname%/' );

			$post_type = new Visual_Portfolio_Custom_Post_Type();
			$post_type->add_custom_post_type();
			$project = self::factory()->post->create(
				array(
					'post_type'   => 'portfolio',
					'post_name'   => 'linen',
					'post_status' => 'publish',
				)
			);
			self::factory()->attachment->create(
				array(
					'post_name'   => 'linen',
					'post_parent' => $archive,
				)
			);

			$mapping = new Visual_Portfolio_Archive_Mapping();
			$mapping->init();

			wp_update_post(
				array(
					'ID'        => $archive,
					'post_name' => 'work',
				)
			);
			$this->reset_static_cache();
			$mapping->init();
			$post_type->add_custom_post_type();
			flush_rewrite_rules( false );

			$this->assertSame( home_url( '/work/linen/' ), get_permalink( $project ) );

			add_filter( 'wp_redirect', $redirect );
			$this->go_to( home_url( '/portfolio/linen/' ) );

			try {
				$mapping->redirect_previous_portfolio_base();
				$this->fail( 'The old project link was not redirected.' );
			} catch ( RuntimeException $exception ) {
				$this->assertSame( get_permalink( $project ), $exception->getMessage() );
			}
		} finally {
			remove_filter( 'wp_redirect', $redirect );
			delete_option( 'vpf_portfolio_base' );
			delete_option( 'vpf_previous_portfolio_bases' );
			$wp_rewrite = $previous_rewrite;
		}
	}

	/**
	 * Stored portfolio bases and their project URL paths.
	 *
	 * @return array
	 */
	public function portfolio_bases() {
		return array(
			'legacy post name base'     => array( '/%postname%/', 'portfolio', true ),
			'post name without slashes' => array( '%postname%', 'portfolio', true ),
			'custom category base'      => array( 'work/%portfolio_category%', 'work/wildlife', false ),
			'default archive base'      => array( '%portfolio_page_slug%', 'portfolio', false ),
		);
	}

	/**
	 * An archive address answers 404 for a term that does not exist, and the
	 * archive page for one that does.
	 *
	 * @dataProvider term_addresses
	 * @param string $address - Requested path.
	 * @param bool   $found   - Whether the address exists.
	 * @return void
	 */
	public function test_term_address_answers_404_only_for_an_unknown_term( $address, $found ) {
		global $wp_rewrite;

		$previous_rewrite = $wp_rewrite;
		$wp_rewrite       = new WP_Rewrite();

		try {
			$archive = self::factory()->post->create(
				array(
					'post_type'   => 'page',
					'post_name'   => 'portfolio',
					'post_status' => 'publish',
				)
			);
			update_post_meta( $archive, '_vp_post_type_mapped', 'portfolio' );
			update_option(
				'vp_general',
				array(
					'register_portfolio_post_type' => 'on',
					'portfolio_archive_page'       => $archive,
				)
			);
			$this->set_permalink_structure( '/%postname%/' );

			$post_type = new Visual_Portfolio_Custom_Post_Type();
			$post_type->add_custom_post_type();
			$mapping = new Visual_Portfolio_Archive_Mapping();
			$mapping->init();

			self::factory()->term->create( array( 'taxonomy' => 'portfolio_category', 'slug' => 'wildlife' ) );
			self::factory()->term->create( array( 'taxonomy' => 'portfolio_category', 'slug' => 'nature' ) );
			self::factory()->term->create( array( 'taxonomy' => 'portfolio_tag', 'slug' => 'red' ) );
			flush_rewrite_rules( false );

			$this->go_to( home_url( $address ) );

			$this->assertSame( ! $found, is_404() );
			$this->assertSame( $found ? $archive : 0, (int) get_query_var( 'page_id' ) );
		} finally {
			$wp_rewrite = $previous_rewrite;
		}
	}

	/**
	 * Category and tag addresses, and whether they exist.
	 *
	 * @return array
	 */
	public function term_addresses() {
		return array(
			'empty category'           => array( '/portfolio-category/wildlife/', true ),
			'page of a category'       => array( '/portfolio-category/wildlife/page/2/', true ),
			'two categories'           => array( '/portfolio-category/wildlife,nature/', true ),
			'tag'                      => array( '/portfolio-tag/red/', true ),
			'unknown category'         => array( '/portfolio-category/x/', false ),
			'page of unknown category' => array( '/portfolio-category/x/page/2/', false ),
			'unknown tag'              => array( '/portfolio-tag/x/', false ),
			'page of unknown tag'      => array( '/portfolio-tag/x/page/2/', false ),
			'unknown tag on archive'   => array( '/portfolio/?portfolio_tag=x', false ),
		);
	}

	/**
	 * A category or tag address shows the archive page to whoever may read it.
	 *
	 * @dataProvider archive_page_readers
	 * @param string $status - Status of the archive page.
	 * @param string $role   - Role of the user, empty for a visitor.
	 * @param bool   $shown  - Whether the page is shown.
	 * @param bool   $is_own - Whether the user is the author of the page.
	 * @return void
	 */
	public function test_term_address_shows_the_archive_page_to_its_readers( $status, $role, $shown, $is_own = false ) {
		global $wp_rewrite;

		$previous_rewrite = $wp_rewrite;
		$wp_rewrite       = new WP_Rewrite();

		try {
			$archive = self::factory()->post->create(
				array(
					'post_type'   => 'page',
					'post_name'   => 'portfolio',
					'post_status' => $status,
					'post_date'   => 'future' === $status ? gmdate( 'Y-m-d H:i:s', time() + YEAR_IN_SECONDS ) : '2020-01-01 00:00:00',
				)
			);
			update_post_meta( $archive, '_vp_post_type_mapped', 'portfolio' );
			update_option(
				'vp_general',
				array(
					'register_portfolio_post_type' => 'on',
					'portfolio_archive_page'       => $archive,
				)
			);
			$this->set_permalink_structure( '/%postname%/' );

			$post_type = new Visual_Portfolio_Custom_Post_Type();
			$post_type->add_custom_post_type();
			$mapping = new Visual_Portfolio_Archive_Mapping();
			$mapping->init();

			self::factory()->term->create( array( 'taxonomy' => 'portfolio_category', 'slug' => 'wildlife' ) );
			self::factory()->term->create( array( 'taxonomy' => 'portfolio_tag', 'slug' => 'red' ) );
			flush_rewrite_rules( false );

			wp_set_current_user( $role ? self::factory()->user->create( array( 'role' => $role ) ) : 0 );

			if ( $is_own ) {
				wp_update_post(
					array(
						'ID'          => $archive,
						'post_author' => get_current_user_id(),
					)
				);
			}

			foreach ( array( '/portfolio-category/wildlife/', '/portfolio-tag/red/', '/portfolio-tag/red/page/2/' ) as $address ) {
				$this->go_to( home_url( $address ) );

				$this->assertSame( $shown ? array( $archive ) : array(), wp_list_pluck( $GLOBALS['wp_query']->posts, 'ID' ), $address );
			}
		} finally {
			$wp_rewrite = $previous_rewrite;
		}
	}

	/**
	 * Statuses of the archive page, and who may read it.
	 *
	 * @return array
	 */
	public function archive_page_readers() {
		return array(
			'published, visitor'  => array( 'publish', '', true ),
			'draft, visitor'      => array( 'draft', '', false ),
			'pending, visitor'    => array( 'pending', '', false ),
			'private, visitor'    => array( 'private', '', false ),
			'scheduled, visitor'  => array( 'future', '', false ),
			'private, subscriber' => array( 'private', 'subscriber', false ),
			'draft, editor'       => array( 'draft', 'editor', true ),
			'private, editor'     => array( 'private', 'editor', true ),
			'draft, its author who can no longer edit' => array( 'draft', 'subscriber', false, true ),
		);
	}

	/**
	 * SEO plugins print the canonical URL as a string, so an address whose term
	 * does not exist keeps the URL and the title they already have.
	 *
	 * @dataProvider unknown_term_queries
	 * @param array $query - Query of the request.
	 * @return void
	 */
	public function test_unknown_term_keeps_the_canonical_url_and_title( $query ) {
		global $wp_query;

		$wp_query->query = $query;

		$this->assertSame( 'https://example.org/item/', Visual_Portfolio_Archive_Mapping::get_canonical( 'https://example.org/item/' ) );
		$this->assertNull( Visual_Portfolio_Archive_Mapping::get_current_term_title() );
	}

	/**
	 * Queries that name a term that does not exist.
	 *
	 * @return array
	 */
	public function unknown_term_queries() {
		return array(
			'category'                => array( array( 'portfolio_category' => 'x' ) ),
			'tag'                     => array( array( 'portfolio_tag' => 'x' ) ),
			'item without a category' => array(
				array(
					'post_type'          => 'portfolio',
					'name'               => 'item',
					'portfolio_category' => 'no-portfolio_category',
				),
			),
		);
	}

	/**
	 * Saving a portfolio base must preserve static paths and repair a post name base.
	 *
	 * @dataProvider saved_portfolio_bases
	 * @param string $base     - Submitted portfolio base.
	 * @param string $expected - Expected stored base.
	 * @return void
	 */
	public function test_saving_portfolio_base( $base, $expected ) {
		update_option( 'permalink_structure', '/%postname%/' );
		set_current_screen( 'options-permalink' );
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
		$_POST = array(
			'permalink_structure'           => '/%postname%/',
			'vp-permalinks-nonce'           => wp_create_nonce( 'vp-permalinks' ),
			'vp_category_slug'              => 'portfolio-category',
			'vp_tag_slug'                   => 'portfolio-tag',
			'portfolio_permalink'           => 'custom',
			'portfolio_permalink_structure' => $base,
		);

		$mapping = new Visual_Portfolio_Archive_Mapping();
		try {
			$mapping->permalink_settings_save();
			$this->assertSame( $expected, get_option( 'portfolio_permalinks' )['portfolio_base'] );
		} finally {
			set_current_screen( 'front' );
		}
	}

	/**
	 * Bases accepted by the permalink form.
	 *
	 * @return array
	 */
	public function saved_portfolio_bases() {
		return array(
			'post name base' => array( '/%postname%/', '%portfolio_page_slug%' ),
			'static base'    => array( 'work', '/work' ),
			'archive base'   => array( '%portfolio_page_slug%/', '/%portfolio_page_slug%/' ),
			'category base'  => array( '/%portfolio_category%/', '/%portfolio_page_slug%/%portfolio_category%/' ),
			'leading space'  => array( ' work/%portfolio_category%/', '/work/%portfolio_category%/' ),
			'http URL base'  => array( 'http://example.com/%portfolio_category%/', '/example.com/%portfolio_category%/' ),
		);
	}

	/**
	 * Test that get_portfolio_slug returns default value when no archive page is set.
	 */
	public function test_get_portfolio_slug_returns_default_when_no_archive() {
		// Ensure no archive page is set.
		update_option( 'vp_general', array( 'portfolio_archive_page' => '' ) );

		// Reset cache by using a fresh process simulation.
		$this->reset_static_cache();

		$slug = Visual_Portfolio_Archive_Mapping::get_portfolio_slug();

		$this->assertEquals( 'portfolio', $slug, 'Should return default slug when no archive page is set' );
	}

	/**
	 * Test that get_portfolio_slug returns page slug when archive page is set.
	 */
	public function test_get_portfolio_slug_returns_page_slug() {
		// Create a test archive page.
		$this->archive_page_id = $this->factory->post->create(
			array(
				'post_type'   => 'page',
				'post_title'  => 'My Portfolio',
				'post_name'   => 'my-portfolio',
				'post_status' => 'publish',
			)
		);

		// Set it as archive page in options.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => $this->archive_page_id )
		);

		$slug = Visual_Portfolio_Archive_Mapping::get_portfolio_slug();

		$this->assertEquals( 'my-portfolio', $slug, 'Should return the page slug when archive page is set' );
	}

	/**
	 * Test that get_portfolio_slug returns default when archive page ID points to non-existent post.
	 */
	public function test_get_portfolio_slug_returns_default_for_nonexistent_post() {
		// Set a non-existent post ID as archive page.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => 999999 )
		);

		$slug = Visual_Portfolio_Archive_Mapping::get_portfolio_slug();

		$this->assertEquals( 'portfolio', $slug, 'Should return default slug when archive page does not exist' );
	}

	/**
	 * Test that get_portfolio_label returns default value when no archive page is set.
	 */
	public function test_get_portfolio_label_returns_default_when_no_archive() {
		// Ensure no archive page is set.
		update_option( 'vp_general', array( 'portfolio_archive_page' => '' ) );

		$label = Visual_Portfolio_Archive_Mapping::get_portfolio_label();

		$this->assertEquals( 'Portfolio', $label, 'Should return default label when no archive page is set' );
	}

	/**
	 * Test that get_portfolio_label returns page title when archive page is set.
	 */
	public function test_get_portfolio_label_returns_page_title() {
		// Create a test archive page.
		$this->archive_page_id = $this->factory->post->create(
			array(
				'post_type'   => 'page',
				'post_title'  => 'My Custom Portfolio',
				'post_name'   => 'my-custom-portfolio',
				'post_status' => 'publish',
			)
		);

		// Set it as archive page in options.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => $this->archive_page_id )
		);

		$label = Visual_Portfolio_Archive_Mapping::get_portfolio_label();

		$this->assertEquals( 'My Custom Portfolio', $label, 'Should return the page title when archive page is set' );
	}

	/**
	 * Test that get_portfolio_label returns default when archive page ID points to non-existent post.
	 */
	public function test_get_portfolio_label_returns_default_for_nonexistent_post() {
		// Set a non-existent post ID as archive page.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => 999999 )
		);

		$label = Visual_Portfolio_Archive_Mapping::get_portfolio_label();

		$this->assertEquals( 'Portfolio', $label, 'Should return default label when archive page does not exist' );
	}

	/**
	 * Test that static caching works - subsequent calls return cached value.
	 *
	 * Note: Due to PHP's static variable behavior, this test verifies that
	 * the method can be called multiple times without errors and returns
	 * consistent results within the same request.
	 */
	public function test_get_portfolio_slug_caching_consistency() {
		// Create a test archive page.
		$this->archive_page_id = $this->factory->post->create(
			array(
				'post_type'   => 'page',
				'post_title'  => 'Cached Portfolio',
				'post_name'   => 'cached-portfolio',
				'post_status' => 'publish',
			)
		);

		// Set it as archive page in options.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => $this->archive_page_id )
		);

		// Call multiple times.
		$slug1 = Visual_Portfolio_Archive_Mapping::get_portfolio_slug();
		$slug2 = Visual_Portfolio_Archive_Mapping::get_portfolio_slug();
		$slug3 = Visual_Portfolio_Archive_Mapping::get_portfolio_slug();

		// All calls should return the same value.
		$this->assertEquals( $slug1, $slug2, 'Subsequent calls should return same value' );
		$this->assertEquals( $slug2, $slug3, 'Subsequent calls should return same value' );
		$this->assertEquals( 'cached-portfolio', $slug1, 'Should return correct slug' );
	}

	/**
	 * Test that static caching works for label - subsequent calls return cached value.
	 */
	public function test_get_portfolio_label_caching_consistency() {
		// Create a test archive page.
		$this->archive_page_id = $this->factory->post->create(
			array(
				'post_type'   => 'page',
				'post_title'  => 'Cached Portfolio Label',
				'post_name'   => 'cached-portfolio-label',
				'post_status' => 'publish',
			)
		);

		// Set it as archive page in options.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => $this->archive_page_id )
		);

		// Call multiple times.
		$label1 = Visual_Portfolio_Archive_Mapping::get_portfolio_label();
		$label2 = Visual_Portfolio_Archive_Mapping::get_portfolio_label();
		$label3 = Visual_Portfolio_Archive_Mapping::get_portfolio_label();

		// All calls should return the same value.
		$this->assertEquals( $label1, $label2, 'Subsequent calls should return same value' );
		$this->assertEquals( $label2, $label3, 'Subsequent calls should return same value' );
		$this->assertEquals( 'Cached Portfolio Label', $label1, 'Should return correct label' );
	}

	/**
	 * Test that get_portfolio_slug handles empty post_name gracefully.
	 *
	 * Note: WordPress auto-generates post_name from title, so we need to
	 * directly update the database to simulate this edge case.
	 */
	public function test_get_portfolio_slug_handles_empty_post_name() {
		global $wpdb;

		// Create a test archive page.
		$this->archive_page_id = $this->factory->post->create(
			array(
				'post_type'   => 'page',
				'post_title'  => 'Empty Slug Page',
				'post_status' => 'publish',
			)
		);

		// Directly update the database to set empty post_name (WordPress normally auto-generates it).
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$wpdb->update(
			$wpdb->posts,
			array( 'post_name' => '' ),
			array( 'ID' => $this->archive_page_id )
		);
		clean_post_cache( $this->archive_page_id );

		// Set it as archive page in options.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => $this->archive_page_id )
		);

		$slug = Visual_Portfolio_Archive_Mapping::get_portfolio_slug();

		// Should return default because post_name is empty.
		$this->assertEquals( 'portfolio', $slug, 'Should return default slug when post_name is empty' );
	}

	/**
	 * Test that get_portfolio_label handles empty post_title gracefully.
	 */
	public function test_get_portfolio_label_handles_empty_post_title() {
		// Create a test archive page with empty title (edge case).
		$this->archive_page_id = $this->factory->post->create(
			array(
				'post_type'   => 'page',
				'post_title'  => '', // Empty title.
				'post_name'   => 'empty-title-page',
				'post_status' => 'publish',
			)
		);

		// Set it as archive page in options.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => $this->archive_page_id )
		);

		$label = Visual_Portfolio_Archive_Mapping::get_portfolio_label();

		// Should return default because post_title is empty.
		$this->assertEquals( 'Portfolio', $label, 'Should return default label when post_title is empty' );
	}

	/**
	 * Test performance - multiple rapid calls should not cause issues.
	 */
	public function test_multiple_rapid_calls_performance() {
		// Create a test archive page.
		$this->archive_page_id = $this->factory->post->create(
			array(
				'post_type'   => 'page',
				'post_title'  => 'Performance Test',
				'post_name'   => 'performance-test',
				'post_status' => 'publish',
			)
		);

		// Set it as archive page in options.
		update_option(
			'vp_general',
			array( 'portfolio_archive_page' => $this->archive_page_id )
		);

		// Call multiple times rapidly.
		for ( $i = 0; $i < 100; $i++ ) {
			Visual_Portfolio_Archive_Mapping::get_portfolio_slug();
			Visual_Portfolio_Archive_Mapping::get_portfolio_label();
		}

		// If we get here without timeout or errors, caching is working.
		$this->assertTrue( true, 'Multiple rapid calls should complete without issues' );
	}
}
