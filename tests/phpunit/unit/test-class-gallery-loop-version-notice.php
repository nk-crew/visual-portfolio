<?php
/**
 * Tests for the Gallery Loop compatibility notice.
 *
 * @package visual-portfolio
 */

/**
 * Gallery Loop compatibility notice test case.
 */
class Test_Visual_Portfolio_Gallery_Loop_Version_Notice extends WP_UnitTestCase {
	/**
	 * The warning is dismissible where an editor can act on it.
	 */
	public function test_notice_is_scoped_to_unsupported_wordpress_and_relevant_screens() {
		global $plugin_page, $post, $wp_version;

		$original_page    = $plugin_page;
		$original_post    = $post;
		$original_version = $wp_version;
		$editor           = self::factory()->user->create( array( 'role' => 'editor' ) );
		$subscriber       = self::factory()->user->create( array( 'role' => 'subscriber' ) );
		$loop_page        = self::factory()->post->create_and_get(
			array(
				'post_type'    => 'page',
				'post_content' => '<!-- wp:visual-portfolio/loop /-->',
			)
		);

		try {
			$wp_version = '7.0';
			wp_set_current_user( $editor );
			set_current_screen( 'page' );
			get_current_screen()->is_block_editor( false );

			$post = self::factory()->post->create_and_get( array( 'post_type' => 'page' ) );
			$this->assertSame( '', $this->get_notice() );

			$post = $loop_page;
			$this->assertStringContainsString( 'Gallery Loop blocks require WordPress 7.1 or later.', $this->get_notice() );
			$this->assertStringContainsString( 'is-dismissible', $this->get_notice() );

			get_current_screen()->is_block_editor( true );
			$this->assertSame( '', $this->get_notice() );
			$this->assertStringContainsString( 'createWarningNotice("Gallery Loop blocks require WordPress 7.1 or later."', $this->get_editor_notice() );

			wp_set_current_user( $subscriber );
			$this->assertSame( '', $this->get_editor_notice() );
			$this->assertSame( '', $this->get_notice() );

			wp_set_current_user( $editor );
			$wp_version = '7.1';
			$this->assertSame( '', $this->get_editor_notice() );

			$wp_version = '6.6';
			$post       = self::factory()->post->create_and_get( array( 'post_type' => 'page' ) );
			$this->assertSame( '', $this->get_editor_notice() );

			set_current_screen( 'toplevel_page_visual-portfolio-settings' );
			$plugin_page = 'visual-portfolio-settings';
			$this->assertStringContainsString( 'Gallery Loop blocks require WordPress 7.1 or later.', $this->get_notice() );

			$wp_version = '7.1';
			$this->assertSame( '', $this->get_notice() );
		} finally {
			$plugin_page = $original_page;
			$post        = $original_post;
			$wp_version  = $original_version;
			set_current_screen( 'front' );
		}
	}

	/**
	 * Return the inline notices added while WordPress loads the editor.
	 *
	 * @return string
	 */
	private function get_editor_notice() {
		$scripts = wp_scripts();
		$before  = $scripts->get_data( 'wp-notices', 'after' ) ?: array();
		do_action( 'enqueue_block_editor_assets' );
		$after = $scripts->get_data( 'wp-notices', 'after' ) ?: array();
		return implode( "\n", array_slice( $after, count( $before ) ) );
	}

	/**
	 * Return the notice on the current screen.
	 *
	 * @return string
	 */
	private function get_notice() {
		$admin = ( new ReflectionClass( 'Visual_Portfolio_Admin' ) )->newInstanceWithoutConstructor();

		ob_start();
		$admin->show_loop_version_notice();
		return ob_get_clean();
	}
}
