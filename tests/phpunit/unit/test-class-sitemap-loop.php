<?php
/**
 * Tests for the sitemap entries of the Gallery Loop family.
 *
 * @package Visual Portfolio
 */

/**
 * Loop sitemap test case.
 */
class ClassSitemapLoop extends WP_UnitTestCase {
	/**
	 * Attachment ids created for a test.
	 *
	 * @var array
	 */
	private $attachments = array();

	/**
	 * Create the given number of attachments.
	 *
	 * @param int $count - number of attachments.
	 *
	 * @return array Image entries, as the images source stores them.
	 */
	private function get_images( $count ) {
		$images = array();

		for ( $i = 0; $i < $count; $i++ ) {
			$id = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );

			$this->attachments[] = $id;

			$images[] = array(
				'id'    => $id,
				'title' => 'Loop image ' . ( $i + 1 ),
				'alt'   => 'Loop alt ' . ( $i + 1 ),
			);
		}

		return $images;
	}

	/**
	 * Serialize a Gallery Loop around the given item blocks.
	 *
	 * @param array $attrs       - loop attributes.
	 * @param array $item_blocks - block names inside the item template.
	 *
	 * @return string
	 */
	private function get_loop_markup( $attrs, $item_blocks ) {
		$items = '';

		foreach ( $item_blocks as $name ) {
			$items .= '<!-- wp:' . $name . ' /-->';
		}

		return sprintf(
			'<!-- wp:visual-portfolio/loop %1$s --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template -->%2$s<!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->',
			wp_json_encode( $attrs ),
			$items
		);
	}

	/**
	 * Sitemap images of a page holding the given content.
	 *
	 * @param string $content - post content.
	 *
	 * @return array
	 */
	private function get_sitemap_images( $content ) {
		$post_id = self::factory()->post->create(
			array(
				'post_type'    => 'page',
				'post_content' => $content,
			)
		);

		return ( new Visual_Portfolio_Sitemap() )->add_images_to_sitemap( array(), $post_id );
	}

	/**
	 * An images loop puts its pictures in the sitemap.
	 *
	 * @return void
	 */
	public function test_images_source_is_listed() {
		$images = $this->get_images( 2 );

		$entries = $this->get_sitemap_images(
			$this->get_loop_markup(
				array(
					'block_id'    => 'sitemap-images',
					'queryType'   => 'images',
					'imagesQuery' => array( 'images' => $images ),
				),
				array( 'visual-portfolio/item-image' )
			)
		);

		$this->assertCount( 2, $entries );
		$this->assertSame( 'Loop alt 1', $entries[0]['alt'] );
		$this->assertSame( 'Loop image 2', $entries[1]['title'] );
	}

	/**
	 * A Saved Layout lists images from each Gallery Loop, including nested loops.
	 *
	 * @return void
	 */
	public function test_block_saved_layout_lists_all_gallery_loops() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists' );
		}

		$images = $this->get_images( 2 );
		$first  = $this->get_loop_markup(
			array(
				'block_id'    => 'sitemap-layout-first',
				'queryType'   => 'images',
				'imagesQuery' => array( 'images' => array( $images[0] ) ),
			),
			array( 'visual-portfolio/item-image' )
		);
		$second = $this->get_loop_markup(
			array(
				'block_id'    => 'sitemap-layout-second',
				'queryType'   => 'images',
				'imagesQuery' => array( 'images' => array( $images[1] ) ),
			),
			array( 'visual-portfolio/item-cover' )
		);

		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => $first . '<!-- wp:group --><div class="wp-block-group">' . $second . '</div><!-- /wp:group -->',
			)
		);

		$entries = $this->get_sitemap_images( '<!-- wp:visual-portfolio/saved {"id":"' . $layout . '"} /-->' );

		$this->assertSame(
			array( wp_get_attachment_image_url( $images[0]['id'], 'full' ), wp_get_attachment_image_url( $images[1]['id'], 'full' ) ),
			array_column( $entries, 'src' )
		);
		$this->assertSame( 'Loop alt 1', $entries[0]['alt'] );
	}

	/**
	 * A classic Saved Layout is listed while visitors see it on the page.
	 *
	 * @return void
	 */
	public function test_classic_saved_layout_is_listed_while_published() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists' );
		}

		$images  = $this->get_images( 2 );
		$layout  = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_status' => 'publish',
				'meta_input'  => array(
					'vp_content_source' => 'images',
					'vp_images'         => $images,
				),
			)
		);
		$content = array(
			'<!-- wp:visual-portfolio/saved {"id":"' . $layout . '"} /-->',
			'<!-- wp:nk/visual-portfolio {"id":"' . $layout . '"} /-->',
			'<!-- wp:visual-portfolio/block {"id":"' . $layout . '"} /-->',
		);

		foreach ( $content as $block ) {
			$entries = $this->get_sitemap_images( $block );

			$this->assertSame(
				array( wp_get_attachment_image_url( $images[0]['id'], 'full' ), wp_get_attachment_image_url( $images[1]['id'], 'full' ) ),
				array_column( $entries, 'src' )
			);
			$this->assertSame( array( 'Loop alt 1', 'Loop alt 2' ), array_column( $entries, 'alt' ) );
		}

		foreach ( array( 'draft', 'private', 'trash' ) as $status ) {
			wp_update_post(
				array(
					'ID'          => $layout,
					'post_status' => $status,
				)
			);

			foreach ( $content as $block ) {
				$this->assertSame( array(), $this->get_sitemap_images( $block ), $status );
			}
		}
	}

	/**
	 * The Saved Layout block shows its layout whatever other attributes it
	 * holds, and nothing without one.
	 *
	 * @return void
	 */
	public function test_saved_layout_block_lists_only_its_layout() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists' );
		}

		$source = static function ( $name ) {
			return array( array( 'imgUrl' => 'https://example.test/' . $name . '.jpg' ) );
		};
		$layout = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_status' => 'publish',
				'meta_input'  => array(
					'vp_content_source' => 'images',
					'vp_images'         => $source( 'layout' ),
				),
			)
		);
		$attrs  = array(
			'content_source' => 'images',
			'images'         => $source( 'attribute' ),
		);

		$this->assertSame(
			array( 'https://example.test/layout.jpg' ),
			array_column( $this->get_sitemap_images( '<!-- wp:visual-portfolio/saved ' . wp_json_encode( array( 'id' => (string) $layout ) + $attrs ) . ' /-->' ), 'src' )
		);
		$this->assertSame( array(), $this->get_sitemap_images( '<!-- wp:visual-portfolio/saved ' . wp_json_encode( $attrs ) . ' /-->' ) );
		$this->assertSame( array(), $this->get_sitemap_images( '<!-- wp:visual-portfolio/saved ' . wp_json_encode( array( 'block_id' => 'own' ) + $attrs ) . ' /-->' ) );
	}

	/**
	 * A synced loop lists what its layout renders, not its own saved blocks.
	 *
	 * @return void
	 */
	public function test_synced_loop_follows_its_layout() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists' );
		}

		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => $this->get_loop_markup( array( 'queryType' => 'images' ), array( 'visual-portfolio/item-title' ) ),
			)
		);

		$entries = $this->get_sitemap_images(
			$this->get_loop_markup(
				array(
					'block_id'    => 'sitemap-synced',
					'queryType'   => 'images',
					'imagesQuery' => array( 'images' => $this->get_images( 1 ) ),
					'savedLayout' => array( 'id' => $layout ),
				),
				array( 'visual-portfolio/item-image' )
			)
		);

		$this->assertSame( array(), $entries );
	}

	/**
	 * A synced template can remove an inserted gallery from a Saved Layout.
	 *
	 * @return void
	 */
	public function test_block_saved_layout_skips_gallery_removed_by_sync() {
		$source = array(
			'queryType'   => 'images',
			'imagesQuery' => array( 'images' => array( array( 'imgUrl' => 'https://example.test/visible.jpg' ) ) ),
		);

		$template = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => $this->get_loop_markup( $source, array( 'visual-portfolio/item-image' ) ),
			)
		);

		$loop = $this->get_loop_markup( array_merge( $source, array( 'savedLayout' => array( 'id' => $template ) ) ), array() );
		$loop = str_replace(
			'<!-- /wp:visual-portfolio/item-template -->',
			'<!-- wp:visual-portfolio/saved {"id":"' . $template . '"} /--><!-- /wp:visual-portfolio/item-template -->',
			$loop
		);

		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => $loop,
			)
		);

		$entries = $this->get_sitemap_images( '<!-- wp:visual-portfolio/saved {"id":"' . $layout . '"} /-->' );

		$this->assertSame( array( 'https://example.test/visible.jpg' ), array_column( $entries, 'src' ) );
	}

	/**
	 * A loop nested inside another block is found as well.
	 *
	 * @return void
	 */
	public function test_nested_loop_is_found() {
		$images = $this->get_images( 1 );

		$loop = $this->get_loop_markup(
			array(
				'block_id'    => 'sitemap-nested',
				'queryType'   => 'images',
				'imagesQuery' => array( 'images' => $images ),
			),
			array( 'visual-portfolio/item-cover' )
		);

		$entries = $this->get_sitemap_images(
			'<!-- wp:group --><div class="wp-block-group">' . $loop . '</div><!-- /wp:group -->'
		);

		$this->assertCount( 1, $entries );
	}

	/**
	 * A loop that renders no image tells the sitemap nothing.
	 *
	 * @return void
	 */
	public function test_loop_without_an_image_block_is_skipped() {
		$images = $this->get_images( 2 );

		$entries = $this->get_sitemap_images(
			$this->get_loop_markup(
				array(
					'block_id'    => 'sitemap-titles-only',
					'queryType'   => 'images',
					'imagesQuery' => array( 'images' => $images ),
				),
				array( 'visual-portfolio/item-title' )
			)
		);

		$this->assertSame( array(), $entries );
	}

	/**
	 * Restricted galleries add no entries.
	 *
	 * @return void
	 */
	public function test_restricted_galleries_are_not_listed() {
		$markup = $this->get_loop_markup(
			array(
				'block_id'    => 'sitemap-gated',
				'queryType'   => 'images',
				'imagesQuery' => array( 'images' => $this->get_images( 1 ) ),
				'sourceQuery' => array( 'protection' => array( 'age' => true ) ),
			),
			array( 'visual-portfolio/item-image' )
		);

		// Visual Portfolio Pro maps the protection itself, so the gated loop is already left out.
		$this->assertCount( visual_portfolio()->is_pro() ? 0 : 1, $this->get_sitemap_images( $markup ) );

		$post_id = self::factory()->post->create(
			array(
				'post_type'     => 'page',
				'post_content'  => $markup,
				'post_password' => 'secret',
			)
		);

		$this->assertSame( array(), ( new Visual_Portfolio_Sitemap() )->add_images_to_sitemap( array(), $post_id ) );

		// The options Visual Portfolio Pro maps a loop's protection to.
		$gate = static function ( $legacy, $query_type, $source_query ) {
			if ( ! empty( $source_query['protection']['age'] ) ) {
				$legacy['age_protection'] = true;
			}

			if ( ! empty( $source_query['protection']['password'] ) ) {
				$legacy['password_protection']          = true;
				$legacy['password_protection_password'] = $source_query['protection']['passwordText'];
			}

			return $legacy;
		};

		add_filter( 'vpf_convert_loop_source_attributes', $gate, 10, 3 );

		try {
			$this->assertSame( array(), $this->get_sitemap_images( $markup ) );
			$this->assertSame( array(), $this->get_sitemap_images( str_replace( '{"age":true}', '{"password":true,"passwordText":"0"}', $markup ) ) );

			$open = $this->get_loop_markup(
				array(
					'block_id'    => 'sitemap-open',
					'queryType'   => 'images',
					'imagesQuery' => array( 'images' => $this->get_images( 1 ) ),
				),
				array( 'visual-portfolio/item-image' )
			);
			$this->assertCount( 1, $this->get_sitemap_images( $open ) );
			$this->assertSame( array(), $this->get_sitemap_images( str_replace( '<!-- /wp:visual-portfolio/item-template -->', $open . '<!-- /wp:visual-portfolio/item-template -->', $markup ) ) );
		} finally {
			remove_filter( 'vpf_convert_loop_source_attributes', $gate, 10 );
		}
	}

	/**
	 * A gallery hidden in the editor, alone or with its group, adds no entries.
	 *
	 * @return void
	 */
	public function test_hidden_galleries_are_not_listed() {
		$loop   = array(
			'block_id'    => 'sitemap-hidden',
			'queryType'   => 'images',
			'imagesQuery' => array( 'images' => $this->get_images( 1 ) ),
		);
		$hidden = array( 'metadata' => array( 'blockVisibility' => false ) );
		$shown  = $this->get_loop_markup( $loop, array( 'visual-portfolio/item-image' ) );

		$this->assertCount( 1, $this->get_sitemap_images( $shown ) );
		$this->assertSame( array(), $this->get_sitemap_images( $this->get_loop_markup( $loop + $hidden, array( 'visual-portfolio/item-image' ) ) ) );
		$this->assertSame( array(), $this->get_sitemap_images( '<!-- wp:group ' . wp_json_encode( $hidden ) . ' --><div class="wp-block-group">' . $shown . '</div><!-- /wp:group -->' ) );
	}

	/**
	 * A posts loop adds nothing: those posts are in the sitemap already.
	 *
	 * @return void
	 */
	public function test_posts_source_is_not_duplicated() {
		$images = $this->get_images( 1 );

		self::factory()->post->create_many(
			3,
			array( 'meta_input' => array( '_thumbnail_id' => $images[0]['id'] ) )
		);

		$entries = $this->get_sitemap_images(
			$this->get_loop_markup(
				array(
					'block_id'   => 'sitemap-posts',
					'queryType'  => 'posts',
					'postsQuery' => array( 'source' => 'post' ),
				),
				array( 'visual-portfolio/item-image' )
			)
		);

		$this->assertSame( array(), $entries );
	}
}
