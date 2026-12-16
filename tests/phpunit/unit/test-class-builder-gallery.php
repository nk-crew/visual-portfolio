<?php
/**
 * Saved Layout choices in page builders.
 *
 * @package Visual Portfolio
 */

/**
 * Class BuilderGallery
 */
class BuilderGallery extends WP_UnitTestCase {
	/**
	 * Page authors can select published layouts without permission to edit them.
	 */
	public function test_published_choices_respect_layout_permissions() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true, 'show_ui' => true ) );
		}

		$author = self::factory()->user->create( array( 'role' => 'administrator' ) );
		$args   = array(
			'post_type'   => 'vp_lists',
			'post_author' => $author,
			'post_title'  => 'Summer portraits',
		);
		$id     = self::factory()->post->create( $args );
		self::factory()->post->create( $args + array( 'post_status' => 'draft' ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );
		$rest    = new Visual_Portfolio_Rest();
		$choices = $rest->get_layouts()->get_data()['response'];
		$this->assertSame( array( $id ), wp_list_pluck( $choices, 'id' ) );
		$this->assertSame( '', $choices[0]['edit_url'] );

		wp_set_current_user( $author );
		$choices = $rest->get_layouts()->get_data()['response'];
		$this->assertSame( admin_url( 'post.php?post=' . $id . '&action=edit' ), $choices[0]['edit_url'] );
	}
}
