<?php
/**
 * Tests for the transfer of galleries with their images between sites.
 *
 * @package Visual Portfolio
 */

/**
 * Gallery transfer test case.
 */
class ClassGalleryTransfer extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Every test needs the routes, the post type and an administrator.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		// Saved Layouts have capabilities of their own, which only administrators get.
		register_post_type(
			'vp_lists',
			array(
				'map_meta_cap'    => true,
				'show_in_rest'    => true,
				'capability_type' => 'vp_list',
			)
		);

		$admin = self::factory()->user->create( array( 'role' => 'administrator' ) );

		foreach ( (array) get_post_type_object( 'vp_lists' )->cap as $cap ) {
			get_role( 'administrator' )->add_cap( $cap );
		}

		wp_set_current_user( $admin );

		do_action( 'rest_api_init', rest_get_server() );
	}

	/**
	 * Remove the uploads of a test.
	 *
	 * @return void
	 */
	public function tear_down() {
		$this->remove_added_uploads();

		parent::tear_down();
	}

	/**
	 * Dispatch a request.
	 *
	 * @param string $route - route below `gallery-transfer`.
	 * @param array  $params - parameters.
	 *
	 * @return WP_REST_Response
	 */
	private function request( $route, $params ) {
		$request = new WP_REST_Request( 'POST', '/visual-portfolio/v1/gallery-transfer/' . $route );

		foreach ( $params as $key => $value ) {
			// The way JSON brings it.
			$request->set_param( $key, json_decode( wp_json_encode( $value ), true ) );
		}

		return rest_get_server()->dispatch( $request );
	}

	/**
	 * Upload the fixture under a name.
	 *
	 * @param string $name - file name.
	 * @param string $extra - bytes that make its content differ.
	 *
	 * @return int
	 */
	private function upload( $name, $extra = '' ) {
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
		$upload = wp_upload_bits( $name, null, file_get_contents( dirname( __DIR__ ) . '/fixtures/image.png' ) . $extra );

		return $this->_make_attachment( $upload );
	}

	/**
	 * Markup of a Gallery Loop.
	 *
	 * @param array $attributes - loop attributes.
	 *
	 * @return string
	 */
	private function loop( $attributes ) {
		return serialize_block(
			array(
				'blockName'    => 'visual-portfolio/loop',
				'attrs'        => $attributes,
				'innerBlocks'  => array(),
				'innerContent' => array( '<div class="wp-block-visual-portfolio-loop vp-block-loop"></div>' ),
			)
		);
	}

	/**
	 * Attributes of the loop in some content.
	 *
	 * @param string $content - post content.
	 *
	 * @return array
	 */
	private function get_loop_attributes( $content ) {
		return Visual_Portfolio_Saved_Layouts::find_block( parse_blocks( $content ), 'visual-portfolio/loop' )['attrs'];
	}

	/**
	 * Create a layout.
	 *
	 * @param array  $attributes - loop attributes.
	 * @param string $status - post status.
	 *
	 * @return int
	 */
	private function create_layout( $attributes, $status = 'publish' ) {
		return self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => $status,
				'post_title'   => 'Coast & “Light”',
				'post_content' => wp_slash( $this->loop( $attributes ) ),
			)
		);
	}

	/**
	 * Export layouts.
	 *
	 * @param int[] $ids - layout ids.
	 *
	 * @return array
	 */
	private function export( $ids ) {
		return json_decode( wp_json_encode( $this->request( 'export', array( 'ids' => $ids ) )->get_data() ), true );
	}

	/**
	 * An export as if another site had made it.
	 *
	 * @param int[] $ids - layout ids.
	 *
	 * @return array
	 */
	private function export_from_elsewhere( $ids ) {
		return json_decode( str_replace( wp_json_encode( home_url() ), '"https://old.example.com"', str_replace( trim( wp_json_encode( home_url() ), '"' ) . '\/', 'https:\/\/old.example.com\/', wp_json_encode( $this->export( $ids ) ) ) ), true );
	}

	/**
	 * Every attachment an image refers to travels and is replaced by its new
	 * one, in the order of the gallery and of the album, with what was typed
	 * into the image left alone.
	 */
	public function test_images_keep_their_order_texts_and_extra_images() {
		$first  = $this->upload( 'first.png' );
		$second = $this->upload( 'second.png' );
		$album  = array( $this->upload( 'album-1.png' ), $this->upload( 'album-2.png' ), $first );
		$hover  = $this->upload( 'hover.png' );
		$image  = array(
			'id'              => $second,
			'imgUrl'          => wp_get_attachment_url( $second ),
			'imgThumbnailUrl' => wp_get_attachment_url( $second ),
			'title'           => 'Дюны <em>&</em> "sea" -- 1',
			'alt'             => 'Alt',
			'description'     => 'Line',
			'categories'      => array( 'Море', 'B' ),
			'focalPoint'      => array(
				'x' => 0.2,
				'y' => 0.8,
			),
			'url'             => 'https://example.org/page',
			'hover_image'     => (string) $hover,
			'album_images'    => $album,
			'deep_link_pid'   => 'dunes',
		);
		$layout = $this->create_layout(
			array(
				'queryType'   => 'images',
				'imagesQuery' => array(
					'images'  => array( $image, array( 'id' => $first ), array( 'imgUrl' => 'https://example.org/a.jpg' ) ),
					'orderBy' => 'default',
				),
			)
		);

		$file = $this->export( array( $layout ) );

		$this->assertSame( 2, $file['version'] );
		// The images of the gallery come first, each file once.
		$this->assertSame( array( $second, $first, $album[0], $album[1], $hover ), wp_list_pluck( $file['media'], 'id' ) );
		$this->assertSame( array( false, false, true, true, true ), wp_list_pluck( $file['media'], 'isExtra' ) );

		// New ids run the other way round, so a kept or a sorted id shows.
		$map = array();

		foreach ( array( $first, $album[1], $album[0], $hover, $second ) as $index => $id ) {
			$map[ $id ] = $this->upload( 'new-' . $index . '.png' );
		}

		$result = $this->request(
			'import',
			array(
				'file'  => $file,
				'media' => $map,
			)
		)->get_data();

		$post   = get_post( $result['created'][0] );
		$images = $this->get_loop_attributes( $post->post_content )['imagesQuery']['images'];

		$this->assertSame( 0, $result['droppedImages'] );
		$this->assertSame( 'Coast & “Light”', $post->post_title );
		$this->assertSame( 'publish', $post->post_status );
		$this->assertSame(
			array_merge(
				$image,
				array(
					'id'              => $map[ $second ],
					'imgUrl'          => wp_get_attachment_url( $map[ $second ] ),
					'imgThumbnailUrl' => wp_get_attachment_image_url( $map[ $second ], 'large' ),
					'hover_image'     => (string) $map[ $hover ],
					'album_images'    => array( $map[ $album[0] ], $map[ $album[1] ], $map[ $first ] ),
				)
			),
			$images[0]
		);
		$this->assertSame( array( 'id' => $map[ $first ] ), $images[1] );
		$this->assertSame( array( 'imgUrl' => 'https://example.org/a.jpg' ), $images[2] );
	}

	/**
	 * An image whose file did not arrive is left out and counted, and never
	 * shows the attachment that happens to have its old id here.
	 */
	public function test_an_image_without_its_file_is_left_out() {
		$image  = $this->upload( 'one.png' );
		$other  = $this->upload( 'two.png' );
		$layout = $this->create_layout(
			array(
				'queryType'   => 'images',
				'imagesQuery' => array(
					'images' => array(
						array( 'id' => $image ),
						array(
							'id'                 => $other,
							'custom_popup_image' => $image,
							'album_images'       => array( $image, $other ),
						),
					),
				),
			)
		);

		$result = $this->request(
			'import',
			array(
				'file'  => $this->export( array( $layout ) ),
				'media' => array( $other => $other ),
			)
		)->get_data();

		$this->assertSame( 3, $result['droppedImages'] );
		$this->assertSame(
			array(
				array(
					'id'           => $other,
					'album_images' => array( $other ),
				),
			),
			$this->get_loop_attributes( get_post( $result['created'][0] )->post_content )['imagesQuery']['images']
		);
	}

	/**
	 * A legacy layout keeps its images as JSON where it had them so.
	 */
	public function test_legacy_layout_keeps_its_settings() {
		$image  = $this->upload( 'legacy.png' );
		$new    = $this->upload( 'moved.png' );
		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => '<!-- wp:visual-portfolio/saved-editor /-->',
			)
		);
		$images = array(
			array(
				'id'    => $image,
				'title' => 'A "quoted" title',
			),
		);

		update_post_meta( $layout, 'vp_content_source', 'images' );
		update_post_meta( $layout, 'vp_images', wp_slash( wp_json_encode( $images ) ) );
		update_post_meta( $layout, 'vp_layout', 'masonry' );
		update_post_meta( $layout, '_private', 'stays' );

		$result = $this->request(
			'import',
			array(
				'file'  => $this->export( array( $layout ) ),
				'media' => array( $image => $new ),
			)
		)->get_data();
		$id     = $result['created'][0];

		$images[0]['id'] = $new;

		$this->assertSame( $images, json_decode( get_post_meta( $id, 'vp_images', true ), true ) );
		$this->assertSame( 'masonry', get_post_meta( $id, 'vp_layout', true ) );
		$this->assertSame( '', get_post_meta( $id, '_private', true ) );
	}

	/**
	 * A password never reaches the file, and what it protected is not public
	 * after the import. A draft is not published either.
	 */
	public function test_password_stays_and_unpublished_layouts_arrive_as_drafts() {
		$protected = $this->create_layout(
			array(
				'queryType'   => 'images',
				'sourceQuery' => array(
					'protection' => array(
						'password'            => true,
						'passwordText'        => 'open-sesame',
						'passwordDescription' => 'Ask us',
					),
				),
			)
		);
		$draft     = $this->create_layout( array( 'queryType' => 'images' ), 'draft' );
		$legacy    = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_status' => 'publish',
			)
		);

		update_post_meta( $legacy, 'vp_password_protection', true );
		update_post_meta( $legacy, 'vp_password_protection_password', 'open-sesame' );

		$file = $this->export( array( $protected, $draft, $legacy ) );

		// Its password is gone, so it waits for a new one like a public layout.
		$file['layouts'][0]['status'] = 'private';

		$this->assertStringNotContainsString( 'open-sesame', wp_json_encode( $file ) );
		$this->assertSame( array( true, false, true ), wp_list_pluck( $file['layouts'], 'protected' ) );

		$created = $this->request( 'import', array( 'file' => $file ) )->get_data()['created'];

		$this->assertSame( array( 'draft', 'draft', 'draft' ), array_map( 'get_post_status', $created ) );
		$this->assertSame(
			array(
				'password'            => true,
				'passwordDescription' => 'Ask us',
			),
			$this->get_loop_attributes( get_post( $created[0] )->post_content )['sourceQuery']['protection']
		);
	}

	/**
	 * Ids of posts, terms and users mean others on another site, and the same
	 * ones on the site the file was made on.
	 */
	public function test_filters_by_id_are_cleared_on_another_site() {
		$query  = array(
			'source'     => 'post',
			'taxonomies' => array( 7 ),
			'excludeIds' => array( 12 ),
			'keyword'    => 'sea',
		);
		$layout = $this->create_layout(
			array(
				'queryType'   => 'posts',
				'postsQuery'  => $query,
				'savedLayout' => array( 'id' => 5 ),
			)
		);

		$get = function ( $file ) {
			$facts = $this->request( 'prepare', array( 'file' => $file ) )->get_data()['layouts'][0];
			$id    = $this->request( 'import', array( 'file' => $file ) )->get_data()['created'][0];

			return array( $facts['cleared'], $this->get_loop_attributes( get_post( $id )->post_content ) );
		};

		$this->assertSame(
			array(
				false,
				array(
					'queryType'  => 'posts',
					'postsQuery' => $query,
				),
			),
			$get( $this->export( array( $layout ) ) )
		);

		list( $cleared, $attributes ) = $get( $this->export_from_elsewhere( array( $layout ) ) );

		$this->assertTrue( $cleared );
		$this->assertSame(
			array(
				'source'     => 'post',
				'taxonomies' => array(),
				'excludeIds' => array(),
				'keyword'    => 'sea',
			),
			$attributes['postsQuery']
		);
	}

	/**
	 * Links to pages of the old site change when asked to, links to its files
	 * lead to the new files, and links to other sites stay.
	 */
	public function test_links() {
		$image   = $this->upload( 'linked.png' );
		$new     = $this->upload( 'linked-new.png' );
		$layout  = $this->create_layout(
			array(
				'queryType'   => 'images',
				'imagesQuery' => array(
					'images' => array(
						array(
							'id'  => $image,
							'url' => home_url( '/about/?a=1#team' ),
						),
						array(
							'id'  => $image,
							'url' => wp_get_attachment_url( $image ),
						),
						array(
							'id'  => $image,
							'url' => 'https://old.example.company/',
						),
						array(
							'id'  => $image,
							'url' => wp_get_attachment_url( $image ) . '?download=1#view',
						),
					),
				),
			)
		);
		$file    = $this->export_from_elsewhere( array( $layout ) );
		$get_url = function ( $replace ) use ( $file, $image, $new ) {
			$result = $this->request(
				'import',
				array(
					'file'         => $file,
					'media'        => array( $image => $new ),
					'replaceLinks' => $replace,
				)
			)->get_data();

			return wp_list_pluck( $this->get_loop_attributes( get_post( $result['created'][0] )->post_content )['imagesQuery']['images'], 'url' );
		};

		$this->assertSame( 1, $this->request( 'prepare', array( 'file' => $file ) )->get_data()['layouts'][0]['links'] );
		$this->assertSame( array( 'https://old.example.com/about/?a=1#team', wp_get_attachment_url( $new ), 'https://old.example.company/', wp_get_attachment_url( $new ) . '?download=1#view' ), $get_url( false ) );
		$this->assertSame( array( home_url( '/about/?a=1#team' ), wp_get_attachment_url( $new ), 'https://old.example.company/', wp_get_attachment_url( $new ) . '?download=1#view' ), $get_url( true ) );
	}

	/**
	 * A file matches an attachment of the same content whatever number
	 * WordPress added to its name, and no other one, nor one whose caption or
	 * date the gallery would then show.
	 */
	public function test_matches_compare_the_content() {
		$first  = $this->upload( 'IMG_0001.png' );
		$second = $this->upload( 'IMG_0001.png', 'other' );
		$path   = get_attached_file( $first );
		$file   = static function ( $name, $path, $id ) {
			return array(
				'name'     => $name,
				'size'     => filesize( $path ),
				'checksum' => hash_file( 'crc32b', $path ),
				'title'    => get_post( $id )->post_title,
				'caption'  => get_post( $id )->post_excerpt,
			);
		};

		wp_update_post(
			array(
				'ID'           => $first,
				'post_excerpt' => 'North & <em>shore</em>',
				'post_date'    => '2020-02-03 04:05:06',
			)
		);

		$this->assertSame(
			array( array( $first ), array( $second ), array(), array(), array(), array( $first ), array() ),
			$this->request(
				'matches',
				array(
					'files' => array(
						$file( 'IMG_0001.png', $path, $first ),
						$file( 'IMG_0001.png', get_attached_file( $second ), $second ),
						$file( 'IMG_0002.png', $path, $first ),
						array_merge( $file( 'IMG_0001.png', $path, $first ), array( 'checksum' => '00000000' ) ),
						array_merge( $file( 'IMG_0001.png', $path, $first ), array( 'caption' => 'South shore' ) ),
						array_merge( $file( 'IMG_0001.png', $path, $first ), array( 'date' => '2020-02-03T04:05:06' ) ),
						array_merge( $file( 'IMG_0001.png', $path, $first ), array( 'date' => '2021-02-03T04:05:06' ) ),
					),
				)
			)->get_data()['matches']
		);
	}

	/**
	 * An upload a plugin compressed is still known as the file it came from,
	 * until someone crops it or had a day to replace it. It has the texts of the
	 * archive, not those of the photo's EXIF.
	 */
	public function test_a_compressed_upload_is_recognized() {
		$id      = $this->upload( 'photo.png' );
		$file    = array(
			'name'     => 'photo.png',
			'size'     => 5000,
			'checksum' => '0a1b2c3d',
			'title'    => 'It\'s "mine" \\ 1',
			'caption'  => '',
		);
		$request = new WP_REST_Request( 'POST', '/wp/v2/media' );
		$find    = function () use ( $file ) {
			return $this->request( 'matches', array( 'files' => array( $file ) ) )->get_data()['matches'][0];
		};

		$request->set_param( 'vpf_transfer', $file );
		wp_update_post(
			array(
				'ID'           => $id,
				'post_excerpt' => 'From EXIF',
			)
		);

		$this->assertSame( array(), $find() );

		do_action( 'rest_after_insert_attachment', get_post( $id ), $request, true );

		$this->assertSame( array( $id ), $find() );

		$record = get_post_meta( $id, Visual_Portfolio_Gallery_Transfer::FILE_META, true );

		update_post_meta( $id, Visual_Portfolio_Gallery_Transfer::FILE_META, array( 'time' => time() - 2 * DAY_IN_SECONDS ) + $record );
		$this->assertSame( array(), $find() );
		update_post_meta( $id, Visual_Portfolio_Gallery_Transfer::FILE_META, $record );

		$cropped = str_replace( 'photo.png', 'photo-e1700000000000.png', get_attached_file( $id ) );

		copy( get_attached_file( $id ), $cropped );
		update_attached_file( $id, $cropped );

		$this->assertSame( array(), $find() );
	}

	/**
	 * An image of the gallery the user cannot read is named, not dropped in silence.
	 */
	public function test_export_names_images_closed_to_the_user() {
		$hidden = $this->upload( 'hidden.png' );

		wp_update_post(
			array(
				'ID'          => $hidden,
				'post_parent' => self::factory()->post->create( array( 'post_status' => 'private' ) ),
			)
		);
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$data = $this->request(
			'export',
			array(
				'gallery' => array(
					'content' => $this->loop(
						array(
							'queryType'   => 'images',
							'imagesQuery' => array( 'images' => array( array( 'id' => $hidden ) ) ),
						)
					),
				),
			)
		)->get_data();

		$this->assertSame( array(), $data['media'] );
		$this->assertSame( array( '#' . $hidden ), $data['missing'] );
	}

	/**
	 * An address with a query of its own is found whole.
	 */
	public function test_a_link_to_a_file_with_a_version() {
		$image  = $this->upload( 'versioned.png' );
		$new    = $this->upload( 'versioned-new.png' );
		$layout = $this->create_layout(
			array(
				'queryType'   => 'images',
				'imagesQuery' => array(
					'images' => array(
						array(
							'id'  => $image,
							'url' => 'https://cdn.example.com/get?id=4',
						),
					),
				),
			)
		);
		$file   = $this->export( array( $layout ) );

		$file['media'][0]['url'] = 'https://cdn.example.com/get?id=4';

		$result = $this->request(
			'import',
			array(
				'file'  => $file,
				'media' => array( $image => $new ),
			)
		)->get_data();

		$this->assertSame( wp_get_attachment_url( $new ), $this->get_loop_attributes( get_post( $result['created'][0] )->post_content )['imagesQuery']['images'][0]['url'] );
	}

	/**
	 * A gallery sorted by the date of its images brings the dates.
	 */
	public function test_dates_travel_where_they_sort() {
		$image = $this->upload( 'dated.png' );

		wp_update_post(
			array(
				'ID'        => $image,
				'post_date' => '2020-02-03 04:05:06',
			)
		);

		$get_date = function ( $order ) use ( $image ) {
			$layout = $this->create_layout(
				array(
					'queryType'   => 'images',
					'imagesQuery' => array(
						'images'  => array( array( 'id' => $image ) ),
						'orderBy' => $order,
					),
				)
			);

			return $this->export( array( $layout ) )['media'][0]['date'] ?? null;
		};

		$this->assertSame( '2020-02-03T04:05:06', $get_date( 'date' ) );
		$this->assertNull( $get_date( 'default' ) );
	}

	/**
	 * A retry after a lost answer finds the layouts the first request made.
	 */
	public function test_a_retry_makes_no_second_layout() {
		$file   = $this->export( array( $this->create_layout( array( 'queryType' => 'images' ) ), $this->create_layout( array( 'queryType' => 'posts' ) ) ) );
		$import = function ( $id ) use ( $file ) {
			return $this->request(
				'import',
				array(
					'file'     => $file,
					'importId' => $id,
				)
			)->get_data()['created'];
		};
		$first  = $import( 'a' );

		$this->assertCount( 2, $first );
		$this->assertSame( $first, $import( 'a' ) );

		// What is gone since then is made again, the rest is not.
		wp_delete_post( $first[1], true );

		$again = $import( 'a' );

		$this->assertSame( $first[0], $again[0] );
		$this->assertNotSame( $first[1], $again[1] );
		$this->assertSame( array(), array_intersect( $again, $import( 'b' ) ) );
	}

	/**
	 * An image cropped in the media library travels cropped, while a photo
	 * WordPress scaled down travels as it was uploaded.
	 */
	public function test_a_cropped_image_travels_cropped() {
		$id       = $this->upload( 'photo.png' );
		$original = get_attached_file( $id );
		$get_size = function () use ( $id ) {
			return $this->export( array( $this->create_layout( array( 'imagesQuery' => array( 'images' => array( array( 'id' => $id ) ) ) ) ) ) )['media'][0]['sizes']['original'];
		};
		$attach   = static function ( $suffix, $content ) use ( $id, $original ) {
			$path = str_replace( '.png', $suffix . '.png', $original );

			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents
			file_put_contents( $path, $content );
			update_attached_file( $id, $path );
			wp_update_attachment_metadata( $id, array( 'original_image' => wp_basename( $original ) ) );
		};

		$attach( '-scaled', 'scaled' );
		$this->assertSame( filesize( $original ), $get_size() );

		$attach( '-e1700000000000', 'cropped' );
		$this->assertSame( strlen( 'cropped' ), $get_size() );
	}

	/**
	 * Files this site cannot take are named before the import.
	 */
	public function test_prepare_names_files_the_site_cannot_take() {
		$limit = static function () {
			return 1000;
		};
		$media = array(
			array(
				'id'   => 1,
				'name' => 'fits.png',
				'size' => 1000,
			),
			array(
				'id'   => 2,
				'name' => 'large.png',
				'size' => 1001,
			),
			array(
				'id'   => 3,
				'name' => 'program.exe',
				'size' => 1,
			),
		);

		add_filter( 'upload_size_limit', $limit );

		$facts = $this->request(
			'prepare',
			array(
				'file' => array(
					'type'    => 'visual-portfolio/saved-layouts',
					'version' => 2,
					'layouts' => array(),
					'media'   => $media,
				),
			)
		)->get_data();

		remove_filter( 'upload_size_limit', $limit );

		$this->assertSame(
			array(
				2 => 'size',
				3 => 'type',
			),
			(array) $facts['blocked']
		);
	}

	/**
	 * A file of another kind, or of a version this plugin does not know, is refused.
	 */
	public function test_other_files_are_refused() {
		$get_code = function ( $file ) {
			return $this->request( 'prepare', array( 'file' => $file ) )->get_data()['code'];
		};

		$this->assertSame( 'vpf_import_invalid', $get_code( array( 'type' => 'something-else' ) ) );
		$this->assertSame(
			'vpf_import_newer',
			$get_code(
				array(
					'type'    => 'visual-portfolio/saved-layouts',
					'version' => 3,
					'layouts' => array(),
				)
			)
		);
	}

	/**
	 * Nobody gets more than their account lets them do elsewhere.
	 */
	public function test_rights() {
		$image  = $this->upload( 'image.png' );
		$layout = $this->create_layout( array( 'queryType' => 'images' ) );
		$hidden = $this->upload( 'hidden.png' );

		wp_update_post(
			array(
				'ID'          => $hidden,
				'post_parent' => self::factory()->post->create( array( 'post_status' => 'private' ) ),
			)
		);

		$file     = array(
			'type'    => 'visual-portfolio/saved-layouts',
			'version' => 2,
			'layouts' => array(
				array(
					'kind'    => 'blocks',
					'content' => $this->loop(
						array(
							'queryType'   => 'images',
							'imagesQuery' => array(
								'images' => array(
									array(
										'id'     => 1,
										'imgUrl' => 'x',
									),
								),
							),
						)
					),
				),
			),
		);
		$statuses = function ( $role ) use ( $image, $hidden, $layout, $file ) {
			wp_set_current_user( self::factory()->user->create( array( 'role' => $role ) ) );

			$can_read = static function ( $id ) {
				return ( new Visual_Portfolio_Gallery_Transfer() )->can_read_file( array( 'id' => $id ) );
			};

			$shown = $this->request(
				'prepare',
				array(
					'file'  => $file,
					'media' => array( 1 => $hidden ),
				)
			);

			// The address of a file they cannot read.
			$this->assertSame( 'administrator' === $role, str_contains( wp_json_encode( $shown->get_data(), JSON_UNESCAPED_SLASHES ), 'hidden' ) );

			return array(
				'layout'  => $this->request( 'export', array( 'ids' => array( $layout ) ) )->get_status(),
				'gallery' => $this->request( 'export', array( 'gallery' => array( 'content' => '' ) ) )->get_status(),
				'matches' => $this->request( 'matches', array( 'files' => array() ) )->get_status(),
				'prepare' => $this->request( 'prepare', array( 'file' => $file ) )->get_status(),
				'import'  => $this->request( 'import', array( 'file' => $file ) )->get_status(),
				'file'    => $can_read( $image ),
				'hidden'  => $can_read( $hidden ),
			);
		};

		$this->assertSame(
			array(
				'layout'  => 200,
				'gallery' => 200,
				'matches' => 200,
				'prepare' => 200,
				'import'  => 200,
				'file'    => true,
				'hidden'  => true,
			),
			$statuses( 'administrator' )
		);
		$this->assertSame(
			array(
				'layout'  => 403,
				'gallery' => 200,
				'matches' => 200,
				'prepare' => 200,
				'import'  => 403,
				'file'    => false,
				'hidden'  => false,
			),
			$statuses( 'author' )
		);
		$this->assertSame(
			array(
				'layout'  => 403,
				'gallery' => 403,
				'matches' => 403,
				'prepare' => 200,
				'import'  => 403,
				'file'    => false,
				'hidden'  => false,
			),
			$statuses( 'contributor' )
		);
		$this->assertSame(
			array(
				'layout'  => 403,
				'gallery' => 403,
				'matches' => 403,
				'prepare' => 403,
				'import'  => 403,
				'file'    => false,
				'hidden'  => false,
			),
			$statuses( 'subscriber' )
		);
	}
}
