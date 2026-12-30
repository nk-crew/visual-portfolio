<?php
/**
 * Tests for the `get_loop_items` REST route of Visual_Portfolio_Rest
 *
 * @package Visual Portfolio
 */

/**
 * Loop items REST endpoint test case.
 */
class ClassRestLoopItems extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Route the editor preview asks for its items.
	 *
	 * Registered with a trailing slash, but `register_rest_route()` trims it and
	 * `rest_api_loaded()` untrailingslashits the incoming path.
	 */
	const ROUTE = '/visual-portfolio/v1/get_loop_items';

	/**
	 * Attachment used by the images source.
	 *
	 * @var int
	 */
	private static $attachment_id = 0;

	/**
	 * User allowed to preview a loop.
	 *
	 * @var int
	 */
	private static $editor_id = 0;

	/**
	 * Create the user and the attachment shared by the tests.
	 *
	 * @param WP_UnitTest_Factory $factory - test factory.
	 *
	 * @return void
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		self::$editor_id = $factory->user->create( array( 'role' => 'editor' ) );

		self::$attachment_id = $factory->attachment->create_object(
			array(
				'file'           => 'rest-loop-items.jpg',
				'post_mime_type' => 'image/jpeg',
			)
		);

		// The attachment factory generates no derivatives, and without them every
		// size would resolve to the same full URL - which would let a broken
		// `imageSizes` pass unnoticed.
		wp_update_attachment_metadata(
			self::$attachment_id,
			array(
				'file'   => 'rest-loop-items.jpg',
				'width'  => 1600,
				'height' => 1200,
				'sizes'  => array(
					'thumbnail' => array(
						'file'      => 'rest-loop-items-150x150.jpg',
						'width'     => 150,
						'height'    => 150,
						'mime-type' => 'image/jpeg',
					),
					'medium'    => array(
						'file'      => 'rest-loop-items-300x225.jpg',
						'width'     => 300,
						'height'    => 225,
						'mime-type' => 'image/jpeg',
					),
					'large'     => array(
						'file'      => 'rest-loop-items-1024x768.jpg',
						'width'     => 1024,
						'height'    => 768,
						'mime-type' => 'image/jpeg',
					),
				),
			)
		);
	}

	/**
	 * Boot a REST server and authenticate, so every test drives the real route.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		global $wp_rest_server;

		$wp_rest_server = new WP_REST_Server();

		do_action( 'rest_api_init', $wp_rest_server );

		wp_set_current_user( self::$editor_id );
	}

	/**
	 * Drop everything the endpoint leaves behind a request.
	 *
	 * @return void
	 */
	public function tear_down() {
		global $wp_rest_server;

		$this->delete_preview_transients();

		$wp_rest_server = null;

		wp_set_current_user( 0 );

		$_GET     = array();
		$_REQUEST = array();

		$this->reset_loop_state();

		parent::tear_down();
	}

	/**
	 * Drop every preview transient the endpoint wrote.
	 *
	 * Swept out of the options table rather than tracked through a hook: the
	 * action that announces a written transient was renamed in WordPress 6.8,
	 * and the endpoint keeps its cache key to itself.
	 *
	 * @return void
	 */
	private function delete_preview_transients() {
		global $wpdb;

		$names = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT option_name FROM $wpdb->options WHERE option_name LIKE %s",
				$wpdb->esc_like( '_transient_vpf_loop_preview_' ) . '%'
			)
		);

		foreach ( $names as $name ) {
			delete_transient( substr( $name, strlen( '_transient_' ) ) );
		}
	}

	/**
	 * Reset the static state the pipeline keeps per request.
	 *
	 * A test process is one PHP request, so without this the pipeline would
	 * answer a second dispatch from its own memoization and hide whatever the
	 * endpoint cache does.
	 *
	 * @return void
	 */
	private function reset_loop_state() {
		foreach ( array( 'loop_items_cache', 'used_posts' ) as $name ) {
			$property = new ReflectionProperty( 'loop_items_cache' === $name ? 'Visual_Portfolio_Items' : 'Visual_Portfolio_Query', $name );

			if ( method_exists( $property, 'setAccessible' ) ) {
				$property->setAccessible( true );
			}

			$property->setValue( null, array() );
		}
	}

	/**
	 * Build the modern payload the loop block sends to the endpoint.
	 *
	 * @param string $query_type - modern content source.
	 * @param int    $per_page - items per page.
	 * @param array  $query - `postsQuery` or `imagesQuery` overrides.
	 *
	 * @return array
	 */
	private function get_body( $query_type, $per_page, $query = array() ) {
		$group = 'images' === $query_type ? 'imagesQuery' : 'postsQuery';

		return array(
			'queryType' => $query_type,
			'baseQuery' => array( 'perPage' => $per_page ),
			$group      => $query,
		);
	}

	/**
	 * Build the image items the `images` content source expects.
	 *
	 * @param int $count - number of images.
	 *
	 * @return array
	 */
	private function get_images( $count ) {
		$images = array();

		for ( $i = 0; $i < $count; $i++ ) {
			$images[] = array(
				'id'         => self::$attachment_id,
				'title'      => 'Image ' . ( $i + 1 ),
				'categories' => array(),
			);
		}

		return $images;
	}

	/**
	 * Dispatch a request the way the editor does.
	 *
	 * Goes through `rest_do_request()` rather than the handler, so routing, the
	 * permission callback and the JSON body parsing are all exercised.
	 *
	 * @param array $body - modern loop attributes.
	 * @param array $query - request state, as the query string carries it.
	 *
	 * @return WP_REST_Response
	 */
	private function dispatch( $body, $query = array() ) {
		$request = new WP_REST_Request( 'POST', self::ROUTE );

		$request->set_header( 'content-type', 'application/json' );
		$request->set_body( (string) wp_json_encode( $body ) );

		if ( ! empty( $query ) ) {
			$request->set_query_params( $query );

			// The pipeline reads the state out of the request, not out of the
			// REST parameters - the same code answers a page load.
			foreach ( $query as $name => $value ) {
				$_GET[ $name ]     = $value;
				$_REQUEST[ $name ] = $value;
			}
		}

		return rest_do_request( $request );
	}

	/**
	 * Unwrap the items of a successful response.
	 *
	 * @param WP_REST_Response $response - dispatched response.
	 *
	 * @return array
	 */
	private function get_items( $response ) {
		$data = $response->get_data();

		$this->assertTrue( $data['success'] );

		return $data['response']['items'];
	}

	/**
	 * The route exists only where the loop block family does.
	 *
	 * @return void
	 */
	public function test_route_is_registered() {
		$routes = rest_get_server()->get_routes();

		$this->assertSame(
			visual_portfolio()->supports_loop_blocks(),
			isset( $routes[ self::ROUTE ] )
		);
	}

	/**
	 * A posts query answers with the page of items and the page count.
	 *
	 * @return void
	 */
	public function test_posts_query_returns_items_and_max_pages() {
		$this->factory->post->create_many( 7 );

		$response = $this->dispatch( $this->get_body( 'posts', 3, array( 'source' => 'post' ) ) );

		$this->assertSame( 200, $response->get_status() );

		$data = $response->get_data();

		$this->assertTrue( $data['success'] );
		$this->assertCount( 3, $data['response']['items'] );
		$this->assertSame( 3, $data['response']['max_pages'] );
	}

	/**
	 * A batch published in one second must span two pages without repeats.
	 *
	 * @return void
	 */
	public function test_same_second_posts_keep_their_order_across_pages() {
		$ids  = $this->factory->post->create_many( 6, array( 'post_date' => '2024-01-01 12:00:00' ) );
		$body = $this->get_body(
			'posts',
			3,
			array(
				'source'  => 'ids',
				'ids'     => $ids,
				'orderBy' => 'post_date',
				'order'   => 'desc',
			)
		);

		$body['queryId'] = 4;
		$first           = $this->get_items( $this->dispatch( $body ) );
		$second          = $this->get_items( $this->dispatch( $body, array( 'vp-4-page' => '2' ) ) );

		$this->assertSame( array_reverse( $ids ), wp_list_pluck( array_merge( $first, $second ), 'postId' ) );
	}

	/**
	 * The preview of a post types set with posts applies its sticky choice.
	 *
	 * @return void
	 */
	public function test_preview_of_a_set_applies_the_sticky_choice() {
		$this->factory->post->create( array( 'post_title' => 'Not pinned' ) );
		$pinned = $this->factory->post->create( array( 'post_title' => 'Pinned' ) );

		stick_post( $pinned );

		$items = $this->get_items(
			$this->dispatch(
				$this->get_body(
					'posts',
					10,
					array(
						'source'       => 'post_types_set',
						'postTypesSet' => array( 'post', 'page' ),
						'sticky'       => 'only',
					)
				)
			)
		);

		$this->assertSame( array( 'Pinned' ), wp_list_pluck( $items, 'itemTitle' ) );
	}

	/**
	 * Items arrive with the context keys of the item blocks, unprefixed.
	 *
	 * The editor reads the same keys the rendered item blocks get through block
	 * context - a renamed or namespaced key here silently breaks the preview.
	 *
	 * @return void
	 */
	public function test_item_carries_unprefixed_context_keys() {
		$post_id = $this->factory->post->create( array( 'post_title' => 'Context post' ) );

		$items = $this->get_items( $this->dispatch( $this->get_body( 'posts', 3, array( 'source' => 'post' ) ) ) );

		$this->assertCount( 1, $items );

		$expected = array(
			'itemId',
			'itemPostId',
			'itemImgId',
			'itemImgUrl',
			'itemImgAlt',
			'itemNoImgId',
			'itemFocalPoint',
			'itemUrl',
			'itemAriaLabel',
			'itemTitle',
			'itemContent',
			'itemExcerpt',
			'itemCategories',
			'itemFormat',
			'itemVideoUrl',
			'itemAuthor',
			'itemAuthorUrl',
			'itemAuthorAvatar',
			'itemPublishedTime',
			'itemCommentsCount',
			'itemCommentsUrl',
			'itemViewsCount',
			'itemReadingTime',
			'postId',
			'postType',
			'imageSizes',
		);

		foreach ( $expected as $key ) {
			$this->assertArrayHasKey( $key, $items[0] );
		}

		// Block context is namespaced, a REST response is not - nothing may keep
		// the `vp/` prefix the mapper starts from.
		foreach ( array_keys( $items[0] ) as $key ) {
			$this->assertStringStartsNotWith( 'vp/', $key );
		}

		$this->assertSame( $post_id, $items[0]['itemPostId'] );
		$this->assertSame( $post_id, $items[0]['postId'] );
		$this->assertSame( 'post', $items[0]['postType'] );
		$this->assertSame( 'Context post', $items[0]['itemTitle'] );
		// Every size the editor's picker offers, the plugin's own included.
		$this->assertSame(
			array( 'thumbnail', 'medium', 'large', 'full', 'vp_sm', 'vp_md', 'vp_lg', 'vp_xl' ),
			array_keys( $items[0]['imageSizes'] )
		);
	}

	/**
	 * An images query answers as well, with a URL per registered size.
	 *
	 * @return void
	 */
	public function test_images_query_returns_items_with_every_image_size() {
		$body = $this->get_body( 'images', 6, array( 'images' => $this->get_images( 2 ) ) );

		$items = $this->get_items( $this->dispatch( $body ) );

		$this->assertCount( 2, $items );
		$this->assertSame( 'Image 1', $items[0]['itemTitle'] );
		$this->assertSame( self::$attachment_id, $items[0]['itemImgId'] );
		$this->assertSame( '', $items[0]['itemPostId'] );
		$this->assertSame( self::$attachment_id, $items[0]['postId'] );
		$this->assertSame( 'attachment', $items[0]['postType'] );

		$sizes = $items[0]['imageSizes'];

		$this->assertStringContainsString( 'rest-loop-items-150x150.jpg', $sizes['thumbnail'] );
		$this->assertStringContainsString( 'rest-loop-items-300x225.jpg', $sizes['medium'] );
		$this->assertStringContainsString( 'rest-loop-items-1024x768.jpg', $sizes['large'] );
		$this->assertStringContainsString( 'rest-loop-items.jpg', $sizes['full'] );
	}

	/**
	 * A string image id survives the mapping and every size falls back to the URL.
	 *
	 * The Pro social sources address remote images by ids such as
	 * `vpf_pro_social_123`. There is no attachment to resolve, so casting the id
	 * or trusting `wp_get_attachment_image_src()` would empty the preview.
	 *
	 * @return void
	 */
	public function test_string_image_id_falls_back_to_the_item_url() {
		$remote_url = 'https://cdn.example.com/social/photo.jpg';

		$custom_items = function ( $items, $each_item_args ) {
			return array(
				array_merge(
					$each_item_args,
					array(
						'uid'      => 'social-1',
						'title'    => 'Social item',
						'image_id' => 'vpf_pro_social_123',
					)
				),
			);
		};

		// The URL of a remote image arrives with the context filter, the same way
		// the Pro plugin supplies it.
		$item_context = function ( $context, $item ) use ( $remote_url ) {
			if ( 'vpf_pro_social_123' === ( $item['image_id'] ?? '' ) ) {
				$context['vp/itemImgUrl'] = $remote_url;
			}

			return $context;
		};

		add_filter( 'vpf_custom_items', $custom_items, 10, 2 );
		add_filter( 'vpf_loop_item_context', $item_context, 10, 2 );

		$items = $this->get_items( $this->dispatch( $this->get_body( 'images', 6 ) ) );

		remove_filter( 'vpf_custom_items', $custom_items, 10 );
		remove_filter( 'vpf_loop_item_context', $item_context, 10 );

		$this->assertCount( 1, $items );
		$this->assertSame( 'vpf_pro_social_123', $items[0]['itemImgId'] );
		$this->assertSame(
			array_fill_keys(
				array( 'thumbnail', 'medium', 'large', 'full', 'vp_sm', 'vp_md', 'vp_lg', 'vp_xl' ),
				$remote_url
			),
			$items[0]['imageSizes']
		);
	}

	/**
	 * A body without a query type is refused instead of resolving a default query.
	 *
	 * @return void
	 */
	public function test_missing_content_source_is_an_error() {
		foreach ( array( 'get_loop_items', 'get_filter_items' ) as $route ) {
			$request = new WP_REST_Request( 'POST', '/visual-portfolio/v1/' . $route );
			$request->set_param( 'baseQuery', array( 'perPage' => 3 ) );

			$response = rest_do_request( $request );
			$data     = $response->get_data();

			$this->assertSame( 400, $response->get_status(), $route );
			$this->assertFalse( $data['success'] );
			$this->assertSame( 'missing_params', $data['error_code'] );

			$request->set_param( 'queryType', array( 'posts' ) );
			$this->assertSame( 400, rest_do_request( $request )->get_status(), $route );
		}
	}

	/**
	 * A visitor cannot read the items of a gallery that is still being edited.
	 *
	 * @return void
	 */
	public function test_logged_out_user_is_refused() {
		$this->factory->post->create_many( 2 );

		wp_set_current_user( 0 );

		$response = $this->dispatch( $this->get_body( 'posts', 3, array( 'source' => 'post' ) ) );

		$this->assertTrue( $response->is_error() );
		$this->assertSame( 401, $response->get_status() );
		$this->assertSame( 'not_allowed', $response->as_error()->get_error_code() );
	}

	/**
	 * A user who edits content gets the preview.
	 *
	 * @return void
	 */
	public function test_user_who_can_edit_posts_is_allowed() {
		$this->factory->post->create_many( 2 );

		$this->assertTrue( user_can( self::$editor_id, 'edit_posts' ) );

		$response = $this->dispatch( $this->get_body( 'posts', 3, array( 'source' => 'post' ) ) );

		$this->assertFalse( $response->is_error() );
		$this->assertCount( 2, $this->get_items( $response ) );
	}

	/**
	 * A source outside the allowlist gets an empty list, not a failure.
	 *
	 * The block shows its empty state for a source nothing is registered for -
	 * an error would surface in the editor as a broken preview instead.
	 *
	 * The name is one nothing will ever register. A real one - `social-stream`
	 * was used here - passes the allowlist the moment Pro is active, and this
	 * suite runs inside the Pro one as well.
	 *
	 * @return void
	 */
	public function test_unlisted_source_returns_an_empty_list() {
		$resolved = 0;

		$counter = function () use ( &$resolved ) {
			$resolved++;
		};

		add_action( 'vpf_before_loop_items', $counter );

		$response = $this->dispatch( $this->get_body( 'vpf-no-such-source', 6 ) );

		remove_action( 'vpf_before_loop_items', $counter );

		$data = $response->get_data();

		$this->assertSame( 200, $response->get_status() );
		$this->assertTrue( $data['success'] );
		$this->assertSame( array(), $data['response']['items'] );
		$this->assertSame( 1, $data['response']['max_pages'] );

		// The allowlist gates the query itself, not just the answer.
		$this->assertSame( 0, $resolved );
	}

	/**
	 * The allowlist filter opens the endpoint to a source the free plugin lacks.
	 *
	 * @return void
	 */
	public function test_source_configs_filter_can_add_a_source() {
		$add_source = function ( $configs ) {
			$configs['social-stream'] = array( 'images' );

			return $configs;
		};

		$custom_items = function ( $items, $each_item_args ) {
			return array(
				array_merge(
					$each_item_args,
					array(
						'uid'   => 'social-1',
						'title' => 'Social item',
					)
				),
			);
		};

		add_filter( 'vpf_rest_loop_items_source_configs', $add_source );
		add_filter( 'vpf_custom_items', $custom_items, 10, 2 );

		$items = $this->get_items( $this->dispatch( $this->get_body( 'social-stream', 6 ) ) );

		remove_filter( 'vpf_rest_loop_items_source_configs', $add_source );
		remove_filter( 'vpf_custom_items', $custom_items, 10 );

		$this->assertCount( 1, $items );
		$this->assertSame( 'Social item', $items[0]['itemTitle'] );
	}

	/**
	 * A repeated request inside the TTL is answered without resolving the query.
	 *
	 * The editor debounces, but the Pro social sources call external APIs - a
	 * cache miss per keystroke is a rate limit.
	 *
	 * @return void
	 */
	public function test_transient_cache_serves_a_repeated_request() {
		$this->factory->post->create_many( 3 );

		$body  = $this->get_body( 'posts', 3, array( 'source' => 'post' ) );
		$calls = 0;

		$counter = function ( $result ) use ( &$calls ) {
			$calls++;

			return $result;
		};

		add_filter( 'vpf_loop_items', $counter );

		$this->dispatch( $body );

		$this->reset_loop_state();

		$second = $this->dispatch( $body );

		remove_filter( 'vpf_loop_items', $counter );

		$this->assertSame( 1, $calls );

		// The cached answer is the whole response, not an empty placeholder.
		$this->assertCount( 3, $this->get_items( $second ) );
	}

	/**
	 * The video of a post with a password shows as soon as the password is
	 * entered.
	 *
	 * @return void
	 */
	public function test_an_entered_post_password_is_not_answered_from_the_cache() {
		$video   = 'https://example.com/marker-video';
		$post_id = self::factory()->post->create(
			array(
				'post_password' => 'marker',
				'meta_input'    => array( '_vp_format_video_url' => $video ),
			)
		);
		set_post_format( $post_id, 'video' );

		$body = $this->get_body( 'posts', 3, array( 'source' => 'post' ) );

		$this->assertSame( '', $this->get_items( $this->dispatch( $body ) )[0]['itemVideoUrl'] );

		require_once ABSPATH . WPINC . '/class-phpass.php';
		$cookie             = 'wp-postpass_' . COOKIEHASH;
		$_COOKIE[ $cookie ] = ( new PasswordHash( 8, true ) )->HashPassword( 'marker' );
		$this->reset_loop_state();
		$items = $this->get_items( $this->dispatch( $body ) );

		unset( $_COOKIE[ $cookie ] );

		$this->assertSame( $video, $items[0]['itemVideoUrl'] );
	}

	/**
	 * A gallery that had no posts shows the first one published at once.
	 *
	 * @return void
	 */
	public function test_an_empty_posts_answer_is_not_cached() {
		$body = $this->get_body( 'posts', 6, array( 'source' => 'post' ) );

		$this->assertCount( 0, $this->get_items( $this->dispatch( $body ) ) );

		$post_id = $this->factory->post->create();
		$this->reset_loop_state();

		$this->assertCount( 1, $this->get_items( $this->dispatch( $body ) ) );

		// A refresh that finds nothing replaces the cached answer too.
		wp_delete_post( $post_id, true );
		$this->reset_loop_state();

		$this->assertCount( 0, $this->get_items( $this->dispatch( $body + array( 'fresh' => true ) ) ) );

		$this->reset_loop_state();

		$this->assertCount( 0, $this->get_items( $this->dispatch( $body ) ) );
	}

	/**
	 * A refresh skips the cached answer and caches what it read instead, so a
	 * source whose items changed on the server shows them at once.
	 *
	 * @return void
	 */
	public function test_a_fresh_request_skips_the_cached_answer() {
		$this->factory->post->create_many( 2 );

		$body = $this->get_body( 'posts', 6, array( 'source' => 'post' ) );

		$this->assertCount( 2, $this->get_items( $this->dispatch( $body ) ) );

		$this->factory->post->create();
		$this->reset_loop_state();

		$this->assertCount( 2, $this->get_items( $this->dispatch( $body ) ) );

		$this->reset_loop_state();

		$this->assertCount( 3, $this->get_items( $this->dispatch( $body + array( 'fresh' => true ) ) ) );

		$this->reset_loop_state();

		$this->assertCount( 3, $this->get_items( $this->dispatch( $body ) ) );
	}

	/**
	 * A different body is not served the cached answer of an earlier one.
	 *
	 * @return void
	 */
	public function test_transient_cache_keys_on_the_request_body() {
		$this->factory->post->create_many( 6 );

		$calls = 0;

		$counter = function ( $result ) use ( &$calls ) {
			$calls++;

			return $result;
		};

		add_filter( 'vpf_loop_items', $counter );

		$first = $this->dispatch( $this->get_body( 'posts', 2, array( 'source' => 'post' ) ) );

		$this->reset_loop_state();

		$second = $this->dispatch( $this->get_body( 'posts', 4, array( 'source' => 'post' ) ) );

		remove_filter( 'vpf_loop_items', $counter );

		$this->assertCount( 2, $this->get_items( $first ) );
		$this->assertCount( 4, $this->get_items( $second ) );
		$this->assertSame( 2, $calls );
	}
	/**
	 * A preview of a loop is paged by the parameter of that loop.
	 *
	 * @return void
	 */
	public function test_preview_reads_the_namespaced_page() {
		$body = $this->get_body( 'images', 2, array( 'images' => $this->get_images( 5 ) ) );

		$body['queryId'] = 4;

		$items = $this->get_items( $this->dispatch( $body, array( 'vp-4-page' => '2' ) ) );

		$this->assertSame( 'Image 3', $items[0]['itemTitle'] );
	}

	/**
	 * The cached answer of one page is not served for another.
	 *
	 * The key has to be built from the parameters the pipeline will read. Built
	 * from the legacy names while the loop reads `vp-4-page`, every page of a
	 * preview looks like the same request and the editor keeps showing page one.
	 *
	 * @return void
	 */
	public function test_transient_cache_keys_on_the_namespaced_page() {
		$body = $this->get_body( 'images', 2, array( 'images' => $this->get_images( 5 ) ) );

		$body['queryId'] = 4;

		$first = $this->get_items( $this->dispatch( $body ) );

		$this->reset_loop_state();

		$second = $this->get_items( $this->dispatch( $body, array( 'vp-4-page' => '2' ) ) );

		$this->assertSame( 'Image 1', $first[0]['itemTitle'] );
		$this->assertSame( 'Image 3', $second[0]['itemTitle'] );
	}

	/**
	 * Two loops with the same settings do not share a cached page.
	 *
	 * @return void
	 */
	public function test_transient_cache_keys_on_the_query_id() {
		$body = $this->get_body( 'images', 2, array( 'images' => $this->get_images( 5 ) ) );

		$paged            = $body;
		$paged['queryId'] = 4;

		$untouched            = $body;
		$untouched['queryId'] = 5;

		$query = array( 'vp-4-page' => '2' );

		$first = $this->get_items( $this->dispatch( $paged, $query ) );

		$this->reset_loop_state();

		$second = $this->get_items( $this->dispatch( $untouched, $query ) );

		$this->assertSame( 'Image 3', $first[0]['itemTitle'] );
		$this->assertSame( 'Image 1', $second[0]['itemTitle'] );
	}

	/**
	 * A hand-written query cannot be used to read posts the user may not open.
	 *
	 * `custom_query` is handed straight to `WP_Query`, so without a capability
	 * check the preview would give any contributor another author's private
	 * drafts - content they cannot reach anywhere else in the editor.
	 *
	 * @return void
	 */
	public function test_custom_query_cannot_leak_private_posts() {
		$owner = self::factory()->user->create( array( 'role' => 'editor' ) );

		$secret = self::factory()->post->create(
			array(
				'post_title'   => 'Secret private post',
				'post_content' => 'Confidential body text.',
				'post_status'  => 'private',
				'post_author'  => $owner,
			)
		);

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );

		$items = $this->get_items( $this->dispatch_private_custom_query() );

		// Ids rather than titles: WordPress prefixes a private post's title with
		// "Private:", so a title assertion passes even when the post did leak.
		$this->assertNotContains( $secret, wp_list_pluck( $items, 'itemPostId' ) );
	}

	/**
	 * The author of a private post still previews it.
	 *
	 * The capability check has to narrow the query to what this user may read,
	 * not disable the source.
	 *
	 * @return void
	 */
	public function test_custom_query_still_shows_own_private_posts() {
		$author = self::factory()->user->create( array( 'role' => 'editor' ) );

		$own = self::factory()->post->create(
			array(
				'post_title'  => 'My own private post',
				'post_status' => 'private',
				'post_author' => $author,
			)
		);

		wp_set_current_user( $author );

		$items = $this->get_items( $this->dispatch_private_custom_query() );

		$this->assertContains( $own, wp_list_pluck( $items, 'itemPostId' ) );
	}

	/**
	 * Nor another author's drafts, which are not private but are not public.
	 *
	 * `perm=readable` is not the check it looks like: WordPress holds back only
	 * the `private` status with it, and hands over every other one a query asks
	 * for - so a draft of somebody else's used to come back in full.
	 *
	 * @return void
	 */
	public function test_custom_query_cannot_leak_other_drafts() {
		$owner = self::factory()->user->create( array( 'role' => 'editor' ) );

		$draft = self::factory()->post->create(
			array(
				'post_title'   => 'Unfinished post',
				'post_content' => 'Not ready to be read.',
				'post_status'  => 'draft',
				'post_author'  => $owner,
			)
		);

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );

		$items = $this->get_items( $this->dispatch_custom_query( 'post_status=draft' ) );

		$this->assertNotContains( $draft, wp_list_pluck( $items, 'itemPostId' ) );
	}

	/**
	 * The preview gets the text of a post, not the comments around its blocks.
	 *
	 * @return void
	 */
	public function test_item_content_leaves_out_block_comments() {
		$post = self::factory()->post->create(
			array(
				'post_content' => '<!-- wp:paragraph --><p>Trip notes</p><!-- /wp:paragraph --><!-- wp:visual-portfolio/block {"block_id":"inner-gallery"} /-->',
			)
		);

		$items = $this->get_items( $this->dispatch_custom_query( 'p=' . $post ) );

		$this->assertSame( '<p>Trip notes</p>', $items[0]['itemContent'] );
	}

	/**
	 * The author of a draft still previews it.
	 *
	 * @return void
	 */
	public function test_custom_query_still_shows_own_drafts() {
		$author = self::factory()->user->create( array( 'role' => 'editor' ) );

		$own = self::factory()->post->create(
			array(
				'post_title'  => 'My own draft',
				'post_status' => 'draft',
				'post_author' => $author,
			)
		);

		wp_set_current_user( $author );

		$items = $this->get_items( $this->dispatch_custom_query( 'post_status=draft' ) );

		$this->assertContains( $own, wp_list_pluck( $items, 'itemPostId' ) );
	}

	/**
	 * A post type without pages of its own is previewed for those who may show
	 * it, and leaves no trace in the counts of anyone else.
	 *
	 * @return void
	 */
	public function test_custom_query_previews_internal_types_for_editors_only() {
		register_post_type( 'vpf_internal' );

		$record = self::factory()->post->create(
			array(
				'post_type'  => 'vpf_internal',
				'post_title' => 'Internal record',
			)
		);
		$query  = 'post_type=vpf_internal&p=' . $record;

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'editor' ) ) );
		$editor = $this->dispatch_custom_query( $query );

		$this->reset_loop_state();

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );
		$contributor = $this->dispatch_custom_query( $query );

		unregister_post_type( 'vpf_internal' );

		$this->assertSame( array( $record ), wp_list_pluck( $this->get_items( $editor ), 'itemPostId' ) );
		$this->assertSame( array(), $this->get_items( $contributor ) );
		$this->assertStringContainsString( '"found_items":0', wp_json_encode( $contributor->get_data() ) );
	}

	/**
	 * Ask the preview for private posts through a hand-written query.
	 *
	 * @return WP_REST_Response
	 */
	private function dispatch_private_custom_query() {
		return $this->dispatch_custom_query( 'post_status=private' );
	}

	/**
	 * An images source may not read an attachment of someone else's private post.
	 *
	 * Items of that source carry no post id at all, so a check that only looked
	 * at the post let any id on the site through - title, content, popup data
	 * and every image size of it.
	 *
	 * @return void
	 */
	public function test_images_source_refuses_an_attachment_of_a_private_post() {
		$this->skip_without_loop_blocks();

		$owner = self::factory()->user->create( array( 'role' => 'editor' ) );

		$private = self::factory()->post->create(
			array(
				'post_author' => $owner,
				'post_status' => 'private',
			)
		);

		$attachment = self::factory()->attachment->create_object(
			array(
				'file'           => 'secret-blueprint.jpg',
				'post_parent'    => $private,
				'post_author'    => $owner,
				'post_mime_type' => 'image/jpeg',
				'post_title'     => 'SECRET BLUEPRINT',
				'post_content'   => 'confidential description',
			)
		);

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );

		$response = $this->dispatch(
			array(
				'queryType'   => 'images',
				'baseQuery'   => array( 'perPage' => 10 ),
				'imagesQuery' => array(
					'images'             => array( array( 'id' => $attachment ) ),
					'titlesSource'       => 'title',
					'descriptionsSource' => 'description',
				),
			)
		);

		$body = (string) wp_json_encode( $response->get_data() );

		$this->assertStringNotContainsString( 'SECRET BLUEPRINT', $body );
		$this->assertStringNotContainsString( 'confidential description', $body );
		$this->assertStringNotContainsString( 'secret-blueprint.jpg', $body );
	}

	/**
	 * An image deleted from the library keeps its place with the placeholder,
	 * as it does on the page.
	 *
	 * @return void
	 */
	public function test_a_deleted_image_keeps_its_place() {
		$this->skip_without_loop_blocks();

		$images  = $this->get_images( 3 );
		$deleted = self::factory()->attachment->create_object(
			array(
				'file'           => 'deleted.jpg',
				'post_mime_type' => 'image/jpeg',
			)
		);

		wp_delete_attachment( $deleted, true );

		$images[1]['id'] = $deleted;

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );

		$items = $this->get_items( $this->dispatch( $this->get_body( 'images', 10, array( 'images' => $images ) ) ) );

		$this->assertSame( array( 'Image 1', 'Image 2', 'Image 3' ), wp_list_pluck( $items, 'itemTitle' ) );
	}

	/**
	 * An unattached image stays readable, the way core answers for media.
	 *
	 * @return void
	 */
	public function test_images_source_allows_an_unattached_attachment() {
		$this->skip_without_loop_blocks();

		$attachment = self::factory()->attachment->create_object(
			array(
				'file'           => 'public-photo.jpg',
				'post_mime_type' => 'image/jpeg',
				'post_title'     => 'PUBLIC PHOTO',
			)
		);

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );

		$response = $this->dispatch(
			array(
				'queryType'   => 'images',
				'baseQuery'   => array( 'perPage' => 10 ),
				'imagesQuery' => array(
					'images'       => array( array( 'id' => $attachment ) ),
					'titlesSource' => 'title',
				),
			)
		);

		$this->assertStringContainsString( 'PUBLIC PHOTO', (string) wp_json_encode( $response->get_data() ) );
	}

	/**
	 * Ask the preview through a hand-written query.
	 *
	 * @param string $custom_query - the query string handed to `WP_Query`.
	 *
	 * @return WP_REST_Response
	 */
	private function dispatch_custom_query( $custom_query ) {
		return $this->dispatch(
			array(
				'queryType'  => 'posts',
				'baseQuery'  => array( 'perPage' => 10 ),
				'postsQuery' => array(
					'source'      => 'custom_query',
					'customQuery' => $custom_query,
				),
			)
		);
	}
}
