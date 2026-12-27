<?php
/**
 * Tests for the `check_gallery` REST route of Visual_Portfolio_Rest
 *
 * @package Visual Portfolio
 */

/**
 * Gallery status REST endpoint test case.
 */
class ClassRestCheckGallery extends WP_UnitTestCase {
	/**
	 * Route the editor asks about a gallery.
	 */
	const ROUTE = '/visual-portfolio/v1/check_gallery';

	/**
	 * Start a REST server for every test.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		// The test case unregisters post types the plugin registers on `init`.
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type(
				'vp_lists',
				array(
					'map_meta_cap' => true,
					'show_ui'      => true,
				)
			);
		}

		global $wp_rest_server;

		$wp_rest_server = new WP_REST_Server();

		do_action( 'rest_api_init', $wp_rest_server );
	}

	/**
	 * Drop the REST server and the user.
	 *
	 * @return void
	 */
	public function tear_down() {
		global $wp_rest_server;

		$wp_rest_server = null;

		wp_set_current_user( 0 );

		parent::tear_down();
	}

	/**
	 * Ask the route as a new user of a role.
	 *
	 * @param string $role - user role.
	 * @param array  $body - request body.
	 *
	 * @return WP_REST_Response
	 */
	private function dispatch( $role, $body ) {
		wp_set_current_user( self::factory()->user->create( array( 'role' => $role ) ) );

		$request = new WP_REST_Request( 'POST', self::ROUTE );
		$request->set_header( 'Content-Type', 'application/json' );
		$request->set_body( (string) wp_json_encode( $body ) );

		return rest_get_server()->dispatch( $request );
	}

	/**
	 * An image that is gone and one the user may not read are told apart.
	 *
	 * @return void
	 */
	public function test_tells_missing_images_from_hidden_ones() {
		$private = self::factory()->post->create( array( 'post_status' => 'private' ) );
		$image   = array( 'post_mime_type' => 'image/jpeg' );
		$public  = self::factory()->attachment->create_object( $image + array( 'file' => 'public.jpg' ) );
		$hidden  = self::factory()->attachment->create_object(
			$image + array(
				'file'        => 'hidden.jpg',
				'post_parent' => $private,
			)
		);
		$deleted = self::factory()->attachment->create_object( $image + array( 'file' => 'deleted.jpg' ) );

		wp_delete_attachment( $deleted, true );

		// On a site the gallery was copied to, an id may be of something else.
		$post = self::factory()->post->create();
		$body = array( 'images' => array( $public, $hidden, $deleted, $post ) );
		$data = $this->dispatch( 'author', $body )->get_data()['response'];

		$this->assertSame( array( $deleted, $post ), $data['missing'] );
		$this->assertSame( array( $hidden ), $data['hidden'] );
		$this->assertSame( array(), $this->dispatch( 'administrator', $body )->get_data()['response']['hidden'] );
	}

	/**
	 * A source is there when the site registers it one way or the other.
	 *
	 * @return void
	 */
	public function test_knows_the_sources_of_the_site() {
		$check = function ( $source ) {
			return $this->dispatch( 'author', array( 'source' => $source ) )->get_data()['response']['source'];
		};

		$this->assertTrue( $check( 'images' ) );
		$this->assertTrue( $check( 'posts' ) );
		$this->assertFalse( $check( 'acme/feed' ) );

		remove_all_filters( 'vpf_rest_loop_items_source_configs' );
		$this->assertFalse( $check( 'taxonomies' ), 'The picker names it without Pro.' );

		add_filter(
			'vpf_rest_loop_items_source_configs',
			static function ( $configs ) {
				$configs['acme/feed']  = array();
				$configs['taxonomies'] = array();

				return $configs;
			}
		);

		$this->assertTrue( $check( 'acme/feed' ) );
		$this->assertTrue( $check( 'taxonomies' ) );
	}

	/**
	 * The status of a Saved Layout is told to everyone who edits content, its
	 * title only to those who may read it.
	 *
	 * @return void
	 */
	public function test_tells_the_status_of_a_saved_layout() {
		$layout = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_status' => 'draft',
				'post_title'  => 'Secret & grid',
			)
		);
		$check  = function ( $role, $id ) {
			return $this->dispatch( $role, array( 'layout' => $id ) )->get_data()['response']['layout'];
		};

		$seen = $check( 'administrator', $layout );

		$this->assertSame( 'draft', $seen['status'] );
		$this->assertSame( 'Secret & grid', $seen['title'] );
		$this->assertNotSame( '', $seen['editUrl'] );

		$this->assertSame(
			array(
				'status'  => 'draft',
				'title'   => '',
				'editUrl' => '',
			),
			$check( 'author', $layout )
		);

		wp_delete_post( $layout, true );

		$this->assertSame( 'missing', $check( 'author', $layout )['status'] );
	}

	/**
	 * A user who cannot edit content is refused.
	 *
	 * @return void
	 */
	public function test_refuses_a_subscriber() {
		$this->assertSame( 403, $this->dispatch( 'subscriber', array() )->get_status() );
	}
}
