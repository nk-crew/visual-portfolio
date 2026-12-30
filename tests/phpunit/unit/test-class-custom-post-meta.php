<?php
/**
 * Tests for Visual_Portfolio_Custom_Post_Meta class.
 *
 * @package Visual Portfolio
 */

/**
 * Test case for custom post meta helpers.
 */
class Test_Visual_Portfolio_Custom_Post_Meta extends WP_UnitTestCase {
	/**
	 * Test calculate_words_count does not depend on the WordPress Loop globals.
	 */
	public function test_calculate_words_count_without_loop_globals() {
		$post_id = self::factory()->post->create(
			array(
				'post_content' => 'Alpha beta <strong>gamma</strong>',
			)
		);

		global $multipage, $page, $pages;

		$had_multipage = isset( $multipage );
		$had_page      = isset( $page );
		$had_pages     = isset( $pages );
		$old_multipage = $had_multipage ? $multipage : null;
		$old_page      = $had_page ? $page : null;
		$old_pages     = $had_pages ? $pages : null;

		$multipage = 0;
		$page      = 1;
		$pages     = null;

		try {
			$this->assertSame( 3, Visual_Portfolio_Custom_Post_Meta::calculate_words_count( $post_id ) );
		} finally {
			if ( $had_multipage ) {
				$multipage = $old_multipage;
			} else {
				unset( $multipage );
			}

			if ( $had_page ) {
				$page = $old_page;
			} else {
				unset( $page );
			}

			if ( $had_pages ) {
				$pages = $old_pages;
			} else {
				unset( $pages );
			}
		}
	}

	/**
	 * Test calculate_words_count does not run content pagination filters.
	 */
	public function test_calculate_words_count_ignores_content_pagination_filters() {
		$post_id = self::factory()->post->create(
			array(
				'post_content' => 'Alpha beta <strong>gamma</strong>',
			)
		);

		$filter = static function ( ...$args ) {
			return null;
		};

		add_filter( 'content_pagination', $filter );

		try {
			$this->assertSame( 3, Visual_Portfolio_Custom_Post_Meta::calculate_words_count( $post_id ) );
		} finally {
			remove_filter( 'content_pagination', $filter );
		}
	}

	/**
	 * Test calculate_words_count returns 0 for empty content.
	 */
	public function test_calculate_words_count_empty_content() {
		$post_id = self::factory()->post->create(
			array(
				'post_content' => '',
			)
		);

		$this->assertSame( 0, Visual_Portfolio_Custom_Post_Meta::calculate_words_count( $post_id ) );
	}

	/**
	 * A page shows its galleries when an attribute or a field holds a value of
	 * a type the plugin does not write.
	 *
	 * @dataProvider unexpected_contents
	 * @param string $content - content of the post.
	 */
	public function test_a_page_opens_with_an_unexpected_value_in_a_gallery( $content ) {
		$post_id = self::factory()->post->create( array( 'post_content' => $content ) );

		$this->go_to( get_permalink( $post_id ) );

		$assets = new Visual_Portfolio_Assets();
		$assets->maybe_parse_shortcodes_from_content();
		$assets->maybe_parse_blocks_from_content( parse_blocks( $content ) );

		$this->assertStringContainsString( 'Text after', apply_filters( 'the_content', get_post_field( 'post_content', $post_id ) ) );
	}

	/**
	 * Contents with a value of another type.
	 *
	 * @return array
	 */
	public static function unexpected_contents() {
		$get_gallery = static function ( $attributes ) {
			$attributes += array(
				'content_source' => 'images',
				'block_id'       => 'a',
				'images'         => array(
					array(
						'id'     => 0,
						'imgUrl' => 'https://example.org/a.jpg',
					),
				),
			);

			return array( '<!-- wp:visual-portfolio/block ' . wp_json_encode( $attributes ) . ' /--><p>Text after</p>' );
		};

		return array(
			'list as an address'  => $get_gallery( array( 'images' => array( array( 'id' => 0, 'imgUrl' => array( 'https://example.org/a.jpg' ) ) ) ) ),
			'text as focal point' => $get_gallery( array( 'images' => array( array( 'id' => 0, 'imgUrl' => 'https://example.org/a.jpg', 'focalPoint' => 'x' ) ) ) ),
			'text as an image'    => $get_gallery( array( 'images' => array( 'x', 5 ) ) ),
			'no items on a page'  => $get_gallery( array( 'items_count' => 0 ) ),
			'list as an element'  => $get_gallery( array( 'layout_elements' => array( 'top' => array( 'elements' => array( array( 'x' ) ) ) ) ) ),
			'unknown element'     => $get_gallery( array( 'layout_elements' => array( 'top' => array( 'elements' => array( 'x' ) ) ) ) ),
			'list in a shortcode' => array( '[visual_portfolio id%5B%5D=5] Text after' ),
			'list in a block'     => array( '<!-- wp:visual-portfolio/saved {"id":[5]} /--><p>Text after</p>' ),
			'list as a block id'  => array( '<!-- wp:visual-portfolio/block {"content_source":"images","block_id":["a"]} /--><p>Text after</p>' ),
			'ratio with a zero'   => array( '<!-- wp:visual-portfolio/block {"content_source":"images","block_id":"a","layout":"masonry","masonry_images_aspect_ratio":"00:1"} /--><p>Text after</p>' ),
		);
	}

