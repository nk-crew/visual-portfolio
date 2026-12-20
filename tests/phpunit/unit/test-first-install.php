<?php
/**
 * First request on a site without an installed version.
 *
 * @package Visual Portfolio
 */

class Test_Visual_Portfolio_First_Install extends WP_UnitTestCase {
	/**
	 * The placeholder must be generated before migrations record the version.
	 */
	public function test_first_install_generates_placeholder() {
		delete_option( 'vpf_db_version' );
		delete_option( 'vp_general' );
		$this->go_to( home_url( '/' ) );

		$this->assertSame( VISUAL_PORTFOLIO_VERSION, get_option( 'vpf_db_version' ) );
		$id = get_option( 'vp_general' )['no_image'];
		$this->assertSame( 'attachment', get_post_type( $id ) );
		$file = get_attached_file( $id );
		$this->assertSame( 'placeholder.png', basename( $file ) );
		$this->assertFileEquals( visual_portfolio()->plugin_path . '/assets/images/placeholder.png', $file );
		$sizes = wp_get_attachment_metadata( $id )['sizes'];
		$this->assertArrayHasKey( 'thumbnail', $sizes );
		$this->assertSame( array(), wp_get_missing_image_subsizes( $id ) );
		foreach ( $sizes as $size ) {
			$this->assertFileExists( dirname( $file ) . '/' . $size['file'] );
		}

		$this->go_to( home_url( '/' ) );
		$this->assertSame( $id, get_option( 'vp_general' )['no_image'] );
	}
}
