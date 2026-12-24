<?php
/**
 * Tests for Visual_Portfolio_Custom_Post_Type role sync.
 *
 * @package Visual Portfolio
 */

/**
 * Test case for portfolio role synchronization.
 */
class Test_Visual_Portfolio_Custom_Post_Type extends WP_UnitTestCase {
	/**
	 * Reset custom roles and capabilities before each test.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		Visual_Portfolio_Custom_Post_Type::remove_roles_and_caps();
	}

	/**
	 * Reset custom roles and capabilities after each test.
	 *
	 * @return void
	 */
	public function tear_down() {
		Visual_Portfolio_Custom_Post_Type::remove_roles_and_caps();

		parent::tear_down();
	}

	/**
	 * Test custom roles and capabilities are synced.
	 *
	 * @return void
	 */
	public function test_sync_roles_and_caps_adds_expected_roles_and_capabilities() {
		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );

		$portfolio_manager = get_role( 'portfolio_manager' );
		$portfolio_author  = get_role( 'portfolio_author' );
		$administrator     = get_role( 'administrator' );
		$editor            = get_role( 'editor' );

		$this->assertNotNull( $portfolio_manager );
		$this->assertNotNull( $portfolio_author );
		$this->assertTrue( $portfolio_manager->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( $portfolio_manager->has_cap( 'edit_vp_lists' ) );
		$this->assertTrue( $portfolio_author->has_cap( 'edit_portfolios' ) );
		$this->assertFalse( $portfolio_author->has_cap( 'edit_vp_lists' ) );
		$this->assertTrue( $administrator->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( $administrator->has_cap( 'edit_vp_lists' ) );
		$this->assertTrue( $editor->has_cap( 'edit_portfolios' ) );
		$this->assertFalse( $editor->has_cap( 'edit_vp_lists' ) );
	}

	/**
	 * An update keeps the rights a site owner took from a role, and an administrator never loses the menu.
	 *
	 * @return void
	 */
	public function test_a_later_sync_only_heals_the_administrator() {
		$has = static function ( $cap ) {
			return array_map(
				static function ( $role ) use ( $cap ) {
					return get_role( $role )->has_cap( $cap );
				},
				array( 'administrator', 'editor', 'portfolio_manager' )
			);
		};

		update_option( 'visual_portfolio_updated_caps', 'Plugin: 3.0.0 WP: 6.8 Portfolio: 1 Pro: 0' );
		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps();
		$this->assertSame( array( true, true, true ), $has( 'edit_portfolios' ), 'the first sync of this version reaches every role' );
		$stamp = get_option( 'visual_portfolio_updated_caps' );
		$this->assertStringNotContainsString( VISUAL_PORTFOLIO_VERSION, $stamp, 'the next update does not grant again' );

		foreach ( array( 'administrator', 'editor', 'portfolio_manager' ) as $role ) {
			get_role( $role )->remove_cap( 'edit_portfolios' );
		}
		get_role( 'administrator' )->remove_cap( 'edit_vp_lists' );
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
		$this->assertFalse( current_user_can( 'edit_vp_lists' ) );

		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps();
		$this->assertSame( array( true, false, false ), $has( 'edit_portfolios' ) );
		$this->assertTrue( current_user_can( 'edit_vp_lists' ), 'on the same page load' );

		// Deactivation empties the stamp, so activation grants again.
		update_option( 'visual_portfolio_updated_caps', '' );
		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps();
		$this->assertSame( array( true, true, true ), $has( 'edit_portfolios' ) );
	}

	/**
	 * A right set to denied in a role editor stays denied, also when every role gets its rights.
	 *
	 * @return void
	 */
	public function test_a_full_sync_keeps_denied_rights() {
		get_role( 'editor' )->add_cap( 'edit_portfolios', false );
		update_option( 'visual_portfolio_updated_caps', '' );

		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps();

		$rights = get_role( 'editor' )->capabilities;
		get_role( 'editor' )->remove_cap( 'edit_portfolios' );

		$this->assertFalse( $rights['edit_portfolios'] );
		$this->assertTrue( $rights['edit_portfolio'] );
	}

	/**
	 * Settings saved for the first time keep the rights a site owner took away: the post type was on by default.
	 *
	 * @return void
	 */
	public function test_first_saved_settings_keep_the_rights_of_roles() {
		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );
		get_role( 'editor' )->remove_cap( 'delete_others_portfolios' );

		Visual_Portfolio_Custom_Post_Type::sync_roles_after_settings_update(
			array( 'portfolio_archive_page' => 1 ),
			array( 'register_portfolio_post_type' => 'on' )
		);

		$this->assertFalse( get_role( 'editor' )->has_cap( 'delete_others_portfolios' ) );
	}

