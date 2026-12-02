<?php
/**
 * Tests for the visibility of legacy Saved Layouts.
 *
 * @package visual-portfolio
 */

/**
 * Legacy layout visibility test case.
 */
class Test_Visual_Portfolio_Legacy_Saved_Layout_Visibility extends WP_UnitTestCase {
	/**
	 * The shortcode and block hide unpublished galleries from visitors.
	 */
	public function test_unpublished_layouts_render_only_for_editors() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		$item = self::factory()->post->create( array( 'post_title' => 'Legacy gallery project' ) );

		$layout = self::factory()->post->create(
			array(
				'post_type'  => 'vp_lists',
				'meta_input' => array(
					'vp_content_source' => 'post-based',
					'vp_posts_source'   => 'ids',
					'vp_posts_ids'      => array( $item ),
				),
			)
		);

		$shortcode = '[visual_portfolio id="' . $layout . '"]';
		$block     = '<!-- wp:visual-portfolio/saved {"id":"' . $layout . '"} /-->';

		wp_set_current_user( 0 );
		$this->assertStringContainsString( 'Legacy gallery project', do_shortcode( $shortcode ) );
		$this->assertStringContainsString( 'Legacy gallery project', do_blocks( $block ) );

		wp_update_post( array( 'ID' => $layout, 'post_status' => 'draft' ) );
		$this->assertSame( '', do_shortcode( $shortcode ) );
		$this->assertSame( '', do_blocks( $block ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
		$this->assertStringContainsString( 'Legacy gallery project', do_shortcode( $shortcode ) );
		$this->assertStringContainsString( 'Legacy gallery project', do_blocks( $block ) );

		wp_trash_post( $layout );
		wp_set_current_user( 0 );
		$this->assertSame( '', do_shortcode( $shortcode ) );
		$this->assertSame( '', do_blocks( $block ) );
	}
}