	/**
	 * An unexpected value takes no place on a page, and the images around it
	 * keep their keys, by which an extension finds what belongs to them.
	 */
	public function test_images_fill_the_pages_without_an_unexpected_value() {
		$images = array( 'x' );

		foreach ( array( 'a', 'b', 'c' ) as $name ) {
			$images[] = array(
				'id'     => 0,
				'imgUrl' => 'https://example.org/' . $name . '.jpg',
			);
		}

		$images = Visual_Portfolio_Security::sanitize_gallery( $images );

		$this->assertSame( array( 1, 2, 3 ), array_keys( $images ) );

		$options = Visual_Portfolio_Query::get_options(
			array(
				'block_id'       => 'places',
				'content_source' => 'images',
				'items_count'    => 2,
				'images'         => $images,
			)
		);
		$pages   = array();

		foreach ( array( 1, 2 ) as $page ) {
			$_GET['vp_page'] = $page;
			$pages[]         = wp_list_pluck( Visual_Portfolio_Query::get_query_params( $options )['images'], 'imgUrl' );
		}

		unset( $_GET['vp_page'] );

		$this->assertSame(
			array(
				array( 'https://example.org/a.jpg', 'https://example.org/b.jpg' ),
				array( 'https://example.org/c.jpg' ),
			),
			$pages
		);
	}

	/**
	 * An aspect ratio is written as the height in percent.
	 */
	public function test_an_aspect_ratio_becomes_a_height() {
		$get_css = static function ( $ratio ) {
			return Visual_Portfolio_Controls_Dynamic_CSS::get(
				Visual_Portfolio_Query::get_options(
					array(
						'block_id'                    => 'ratio',
						'layout'                      => 'masonry',
						'masonry_images_aspect_ratio' => $ratio,
					)
				)
			);
		};

		$this->assertStringContainsString( '56.25%', $get_css( '16:9' ) );
		$this->assertStringContainsString( '100%', $get_css( '1:1' ) );
	}

	/**
	 * The address of a video is a string, whatever the field holds.
	 */
	public function test_the_address_of_a_video_is_a_string() {
		$post_id = self::factory()->post->create();

		update_post_meta( $post_id, '_vp_format_video_url', array( 'x' ) );
		$this->assertSame( '', Visual_Portfolio_Custom_Post_Meta::get_video_format_url( $post_id ) );

		update_post_meta( $post_id, '_vp_format_video_url', 'https://vimeo.com/1' );
		$this->assertSame( 'https://vimeo.com/1', Visual_Portfolio_Custom_Post_Meta::get_video_format_url( $post_id ) );
	}

	/**
	 * The preview of a video on a site WordPress does not know keeps the
	 * player only, and one on a known site stays as the site gave it.
	 */
	public function test_video_preview_html_is_filtered_like_an_embed() {
		$html = '<p>Note</p><iframe src="https://example.com/player" width="640" height="360"></iframe><p>Note</p>';
		$mock = static function ( $pre, $args, $url ) use ( $html ) {
			$body = false === strpos( $url, 'oembed' )
				? '<html><head><link rel="alternate" type="application/json+oembed" href="https://example.com/oembed"></head><body></body></html>'
				: wp_json_encode(
					array(
						'version' => '1.0',
						'type'    => 'video',
						'html'    => $html,
						'width'   => 640,
						'height'  => 360,
					)
				);

			return array(
				'headers'  => array(),
				'body'     => $body,
				'response' => array(
					'code'    => 200,
					'message' => 'OK',
				),
				'cookies'  => array(),
			);
		};

		add_filter( 'pre_http_request', $mock, 10, 3 );
		$unknown = visual_portfolio()->get_oembed_data( 'https://example.com/video' );
		$known   = visual_portfolio()->get_oembed_data( 'https://www.youtube.com/watch?v=aaaaaaaaaaa' );
		$post_id = self::factory()->post->create( array( 'meta_input' => array( '_vp_format_video_url' => 'https://example.com/video' ) ) );
		$metabox = get_echo( array( 'Visual_Portfolio_Custom_Post_Meta', 'add_video_format_metabox' ), array( get_post( $post_id ) ) );
		remove_filter( 'pre_http_request', $mock, 10 );

		$this->assertStringContainsString( 'src="https://example.com/player', $unknown['html'] );
		$this->assertStringNotContainsString( 'Note', $unknown['html'] );
		$this->assertStringContainsString( '<p>Note</p><iframe src="https://example.com/player"', $known['html'] );

		// The saved post shows the same player, in the same sandbox.
		$frame = new WP_HTML_Tag_Processor( $metabox );

		$this->assertTrue( $frame->next_tag( 'iframe' ) );
		$this->assertSame( 'allow-scripts', $frame->get_attribute( 'sandbox' ) );
		$this->assertStringStartsWith( 'https://example.com/player', $frame->get_attribute( 'src' ) );
		$this->assertTrue( wp_script_is( 'wp-embed' ) );
	}