	/**
	 * A site that removed the Author role still has the menu for an administrator.
	 *
	 * @return void
	 */
	public function test_an_administrator_needs_no_author_role() {
		$author = get_role( 'author' )->capabilities;
		remove_role( 'author' );
		get_role( 'administrator' )->remove_cap( 'edit_portfolios' );
		update_option( 'visual_portfolio_updated_caps', '' );

		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps();
		add_role( 'author', 'Author', $author );

		$this->assertTrue( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );
	}

	/**
	 * Portfolio roles manage the portfolio categories and tags.
	 *
	 * @return void
	 */
	public function test_portfolio_roles_manage_portfolio_terms() {
		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );

		$registered = ! taxonomy_exists( 'portfolio_category' );

		if ( $registered ) {
			update_option( 'vp_general', array( 'register_portfolio_post_type' => 'on' ) );
			( new Visual_Portfolio_Custom_Post_Type() )->add_custom_post_type();
		}

		foreach ( array( 'portfolio_manager', 'portfolio_author' ) as $role ) {
			wp_set_current_user( self::factory()->user->create( array( 'role' => $role ) ) );

			$this->assertFalse( current_user_can( 'manage_categories' ), $role );

			foreach ( array( 'portfolio_category', 'portfolio_tag' ) as $taxonomy ) {
				$caps = get_taxonomy( $taxonomy )->cap;

				$this->assertTrue( current_user_can( $caps->manage_terms ), $role . ' ' . $taxonomy );
				$this->assertTrue( current_user_can( $caps->assign_terms ), $role . ' ' . $taxonomy );
			}
		}

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$this->assertFalse( current_user_can( get_taxonomy( 'portfolio_category' )->cap->manage_terms ) );

