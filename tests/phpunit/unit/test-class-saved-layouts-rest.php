<?php
/**
 * Tests for the Saved Layouts library REST API.
 *
 * @package Visual Portfolio
 */

/**
 * Saved Layouts REST test case.
 */
class ClassSavedLayoutsRest extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Layout markup with one image.
	 *
	 * @param int $image - attachment id.
	 *
	 * @return string
	 */
	private function layout_content( $image ) {
		return sprintf(
			'<!-- wp:visual-portfolio/loop {"queryType":"images","imagesQuery":{"images":[{"id":%d},{"id":999999},{"imgUrl":"https://example.com/a.jpg"}]}} --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template {"layoutType":"justified"} --><!-- wp:visual-portfolio/item-title /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->',
			$image
		);
	}

	/**
	 * Every test needs the routes, the post type and an editor.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type(
				'vp_lists',
				array(
					'map_meta_cap' => true,
					'show_in_rest' => true,
				)
			);
		}

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );

		do_action( 'rest_api_init', rest_get_server() );
	}

	/**
	 * Dispatch a request.
	 *
	 * @param string $method - HTTP method.
	 * @param string $route - route.
	 * @param array  $params - parameters.
	 *
	 * @return WP_REST_Response
	 */
	private function request( $method, $route, $params = array() ) {
		$request = new WP_REST_Request( $method, $route );

		foreach ( $params as $key => $value ) {
			$request->set_param( $key, $value );
		}

		return rest_get_server()->dispatch( $request );
	}

	/**
	 * Core's route carries the kind, source, preview settings and usage.
	 */
	public function test_core_route_carries_library_field() {
		$image  = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => $this->layout_content( $image ),
			)
		);
		self::factory()->post->create( array( 'post_content' => '<!-- wp:visual-portfolio/saved {"id":"' . $layout . '"} /-->' ) );

		$field = $this->request( 'GET', '/wp/v2/vp_lists/' . $layout, array( 'context' => 'edit' ) )->get_data()['vpf_layout'];

		$this->assertSame( 'blocks', $field['kind'] );
		$this->assertSame( 'images', $field['source'] );
		$this->assertSame( 'justified', $field['preview']['type'] );
		$this->assertSame(
			array(
				'posts'  => 1,
				'synced' => 0,
			),
			$field['usage']
		);
		$this->assertSame( '[visual_portfolio id="' . $layout . '"]', $field['shortcode'] );
	}

	/**
	 * Rechecking usage reaches the next batch even without WP-Cron.
	 */
	public function test_usage_requests_advance_the_index() {
		$layout = self::factory()->post->create( array( 'post_type' => 'vp_lists' ) );
		$route  = '/visual-portfolio/v1/saved-layouts/' . $layout . '/usage';

		self::factory()->post->create_many(
			Visual_Portfolio_Saved_Layout_Usage::BATCH,
			array( 'post_content' => '[visual_portfolio id="99"]' )
		);
		$page = self::factory()->post->create( array( 'post_content' => '[visual_portfolio id="' . $layout . '"]' ) );
		delete_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::INSERTED_META );
		delete_option( Visual_Portfolio_Saved_Layout_Usage::INDEXED_OPTION );

		$this->assertFalse( $this->request( 'GET', $route )->get_data()['ready'] );
		$usage = $this->request( 'GET', $route )->get_data();
		$this->assertTrue( $usage['ready'] );
		$this->assertSame( array( $page ), wp_list_pluck( $usage['items'], 'id' ) );
	}

	/**
	 * A block-based layout offers no legacy settings to convert from.
	 */
	public function test_get_layout_has_no_legacy_settings_for_block_layouts() {
		$image  = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => $this->layout_content( $image ),
			)
		);

		$this->assertFalse( $this->request( 'GET', '/visual-portfolio/v1/get_layout', array( 'id' => $layout ) )->get_data()['response'] );
	}

	/**
	 * A copy carries the content and the layout meta under a new title.
	 */
	public function test_duplicate_copies_content_and_meta() {
		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_title'   => 'Weddings',
				'post_content' => '<!-- wp:visual-portfolio/saved-editor /-->',
			)
		);
		update_post_meta( $layout, 'vp_layout', 'masonry' );
		update_post_meta( $layout, Visual_Portfolio_Saved_Layouts::LOCK_META, true );

		$copy = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/' . $layout . '/duplicate' )->get_data()['id'];

		$this->assertSame( 'Weddings (copy)', get_post( $copy )->post_title );
		$this->assertSame( get_post( $layout )->post_content, get_post( $copy )->post_content );
		$this->assertSame( 'masonry', get_post_meta( $copy, 'vp_layout', true ) );
		$this->assertTrue( Visual_Portfolio_Saved_Layouts::is_locked( $copy ) );
	}

	/**
	 * An export imports back as new layouts, without images the site lacks.
	 */
	public function test_export_then_import_round_trip() {
		$image  = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_title'   => 'Exported',
				'post_content' => $this->layout_content( $image ),
			)
		);

		$file = $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/export', array( 'ids' => array( $layout ) ) )->get_data();

		$this->assertSame( 'visual-portfolio/saved-layouts', $file['type'] );
		$this->assertSame( 1, $file['version'] );

		$result = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => $file ) )->get_data();

		$this->assertCount( 1, $result['created'] );
		$this->assertSame( 1, $result['droppedImages'] );

		$imported = get_post( $result['created'][0] );
		$loop     = Visual_Portfolio_Saved_Layouts::find_block( parse_blocks( $imported->post_content ), 'visual-portfolio/loop' );

		$this->assertSame( 'Exported', $imported->post_title );
		$this->assertSame(
			array(
				array( 'id' => $image ),
				array( 'imgUrl' => 'https://example.com/a.jpg' ),
			),
			$loop['attrs']['imagesQuery']['images']
		);
	}

	/**
	 * An image whose id this site gives to another file is dropped on import,
	 * in a block layout and in a legacy one, while the same file stays.
	 */
	public function test_import_drops_another_file_under_the_same_id() {
		$image  = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_title'   => 'Exported',
				'post_content' => $this->layout_content( $image ),
			)
		);
		update_post_meta( $layout, 'vp_images', wp_json_encode( array( array( 'id' => $image ) ) ) );

		$file = $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/export', array( 'ids' => array( $layout ) ) )->get_data();
		$file = json_decode( wp_json_encode( $file ), true );

		$same = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => $file ) )->get_data();
		$this->assertSame( 1, $same['droppedImages'] );

		// The other site's attachment of that id holds another file.
		update_post_meta( $image, '_wp_attached_file', '2026/12/someone-else.png' );

		$other    = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => $file ) )->get_data();
		$imported = $other['created'][0];
		$loop     = Visual_Portfolio_Saved_Layouts::find_block( parse_blocks( get_post( $imported )->post_content ), 'visual-portfolio/loop' );

		$this->assertSame( 3, $other['droppedImages'] );
		$this->assertSame( array( array( 'imgUrl' => 'https://example.com/a.jpg' ) ), $loop['attrs']['imagesQuery']['images'] );
		$this->assertSame( array(), json_decode( get_post_meta( $imported, 'vp_images', true ), true ) );
	}

	/**
	 * A copy is published like its original, and a draft is copied as a draft.
	 */
	public function test_duplicate_keeps_a_draft_a_draft() {
		$published = self::factory()->post->create( array( 'post_type' => 'vp_lists' ) );
		$draft     = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_status' => 'draft',
			)
		);

		$published_copy = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/' . $published . '/duplicate' )->get_data()['id'];
		$draft_copy     = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/' . $draft . '/duplicate' )->get_data()['id'];

		$this->assertSame( 'publish', get_post_status( $published_copy ) );
		$this->assertSame( 'draft', get_post_status( $draft_copy ) );
	}

	/**
	 * A copy asks for the password of its original.
	 */
	public function test_duplicate_keeps_the_password() {
		$layout = self::factory()->post->create(
			array(
				'post_type'     => 'vp_lists',
				'post_password' => 'marker',
			)
		);

		$copy = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/' . $layout . '/duplicate' )->get_data()['id'];

		$this->assertSame( 'marker', get_post( $copy )->post_password );
	}

	/**
	 * Editors without the Saved Layout capabilities read published layouts to
	 * sync with, but not drafts, and the library field stays out of view.
	 */
	public function test_editors_read_published_layouts_for_sync() {
		// Saved Layouts have capabilities of their own, which editors lack.
		register_post_type(
			'vp_lists',
			array(
				'map_meta_cap'    => true,
				'show_in_rest'    => true,
				'capability_type' => 'vp_list',
			)
		);

		$image     = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
		$published = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_title'   => 'Published',
				'post_content' => $this->layout_content( $image ),
			)
		);
		$draft     = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'draft',
				'post_title'   => 'Draft',
				'post_author'  => self::factory()->user->create( array( 'role' => 'administrator' ) ),
				'post_content' => $this->layout_content( $image ),
			)
		);

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'editor' ) ) );

		$this->assertSame( 200, $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/' . $published . '/sync-source' )->get_status() );
		$this->assertSame( 403, $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/' . $draft . '/sync-source' )->get_status() );
		$this->assertSame( 404, $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/999999/sync-source' )->get_status() );

		// Trashing an unpublished layout does not open it.
		wp_trash_post( $draft );
		$this->assertSame( 403, $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/' . $draft . '/sync-source' )->get_status() );
		$this->assertSame(
			array( 'Published' ),
			wp_list_pluck( $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/choices' )->get_data(), 'title' )
		);

		wp_set_current_user( 0 );

		$this->assertArrayNotHasKey( 'vpf_layout', $this->request( 'GET', '/wp/v2/vp_lists/' . $published )->get_data() );
	}

	/**
	 * A user who cannot edit a password-protected layout syncs with what a
	 * gallery takes from it, the item template and the lightbox. Its editors
	 * read it whole, and so does everyone when no password is involved.
	 */
	public function test_sync_source_keeps_the_password_with_the_layouts_editors() {
		// Saved Layouts have capabilities of their own, which editors lack.
		register_post_type(
			'vp_lists',
			array(
				'map_meta_cap'    => true,
				'capability_type' => 'vp_list',
			)
		);

		// Given to the user: tests of the roles take these from the role.
		wp_get_current_user()->add_cap( 'edit_vp_lists' );
		wp_get_current_user()->add_cap( 'edit_published_vp_lists' );

		$images   = '"imagesQuery":{"images":[{"imgUrl":"https://example.com/a.jpg"}]}';
		$template = '<!-- wp:visual-portfolio/item-template {"layoutType":"justified","metadata":{"vpSyncKey":"template"}} --><!-- wp:visual-portfolio/item-title {"metadata":{"vpSyncKey":"title"}} /--><!-- /wp:visual-portfolio/item-template -->';
		$create   = static function ( $attrs ) use ( $template ) {
			return self::factory()->post->create(
				array(
					'post_type'    => 'vp_lists',
					'post_content' => wp_slash( '<!-- wp:visual-portfolio/loop {' . $attrs . '} --><div class="wp-block-visual-portfolio-loop alignwide vp-block-loop">' . $template . '</div><!-- /wp:visual-portfolio/loop -->' ),
				)
			);
		};
		$read     = function ( $id ) {
			return $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/' . $id . '/sync-source' )->get_data()['content'];
		};
		$locked   = $create( '"queryType":"images",' . $images . ',"sourceQuery":{"protection":{"password":true,"passwordText":"open-sesame"}},"lightbox":{"captions":false},"align":"wide"' );
		$open     = $create( '"queryType":"images",' . $images . ',"sourceQuery":{"protection":{"rightClick":true}}' );

		$this->assertSame( get_post( $locked )->post_content, $read( $locked ) );

		foreach ( array( 'editor', 'contributor' ) as $role ) {
			wp_set_current_user( self::factory()->user->create( array( 'role' => $role ) ) );

			$content = $read( $locked );
			$loop    = parse_blocks( $content )[0];

			$this->assertStringNotContainsString( 'open-sesame', $content );
			$this->assertStringNotContainsString( 'example.com', $content );
			$this->assertStringContainsString( $template, $content );
			$this->assertSame(
				array(
					'lightbox' => array( 'captions' => false ),
					'align'    => 'wide',
				),
				$loop['attrs']
			);
			$this->assertSame( get_post( $open )->post_content, $read( $open ) );
		}
	}

	/**
	 * Restore brings a layout back with the status it had.
	 */
	public function test_restore_keeps_the_previous_status() {
		$layout = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_status' => 'publish',
			)
		);

		wp_trash_post( $layout );

		$response = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/' . $layout . '/restore' );

		$this->assertSame( 'publish', $response->get_data()['status'] );
		$this->assertSame( '', get_post_meta( $layout, '_wp_trash_meta_status', true ) );
	}

	/**
	 * A layout WordPress refuses is reported with the reason, the others are
	 * still created, and only their missing images are counted.
	 */
	public function test_import_reports_layouts_it_could_not_create() {
		$refuse = static function ( $is_empty, $post ) {
			return $is_empty || 0 === strpos( $post['post_title'], 'Refused' );
		};
		$layout = function ( $title ) {
			return array(
				'title'   => $title,
				'content' => $this->layout_content( 999998 ),
			);
		};
		$import = function ( $layouts ) {
			$file = array(
				'type'    => 'visual-portfolio/saved-layouts',
				'version' => 1,
				'layouts' => $layouts,
			);

			return $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => $file ) )->get_data();
		};

		add_filter( 'wp_insert_post_empty_content', $refuse, 10, 2 );
		$partial = $import( array( $layout( 'Refused one' ), $layout( 'Created' ), 'not a layout' ) );
		$none    = $import( array( $layout( 'Refused one' ), $layout( 'Refused two' ) ) );
		remove_filter( 'wp_insert_post_empty_content', $refuse, 10 );

		$this->assertCount( 1, $partial['created'] );
		$this->assertSame( 'Created', get_post( $partial['created'][0] )->post_title );
		$this->assertSame( 2, $partial['droppedImages'] );
		$this->assertSame( array( 'Refused one', '' ), wp_list_pluck( $partial['failed'], 'title' ) );
		$this->assertSame( 'Content, title, and excerpt are empty.', $partial['failed'][0]['message'] );
		$this->assertNotEmpty( $partial['failed'][1]['message'] );

		$this->assertSame( array(), $none['created'] );
		$this->assertSame( 0, $none['droppedImages'] );
		$this->assertSame( array( 'Refused one', 'Refused two' ), wp_list_pluck( $none['failed'], 'title' ) );
	}

	/**
	 * A gallery's password stays out of the file, and a gallery that arrives
	 * without it is a draft, since nothing would keep visitors out of it.
	 */
	public function test_export_leaves_passwords_out() {
		$create = static function ( $title, $protection, $meta = array() ) {
			$attrs = array(
				'queryType'   => 'images',
				'sourceQuery' => array( 'protection' => $protection ),
			);

			return self::factory()->post->create(
				array(
					'post_type'    => 'vp_lists',
					'post_title'   => $title,
					'post_content' => null === $protection ? '' : wp_slash( '<!-- wp:group --><div class="wp-block-group"><!-- wp:visual-portfolio/loop ' . serialize_block_attributes( $attrs ) . ' --><div></div><!-- /wp:visual-portfolio/loop --></div><!-- /wp:group -->' ),
					'meta_input'   => $meta,
				)
			);
		};
		$locked = array(
			'password'            => true,
			'passwordText'        => 'open-sesame',
			'passwordDescription' => 'Ask us',
			'rightClick'          => true,
		);
		$meta   = array(
			'vp_password_protection'          => true,
			'vp_password_protection_password' => 'open-sesame',
			'vp_items_count'                  => 7,
		);
		$ids    = array(
			$create( 'Loop', $locked ),
			$create( 'Legacy', null, $meta ),
			// Its settings from before it became a Gallery Loop no longer apply.
			$create( 'Converted', array( 'rightClick' => true ), $meta ),
			$create( 'Legacy open', null, array( 'vp_password_protection' => 'false' ) + $meta ),
			// An imported draft exported again before its password is set.
			$create( 'Loop without a password', array( 'password' => true ) ),
			$create( 'Legacy without a password', null, array( 'vp_password_protection' => true ) ),
		);

		// The first gallery is open, the second one is locked.
		$ids[] = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_content' => wp_slash( $this->layout_content( 999998 ) . get_post( $ids[0] )->post_content ),
			)
		);
		$ids[] = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_content' => wp_slash( '<!-- wp:visual-portfolio/block {"password_protection":true,"password_protection_password":"open-sesame"} /-->' ),
			)
		);

		$json = wp_json_encode( $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/export', array( 'ids' => $ids ) )->get_data() );
		$file = json_decode( $json, true );

		$this->assertStringNotContainsString( 'open-sesame', $json );
		// Versions that would publish these galleries open refuse the file.
		$this->assertSame( 2, $file['version'] );

		$result = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => $file ) )->get_data();

		$this->assertSame( array( 'draft', 'draft', 'publish', 'publish', 'draft', 'draft', 'draft', 'draft' ), array_map( 'get_post_status', $result['created'] ) );
		$this->assertSame( 6, $result['withoutPassword'] );

		$loop = Visual_Portfolio_Saved_Layouts::find_block( parse_blocks( get_post( $result['created'][0] )->post_content ), 'visual-portfolio/loop' );
		unset( $locked['passwordText'] );

		$this->assertSame( $locked, $loop['attrs']['sourceQuery']['protection'] );
		$this->assertSame( '7', get_post_meta( $result['created'][1], 'vp_items_count', true ) );
		$this->assertSame( 'open-sesame', get_post_meta( $ids[1], 'vp_password_protection_password', true ) );
	}

	/**
	 * A layout without a gallery password keeps its content, settings of other
	 * blocks included, in a file that earlier versions read.
	 */
	public function test_export_without_a_password_is_unchanged() {
		$content = $this->layout_content( 999998 ) . '<!-- wp:acme/form {"passwordText":"Your password"} /-->';
		$layout  = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_content' => wp_slash( $content ),
			)
		);
		$file    = $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/export', array( 'ids' => array( $layout ) ) )->get_data();

		$this->assertSame( 1, $file['version'] );
		$this->assertSame( get_post( $layout )->post_content, $file['layouts'][0]['content'] );
		$this->assertStringContainsString( 'Your password', $file['layouts'][0]['content'] );
	}

	/**
	 * A file exported while passwords were still in it keeps its galleries locked.
	 */
	public function test_import_keeps_the_password_of_an_older_file() {
		$file = array(
			'type'    => 'visual-portfolio/saved-layouts',
			'version' => 1,
			'layouts' => array(
				array(
					'title'   => 'Loop',
					'content' => '<!-- wp:visual-portfolio/loop {"sourceQuery":{"protection":{"password":true,"passwordText":"open-sesame"}}} /-->',
				),
				array(
					'title' => 'Legacy',
					'meta'  => array(
						'vp_password_protection'          => true,
						'vp_password_protection_password' => 'open-sesame',
					),
				),
			),
		);

		$result = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => $file ) )->get_data();

		$this->assertSame( array( 'publish', 'publish' ), array_map( 'get_post_status', $result['created'] ) );
		$this->assertSame( 0, $result['withoutPassword'] );
		$this->assertStringContainsString( 'open-sesame', get_post( $result['created'][0] )->post_content );
		$this->assertSame( 'open-sesame', get_post_meta( $result['created'][1], 'vp_password_protection_password', true ) );
	}

	/**
	 * A file of another kind is refused.
	 */
	public function test_import_refuses_other_files() {
		$response = $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => array( 'type' => 'something-else' ) ) );

		$this->assertSame( 400, $response->get_status() );
	}

	/**
	 * A user who cannot edit layouts reaches none of the routes.
	 */
	public function test_routes_refuse_users_without_access() {
		$layout = self::factory()->post->create( array( 'post_type' => 'vp_lists' ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'subscriber' ) ) );

		$this->assertSame( 403, $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/' . $layout . '/usage' )->get_status() );
		$this->assertSame( 403, $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/' . $layout . '/duplicate' )->get_status() );
		$this->assertSame( 403, $this->request( 'GET', '/visual-portfolio/v1/saved-layouts/export', array( 'ids' => array( $layout ) ) )->get_status() );
		$this->assertSame( 403, $this->request( 'POST', '/visual-portfolio/v1/saved-layouts/import', array( 'file' => array() ) )->get_status() );
	}
}