	/**
	 * Video URL the REST API answers with for a post, alone and in the list.
	 *
	 * @param int   $post_id Post ID.
	 * @param array $params  Request parameters.
	 *
	 * @return string
	 */
	private function get_rest_video_url( $post_id, $params = array() ) {
		$request = new WP_REST_Request( 'GET', '/wp/v2/posts/' . $post_id );
		$request->set_query_params( $params );

		$url = rest_do_request( $request )->get_data()['meta']['_vp_format_video_url'];

		if ( ! isset( $params['password'] ) ) {
			$request = new WP_REST_Request( 'GET', '/wp/v2/posts' );
			$request->set_query_params( array_merge( $params, array( 'include' => array( $post_id ) ) ) );

			$this->assertSame( $url, rest_do_request( $request )->get_data()[0]['meta']['_vp_format_video_url'] );
		}

		return $url;
	}

	/**
	 * The REST API gives the video URL of a post with a password to the readers
	 * who may see its content, and that of any other post to everyone.
	 */
	public function test_rest_video_url_follows_the_post_password() {
		$url       = 'https://example.com/marker-video';
		$args      = array( 'meta_input' => array( '_vp_format_video_url' => $url ) );
		$open      = self::factory()->post->create( $args );
		$protected = self::factory()->post->create( $args + array( 'post_password' => 'marker' ) );

		$this->assertSame( $url, $this->get_rest_video_url( $open ) );
		$this->assertSame( '', $this->get_rest_video_url( $protected ) );
		$this->assertSame( $url, $this->get_rest_video_url( $protected, array( 'password' => 'marker' ) ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'subscriber' ) ) );

		$this->assertSame( '', $this->get_rest_video_url( $protected ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'editor' ) ) );

		$this->assertSame( $url, $this->get_rest_video_url( $protected ) );
		$this->assertSame( $url, $this->get_rest_video_url( $protected, array( 'context' => 'edit' ) ) );
	}

	/**
	 * The media fields Visual Portfolio Pro adds follow the password as well.
	 */
	public function test_rest_album_follows_the_post_password() {
		$args = array(
			'object_subtype' => 'post',
			'type'           => 'array',
			'single'         => true,
			'show_in_rest'   => array( 'schema' => array( 'items' => array( 'type' => 'integer' ) ) ),
		);
		register_meta( 'post', '_vp_test_album', $args );

		$album = array( 'meta_input' => array( '_vp_test_album' => array( 101, 202 ) ) );
		$read  = static function ( $post_id ) {
			return rest_do_request( new WP_REST_Request( 'GET', '/wp/v2/posts/' . $post_id ) )->get_data()['meta']['_vp_test_album'];
		};

		$this->assertSame( array( 101, 202 ), $read( self::factory()->post->create( $album ) ) );
		$this->assertSame( array(), $read( self::factory()->post->create( $album + array( 'post_password' => 'marker' ) ) ) );

		unregister_meta_key( 'post', '_vp_test_album', 'post' );
	}

	/**
	 * The focal point stays an object when the password hides it.
	 */
	public function test_rest_focal_point_of_a_locked_post_is_an_empty_object() {
		$locked = self::factory()->post->create(
			array(
				'post_password' => 'marker',
				'meta_input'    => array(
					'_vp_image_focal_point' => array(
						'x' => 0.2,
						'y' => 0.7,
					),
				),
			)
		);

		$this->assertSame( '{}', wp_json_encode( rest_do_request( new WP_REST_Request( 'GET', '/wp/v2/posts/' . $locked ) )->get_data()['meta']['_vp_image_focal_point'] ) );
	}

	/**
	 * An editor saves the video URL of a post with a password and reads it back.
	 */
	public function test_rest_saves_the_video_url_of_a_post_with_a_password() {
		$post_id = self::factory()->post->create( array( 'post_password' => 'marker' ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'editor' ) ) );

		$request = new WP_REST_Request( 'POST', '/wp/v2/posts/' . $post_id );
		$request->set_body_params( array( 'meta' => array( '_vp_format_video_url' => 'https://example.com/marker-video' ) ) );

		$this->assertSame( 'https://example.com/marker-video', rest_do_request( $request )->get_data()['meta']['_vp_format_video_url'] );
		$this->assertSame( 'https://example.com/marker-video', get_post_meta( $post_id, '_vp_format_video_url', true ) );
	}
}