		if ( $registered ) {
			unregister_taxonomy( 'portfolio_category' );
			unregister_taxonomy( 'portfolio_tag' );
			unregister_post_type( 'portfolio' );
		}
	}

	/**
	 * Test disabling portfolio post type keeps manager role for Saved Layouts.
	 *
	 * @return void
	 */
	public function test_sync_roles_after_settings_update_removes_custom_roles_and_capabilities() {
		if ( visual_portfolio()->is_pro() ) {
			$this->markTestSkipped( 'Pro keeps the portfolio capabilities for its own post types.' );
		}

		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );
		Visual_Portfolio_Custom_Post_Type::sync_roles_after_settings_update(
			array(
				'register_portfolio_post_type' => true,
			),
			array(
				'register_portfolio_post_type' => false,
			)
		);

		$portfolio_manager = get_role( 'portfolio_manager' );

		$this->assertNotNull( $portfolio_manager );
		$this->assertNull( get_role( 'portfolio_author' ) );
		$this->assertFalse( $portfolio_manager->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( $portfolio_manager->has_cap( 'edit_vp_lists' ) );
		$this->assertFalse( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( get_role( 'administrator' )->has_cap( 'edit_vp_lists' ) );
		$this->assertFalse( get_role( 'editor' )->has_cap( 'edit_portfolios' ) );
		$this->assertFalse( Visual_Portfolio_Custom_Post_Type::has_custom_roles_or_caps() );
	}

	/**
	 * With Pro active, disabling the portfolio post type keeps the
	 * administrator's and editor's portfolio capabilities.
	 *
	 * @return void
	 */
	public function test_sync_roles_after_settings_update_keeps_portfolio_capabilities_with_pro() {
		if ( ! visual_portfolio()->is_pro() ) {
			$this->markTestSkipped( 'Runs with Pro active.' );
		}

		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );
		Visual_Portfolio_Custom_Post_Type::sync_roles_after_settings_update(
			array(
				'register_portfolio_post_type' => true,
			),
			array(
				'register_portfolio_post_type' => false,
			)
		);

		$this->assertTrue( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( get_role( 'editor' )->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( get_role( 'administrator' )->has_cap( 'edit_vp_lists' ) );
	}

	/**
	 * Pro's Social Items and Proofing use the portfolio capabilities, so with the
	 * Portfolio post type off the administrator keeps them while Pro is active
	 * and loses them on the first sync after Pro is gone.
	 *
	 * @return void
	 */
	public function test_sync_roles_without_portfolio_keeps_portfolio_capabilities_while_pro_is_active() {
		$sync = new ReflectionMethod( 'Visual_Portfolio_Custom_Post_Type', 'sync_roles_without_portfolio_post_type' );
		$sync->setAccessible( true );

		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );
		$sync->invoke( null, true, true );

		$this->assertTrue( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( get_role( 'editor' )->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( get_role( 'portfolio_manager' )->has_cap( 'edit_portfolios' ) );
		$this->assertNotNull( get_role( 'portfolio_author' ) );

		$sync->invoke( null, false, false );

		$this->assertFalse( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );
		$this->assertFalse( get_role( 'editor' )->has_cap( 'edit_portfolios' ) );
		$this->assertNull( get_role( 'portfolio_author' ) );
		$this->assertTrue( get_role( 'administrator' )->has_cap( 'edit_vp_lists' ) );
	}

	/**
	 * Pro activated on a site that had the Portfolio post type off restores the
	 * administrator's and editor's portfolio capabilities.
	 *
	 * @return void
	 */
	public function test_sync_roles_without_portfolio_restores_portfolio_capabilities_when_pro_is_activated() {
		$sync = new ReflectionMethod( 'Visual_Portfolio_Custom_Post_Type', 'sync_roles_without_portfolio_post_type' );
		$sync->setAccessible( true );

		$sync->invoke( null, true, false );
		$this->assertFalse( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );

		$sync->invoke( null, false, true );

		$this->assertTrue( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );
		$this->assertTrue( get_role( 'editor' )->has_cap( 'edit_portfolios' ) );
		$this->assertFalse( get_role( 'editor' )->has_cap( 'edit_vp_lists' ) );
	}

	/**
	 * Test full cleanup removes Saved Layouts capabilities too.
	 *
	 * @return void
	 */
	public function test_remove_roles_and_caps_removes_all_plugin_capabilities() {
		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );
		Visual_Portfolio_Custom_Post_Type::remove_roles_and_caps();

		$this->assertNull( get_role( 'portfolio_manager' ) );
		$this->assertNull( get_role( 'portfolio_author' ) );
		$this->assertFalse( get_role( 'administrator' )->has_cap( 'edit_portfolios' ) );
		$this->assertFalse( get_role( 'administrator' )->has_cap( 'edit_vp_lists' ) );
	}

	/**
	 * Deleting the standalone copy preserves the roles and caps used by Pro.
	 *
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 * @return void
	 */
	public function test_uninstall_preserves_roles_and_caps_when_pro_is_loaded() {
		if ( ! defined( 'VISUAL_PORTFOLIO_PRO' ) ) {
			define( 'VISUAL_PORTFOLIO_PRO', true );
		}

		Visual_Portfolio_Custom_Post_Type::sync_roles_and_caps( true );

		define( 'WP_UNINSTALL_PLUGIN', 'visual-portfolio/class-visual-portfolio.php' );
		require dirname( __DIR__, 3 ) . '/uninstall.php';

		$this->assertTrue( get_role( 'editor' )->has_cap( 'edit_portfolios' ) );
		$this->assertNotNull( get_role( 'portfolio_manager' ) );
		$this->assertNotNull( get_role( 'portfolio_author' ) );
	}
}
