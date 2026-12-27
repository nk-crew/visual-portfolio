<?php
/**
 * Tests for building and changing Gallery Loops outside the editor.
 *
 * @package Visual Portfolio
 */

require_once dirname( __DIR__ ) . '/trait-loop-blocks.php';

/**
 * Test case for Visual_Portfolio_Loop_Gallery.
 */
class Test_Class_Loop_Gallery extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Image attachments.
	 *
	 * @var array
	 */
	private static $image_ids = array();

	/**
	 * Create the images once.
	 *
	 * @param WP_UnitTest_Factory $factory - factory.
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		for ( $i = 0; $i < 4; $i++ ) {
			self::$image_ids[] = $factory->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
		}
	}

	/**
	 * Skip without the loop family.
	 */
	public function set_up() {
		parent::set_up();
		$this->skip_without_loop_blocks();
	}

	/**
	 * An images source of the first images.
	 *
	 * @param int $count - how many images.
	 *
	 * @return array
	 */
	private function images_source( $count ) {
		return array(
			'type'   => 'images',
			'images' => array_map(
				function ( $id ) {
					return array( 'id' => $id );
				},
				array_slice( self::$image_ids, 0, $count )
			),
		);
	}

	/**
	 * Every block of a tree, flat.
	 *
	 * @param array $blocks - blocks.
	 *
	 * @return array
	 */
	private function flatten( $blocks ) {
		$flat = array();

		foreach ( $blocks as $block ) {
			$flat[] = $block;
			$flat   = array_merge( $flat, $this->flatten( $block['innerBlocks'] ) );
		}

		return $flat;
	}

	/**
	 * Image ids of a loop.
	 *
	 * @param array $loop - loop block.
	 *
	 * @return array
	 */
	private function image_ids( $loop ) {
		return array_map( 'intval', array_column( $loop['attrs']['imagesQuery']['images'], 'id' ) );
	}

	/**
	 * A published block-based Saved Layout: a masonry of four columns whose
	 * pictures open the lightbox.
	 *
	 * @param string $status - post status.
	 *
	 * @return int layout id.
	 */
	private function create_saved_layout( $status = 'publish' ) {
		// The test case resets the post types after every test.
		if ( ! post_type_exists( Visual_Portfolio_Saved_Layouts::POST_TYPE ) ) {
			register_post_type( Visual_Portfolio_Saved_Layouts::POST_TYPE, array( 'map_meta_cap' => true ) );
		}

		// Messages name a layout the user may read by its title.
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );

		$loop = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-masonry-classic',
			array(
				'source'   => $this->images_source( 1 ),
				'settings' => array( 'columns' => 4 ),
			),
			array()
		);

		// Saving gives the item blocks their sync keys.
		return self::factory()->post->create(
			array(
				'post_type'    => Visual_Portfolio_Saved_Layouts::POST_TYPE,
				'post_status'  => $status,
				'post_title'   => 'Studio & Co',
				'post_content' => serialize_block( $loop ),
			)
		);
	}

	/**
	 * A grid loop of three columns synced with a layout.
	 *
	 * @param int $layout - layout id.
	 *
	 * @return array loop block.
	 */
	private function synced_loop( $layout ) {
		$loop = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-grid-classic',
			array(
				'source'   => $this->images_source( 2 ),
				'settings' => array( 'columns' => 3 ),
			),
			array()
		);

		return Visual_Portfolio_Loop_Gallery::update( $loop, array( 'saved_layout' => $layout ), array( $loop ) );
	}

	/**
	 * The attributes of the first block of a name in a loop.
	 *
	 * @param array  $loop - loop block.
	 * @param string $name - block name.
	 *
	 * @return array
	 */
	private function attrs_of( $loop, $name ) {
		return array_values( wp_list_filter( $this->flatten( $loop['innerBlocks'] ), array( 'blockName' => $name ) ) )[0]['attrs'];
	}

	/**
	 * Loops are found inside groups and columns, and one saved without an id
	 * is named by its position.
	 */
	public function test_finds_nested_loops_and_names_loops_without_id() {
		$blocks = parse_blocks(
			'<!-- wp:visual-portfolio/loop {"block_id":"first","queryType":"images"} --><div class="vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->' .
			'<!-- wp:group --><div class="wp-block-group"><!-- wp:columns --><div class="wp-block-columns"><!-- wp:column --><div class="wp-block-column">' .
			'<!-- wp:visual-portfolio/loop {"queryType":"posts"} --><div class="vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->' .
			'</div><!-- /wp:column --></div><!-- /wp:columns --></div><!-- /wp:group -->'
		);

		$found = Visual_Portfolio_Loop_Gallery::find_loops( $blocks );

		$this->assertCount( 2, $found );
		$this->assertSame( array( 1, 0, 0, 0 ), $found[1]['path'] );
		$this->assertSame( 'first', $found[0]['gallery_id'] );
		$this->assertSame( 'loop-2', $found[1]['gallery_id'] );
		$this->assertSame( 'posts', Visual_Portfolio_Loop_Gallery::find_loop( $blocks, 'loop-2' )['block']['attrs']['queryType'] );
		$this->assertNull( Visual_Portfolio_Loop_Gallery::find_loop( $blocks, 'loop-3' ) );
	}

	/**
	 * Every shipped layout, given images, starts the way the editor's setup
	 * starts it: lightbox clicks, no pagination, every image on one page.
	 */
	public function test_every_layout_with_images_gets_the_editor_defaults() {
		$layouts = Visual_Portfolio_Loop_Gallery::get_layouts();

		$this->assertGreaterThanOrEqual( 14, count( $layouts ) );

		foreach ( array_keys( $layouts ) as $slug ) {
			$loop = Visual_Portfolio_Loop_Gallery::create( $slug, array( 'source' => $this->images_source( 3 ) ), array() );
			$flat = $this->flatten( $loop['innerBlocks'] );

			$this->assertSame( 'images', $loop['attrs']['queryType'], $slug );
			$this->assertSame( -1, $loop['attrs']['baseQuery']['perPage'], $slug );
			$this->assertSame( array_slice( self::$image_ids, 0, 3 ), $this->image_ids( $loop ), $slug );
			$this->assertSame( get_post_field( 'post_title', self::$image_ids[0], 'raw' ), $loop['attrs']['imagesQuery']['images'][0]['title'], $slug );
			$this->assertNotContains( Visual_Portfolio_Loop_Gallery::PAGINATION, array_column( $flat, 'blockName' ), $slug );

			foreach ( $flat as $block ) {
				if ( in_array( $block['blockName'], Visual_Portfolio_Loop_Gallery::CLICKABLE, true ) ) {
					$this->assertSame( 'popup', $block['attrs']['clickAction'], $slug );
				}
			}

			$reparsed = parse_blocks( serialize_block( $loop ) );
			$this->assertSame( $loop['attrs'], $reparsed[0]['attrs'], $slug );
		}
	}

	/**
	 * A new loop takes ids no other loop of the post has, even when the post
	 * already holds a loop from the same layout.
	 */
	public function test_new_loop_gets_ids_free_in_the_post() {
		$first  = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-masonry-classic', array( 'source' => $this->images_source( 1 ) ), array() );
		$blocks = array(
			array_merge( $first, array( 'attrs' => array_merge( $first['attrs'], array( 'block_id' => 'vppatmasonryclassic' ) ) ) ),
		);
		$second = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-masonry-classic', array( 'source' => $this->images_source( 1 ) ), $blocks );

		$this->assertSame( 1, $first['attrs']['queryId'] );
		$this->assertSame( 2, $second['attrs']['queryId'] );
		$this->assertNotSame( 'vppatmasonryclassic', $second['attrs']['block_id'] );
		$this->assertMatchesRegularExpression( '/^[a-f0-9]{8}$/', $second['attrs']['block_id'] );
	}

	/**
	 * A posts source maps onto the posts query, and a lightbox click on a
	 * posts gallery becomes a link to the item.
	 */
	public function test_posts_source_maps_to_posts_query() {
		$loop = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-masonry-classic',
			array(
				'source' => array(
					'type'  => 'posts',
					'ids'   => array( 12, 7 ),
					'terms' => array( 3 ),
				),
			),
			array()
		);

		$this->assertSame( 'posts', $loop['attrs']['queryType'] );
		$this->assertSame( 'ids', $loop['attrs']['postsQuery']['source'] );

		// A posts layout given no post type starts on posts, like any other.
		$classic = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-posts-classic', array( 'source' => array( 'type' => 'posts' ) ), array() );
		$this->assertSame( 'post', $classic['attrs']['postsQuery']['source'] );
		$this->assertSame( array( 12, 7 ), $loop['attrs']['postsQuery']['ids'] );
		$this->assertSame( array( 3 ), $loop['attrs']['postsQuery']['taxonomies'] );
		$this->assertSame( 'post__in', $loop['attrs']['postsQuery']['orderBy'] );

		$image = $this->flatten( $loop['innerBlocks'] );
		$image = array_values( wp_list_filter( $image, array( 'blockName' => 'visual-portfolio/item-image' ) ) );
		$this->assertSame( 'url', $image[0]['attrs']['clickAction'] );

		$described = Visual_Portfolio_Loop_Gallery::describe( $loop );
		$this->assertSame( array( 12, 7 ), $described['source']['ids'] );
		$this->assertSame( 'ids', $described['source']['query'] );
		$this->assertArrayNotHasKey( 'post_type', $described['source'] );
		$this->assertFalse( $described['settings']['lightbox'] );

		// A change of the order alone keeps the rest of the query.
		$updated = Visual_Portfolio_Loop_Gallery::update(
			$loop,
			array(
				'source' => array(
					'type'  => 'posts',
					'order' => 'asc',
				),
			),
			array( $loop )
		);

		$this->assertSame(
			array_merge( $loop['attrs']['postsQuery'], array( 'order' => 'asc' ) ),
			$updated['attrs']['postsQuery']
		);

		// A post type given alone leaves the manual selection.
		$typed = Visual_Portfolio_Loop_Gallery::update(
			$loop,
			array(
				'source' => array(
					'type'      => 'posts',
					'post_type' => 'page',
				),
			),
			array( $loop )
		);

		$this->assertSame( 'page', $typed['attrs']['postsQuery']['source'] );
		$this->assertSame( array(), $typed['attrs']['postsQuery']['ids'] );
		$this->assertSame( 'post_date', $typed['attrs']['postsQuery']['orderBy'] );
	}

	/**
	 * Leaving images for posts does not put every post on one page.
	 */
	public function test_images_to_posts_restores_paging() {
		$loop    = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-grid-classic', array( 'source' => $this->images_source( 1 ) ), array() );
		$updated = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'source' => array( 'type' => 'posts' ) ), array( $loop ) );

		$this->assertSame( 6, $updated['attrs']['baseQuery']['perPage'] );
		$this->assertContains( Visual_Portfolio_Loop_Gallery::PAGINATION, array_column( $updated['innerBlocks'], 'blockName' ) );

		// A layout named in the same call brings its own blocks, pagination or not.
		$relaid = Visual_Portfolio_Loop_Gallery::update(
			$loop,
			array(
				'layout' => 'visual-portfolio/gallery-posts-classic',
				'source' => array( 'type' => 'posts' ),
			),
			array( $loop )
		);
		$this->assertNotContains( Visual_Portfolio_Loop_Gallery::PAGINATION, array_column( $relaid['innerBlocks'], 'blockName' ) );

		// Every item on one page needs no pagination.
		$all = Visual_Portfolio_Loop_Gallery::update(
			$loop,
			array(
				'source'   => array( 'type' => 'posts' ),
				'settings' => array( 'per_page' => -1 ),
			),
			array( $loop )
		);
		$this->assertNotContains( Visual_Portfolio_Loop_Gallery::PAGINATION, array_column( $all['innerBlocks'], 'blockName' ) );
		$this->assertSame( 'post', $updated['attrs']['postsQuery']['source'] );
		$this->assertSame( $this->image_ids( $loop ), $this->image_ids( $updated ) );
	}

	/**
	 * A new layout replaces what draws the items and keeps the gallery: its
	 * ids, its source and its images.
	 */
	public function test_layout_change_keeps_ids_and_source() {
		$loop    = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-masonry-classic',
			array(
				'source'   => $this->images_source( 2 ),
				'settings' => array(
					'columns'  => 5,
					'lightbox' => false,
					'per_page' => 8,
				),
			),
			array()
		);
		$updated = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'layout' => 'visual-portfolio/gallery-tiles-mosaic' ), array( $loop ) );
		$grid    = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'layout' => 'visual-portfolio/gallery-grid-classic' ), array( $loop ) );

		// Pictures that open their own link keep doing so.
		$linked = Visual_Portfolio_Loop_Gallery::update(
			Visual_Portfolio_Loop_Gallery::update( $loop, array(), array( $loop ) ),
			array( 'layout' => 'visual-portfolio/gallery-grid-classic' ),
			array( $loop )
		);
		$linked['attrs']['metadata']['name']                               = 'Studio gallery';
		$linked['innerBlocks'][0]['innerBlocks'][0]['attrs']['clickAction'] = 'url';
		$linked['innerBlocks'][0]['innerBlocks'][0]['attrs']['linkTarget']  = '_blank';
		$linked['innerBlocks'][0]['innerBlocks'][0]['attrs']['rel']         = 'nofollow';
		$relaid = Visual_Portfolio_Loop_Gallery::update( $linked, array( 'layout' => 'visual-portfolio/gallery-masonry-classic' ), array( $linked ) );
		$this->assertSame( 'url', $relaid['innerBlocks'][0]['innerBlocks'][0]['attrs']['clickAction'] );
		$this->assertSame( '_blank', $relaid['innerBlocks'][0]['innerBlocks'][0]['attrs']['linkTarget'] ?? null );
		$this->assertSame( 'nofollow', $relaid['innerBlocks'][0]['innerBlocks'][0]['attrs']['rel'] ?? null );
		$this->assertSame( 'Studio gallery', $relaid['attrs']['metadata']['name'] );

		$this->assertSame(
			array(
				'per_page' => 8,
				'lightbox' => false,
				'columns'  => 5,
			),
			Visual_Portfolio_Loop_Gallery::describe( $grid )['settings']
		);

		$this->assertSame( $loop['attrs']['block_id'], $updated['attrs']['block_id'] );
		$this->assertSame( $loop['attrs']['queryId'], $updated['attrs']['queryId'] );
		$this->assertSame( $this->image_ids( $loop ), $this->image_ids( $updated ) );
		$this->assertSame( 'tiles', Visual_Portfolio_Loop_Gallery::describe( $updated )['layout_type'] );

		$this->assertSame( $loop['innerContent'][0], $updated['innerContent'][0] );
		$this->assertSame( end( $loop['innerContent'] ), end( $updated['innerContent'] ) );
	}

	/**
	 * A new layout keeps the pagination a gallery has, or stays without one,
	 * as the editor's Change layout does.
	 */
	public function test_layout_change_keeps_the_pagination() {
		$names = function ( $loop ) {
			return array_column( $loop['innerBlocks'], 'blockName' );
		};

		$paged = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-posts-paged', array( 'source' => array( 'type' => 'posts' ) ), array() );
		$cards = Visual_Portfolio_Loop_Gallery::update( $paged, array( 'layout' => 'visual-portfolio/gallery-posts-classic' ), array( $paged ) );

		$this->assertContains( 'visual-portfolio/loop-pagination', $names( $cards ) );

		$unpaged = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-posts-classic', array( 'source' => array( 'type' => 'posts' ) ), array() );
		$relaid  = Visual_Portfolio_Loop_Gallery::update( $unpaged, array( 'layout' => 'visual-portfolio/gallery-posts-paged' ), array( $unpaged ) );

		$this->assertNotContains( 'visual-portfolio/loop-pagination', $names( $relaid ) );

		$blocks = parse_blocks( '<!-- wp:visual-portfolio/loop {"queryType":"images","baseQuery":{"perPage":4}} --><div class="vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-image {"clickAction":"url"} /--><!-- /wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/loop-pagination /--></div><!-- /wp:visual-portfolio/loop -->' );
		$images = Visual_Portfolio_Loop_Gallery::update( $blocks[0], array( 'layout' => 'visual-portfolio/gallery-tiles-mosaic' ), $blocks );

		$this->assertContains( 'visual-portfolio/loop-pagination', $names( $images ) );
		$this->assertSame( 4, $images['attrs']['baseQuery']['perPage'] );
		$this->assertSame( 'url', $images['innerBlocks'][0]['innerBlocks'][0]['attrs']['clickAction'] );
	}

	/**
	 * Wrapped pagination belongs to its nearest gallery when a layout changes.
	 */
	public function test_layout_change_keeps_only_the_gallerys_own_nested_pagination() {
		$pagination = '<!-- wp:visual-portfolio/loop-pagination {"showArrow":false} --><div><!-- wp:visual-portfolio/loop-pagination-trigger {"triggerType":"infinite"} /--></div><!-- /wp:visual-portfolio/loop-pagination -->';
		$other_page = '<!-- wp:visual-portfolio/loop-pagination {"showLabel":false} /-->';
		$nested     = '<!-- wp:visual-portfolio/loop --><div>' . $other_page . '</div><!-- /wp:visual-portfolio/loop -->';
		$paragraph  = '<!-- wp:paragraph --><p>Keep this paragraph.</p><!-- /wp:paragraph -->';
		$pattern    = '<!-- wp:visual-portfolio/loop --><div><!-- wp:group --><div>' . $other_page . $paragraph . $nested . '</div><!-- /wp:group --></div><!-- /wp:visual-portfolio/loop -->';
		$slug       = 'visual-portfolio/test-wrapped-pagination';

		register_block_pattern(
			$slug,
			array(
				'title'      => 'Wrapped pagination',
				'blockTypes' => array( Visual_Portfolio_Loop_Gallery::LOOP ),
				'content'    => $pattern,
			)
		);

		try {
			foreach ( array( $pagination, '' ) as $own_page ) {
				$blocks  = parse_blocks( '<!-- wp:visual-portfolio/loop {"baseQuery":{"perPage":2}} --><div><!-- wp:group --><div>' . $own_page . $nested . '</div><!-- /wp:group --></div><!-- /wp:visual-portfolio/loop -->' );
				$updated = Visual_Portfolio_Loop_Gallery::update( $blocks[0], array( 'layout' => $slug ), $blocks );

				$this->assertSame( 2, $updated['attrs']['baseQuery']['perPage'] );

				$reparsed = parse_blocks( serialize_block( $updated ) )[0];
				$group    = '<!-- wp:group --><div>' . $paragraph . $nested . '</div><!-- /wp:group -->';

				$this->assertSame( parse_blocks( $group . $own_page ), $reparsed['innerBlocks'] );
			}
		} finally {
			unregister_block_pattern( $slug );
		}
	}

	/**
	 * A gallery without a picture block gets the source's click default and keeps its pagination.
	 */
	public function test_layout_change_keeps_pagination_without_a_picture_block() {
		$blocks = parse_blocks( '<!-- wp:visual-portfolio/loop {"queryType":"images","baseQuery":{"perPage":4}} --><div class="vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-title /--><!-- /wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/loop-pagination /--></div><!-- /wp:visual-portfolio/loop -->' );
		$images = Visual_Portfolio_Loop_Gallery::update( $blocks[0], array( 'layout' => 'visual-portfolio/gallery-tiles-mosaic' ), $blocks );

		$this->assertContains( 'visual-portfolio/loop-pagination', array_column( $images['innerBlocks'], 'blockName' ) );
		$this->assertSame( 4, $images['attrs']['baseQuery']['perPage'] );
		$this->assertSame( 'popup', $this->attrs_of( $images, 'visual-portfolio/item-image' )['clickAction'] );
	}

	/**
	 * A loop saved with no inner blocks takes a layout's blocks inside its
	 * wrapper, not after it.
	 */
	public function test_layout_change_fills_an_empty_loop() {
		$blocks  = parse_blocks( '<!-- wp:visual-portfolio/loop {"queryType":"images"} --><div class="vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->' );
		$updated = Visual_Portfolio_Loop_Gallery::update( $blocks[0], array( 'layout' => 'visual-portfolio/gallery-grid-classic' ), $blocks );
		$markup  = serialize_block( $updated );

		$this->assertStringStartsWith( '<!-- wp:visual-portfolio/loop', $markup );
		$this->assertMatchesRegularExpression( '#<div class="vp-block-loop"><!-- wp:visual-portfolio/item-template.*</div><!-- /wp:visual-portfolio/loop -->$#s', $markup );
		$this->assertNotEmpty( $updated['attrs']['block_id'] );
		$this->assertSame( 1, $updated['attrs']['queryId'] );
	}

	/**
	 * Images are added once, removed by id, and reordered with the ones the
	 * order leaves out kept after it; the same call twice equals one call.
	 */
	public function test_image_operations_are_repeatable() {
		list( $a, $b, $c, $d ) = self::$image_ids;

		$loop  = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-grid-classic', array( 'source' => $this->images_source( 3 ) ), array() );
		$input = array(
			'add_images'    => array( array( 'id' => $d ), array( 'id' => $a ) ),
			'remove_images' => array( $b ),
			'order'         => array( $d, 999999, $d ),
		);

		$once  = Visual_Portfolio_Loop_Gallery::update( $loop, $input, array( $loop ) );
		$twice = Visual_Portfolio_Loop_Gallery::update( $once, $input, array( $once ) );

		$this->assertSame( array( $d, $a, $c ), $this->image_ids( $once ) );
		$this->assertSame( serialize_block( $once ), serialize_block( $twice ) );
	}

	/**
	 * The gallery of a ready project page shows every image it is filled with,
	 * not the number its preview draws.
	 */
	public function test_images_fill_the_gallery_of_a_project_page() {
		$pattern = WP_Block_Patterns_Registry::get_instance()->get_registered( 'visual-portfolio/project-story' );
		$blocks  = parse_blocks( $pattern['content'] );
		$loop    = Visual_Portfolio_Loop_Gallery::find_loops( $blocks )[0]['block'];
		$added   = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'add_images' => $this->images_source( 2 )['images'] ), $blocks );

		$this->assertSame( -1, $added['attrs']['baseQuery']['perPage'] );
		$this->assertArrayNotHasKey( 'startLayout', $added['attrs'] );

		$input = array(
			'source'   => $this->images_source( 2 ),
			'settings' => array( 'per_page' => 3 ),
		);

		$this->assertSame( 3, Visual_Portfolio_Loop_Gallery::update( $loop, $input, $blocks )['attrs']['baseQuery']['perPage'] );

		// Without images it still waits for them.
		$this->assertArrayHasKey( 'startLayout', Visual_Portfolio_Loop_Gallery::update( $loop, array( 'add_images' => array() ), $blocks )['attrs'] );
	}

	/**
	 * An explicit order turns off the sort a gallery had, which would
	 * reorder the images again on the page.
	 */
	public function test_explicit_order_turns_off_sorting() {
		$loop = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-grid-classic', array( 'source' => $this->images_source( 2 ) ), array() );

		$loop['attrs']['imagesQuery']['orderBy'] = 'image_title';
		$loop['attrs']['imagesQuery']['order']   = 'desc';

		$updated = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'order' => array( self::$image_ids[1] ) ), array( $loop ) );

		$this->assertSame( 'default', $updated['attrs']['imagesQuery']['orderBy'] );
		$this->assertSame( 'asc', $updated['attrs']['imagesQuery']['order'] );
	}

	/**
	 * Of two loops sharing ids, the first keeps them and a later one gets its
	 * own when written, as the editor does; the shared id keeps naming the
	 * first loop, so a retry changes the same gallery.
	 */
	public function test_shared_ids_stay_with_the_first_loop() {
		$markup = '<!-- wp:visual-portfolio/loop {"block_id":"same","queryId":1,"queryType":"posts"} --><div class="vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->';
		$blocks = parse_blocks( $markup . $markup );

		$first = Visual_Portfolio_Loop_Gallery::find_loop( $blocks, 'same' );
		$this->assertSame( 0, $first['index'] );

		$kept = Visual_Portfolio_Loop_Gallery::update( $first['block'], array( 'settings' => array( 'per_page' => 3 ) ), $blocks, 0 );
		$this->assertSame( 'same', $kept['attrs']['block_id'] );
		$this->assertSame( 1, $kept['attrs']['queryId'] );

		// The second holder is reached by its position.
		$second = Visual_Portfolio_Loop_Gallery::find_loop( $blocks, 'loop-2' );
		$this->assertSame( 1, $second['index'] );

		$renamed = Visual_Portfolio_Loop_Gallery::update( $second['block'], array( 'settings' => array( 'per_page' => 3 ) ), $blocks, 1 );
		$this->assertNotSame( 'same', $renamed['attrs']['block_id'] );
		$this->assertSame( 2, $renamed['attrs']['queryId'] );

		$content = Visual_Portfolio_Loop_Gallery::replace_in_content( $markup . $markup, 1, $second['block'], $renamed );
		$this->assertStringStartsWith( $markup, $content );

		// The legacy gallery block holds ids the same way, so the loop after it
		// is named by its position until a write gives it an id of its own.
		$legacy = parse_blocks( '<!-- wp:visual-portfolio/block {"block_id":"same"} /-->' . $markup );
		$this->assertSame( 'loop-1', Visual_Portfolio_Loop_Gallery::find_loops( $legacy )[0]['gallery_id'] );

		$counted = Visual_Portfolio_Loop_Gallery::update( $legacy[1], array( 'settings' => array( 'per_page' => 3 ) ), $legacy, 0 );
		$this->assertNotSame( 'same', $counted['attrs']['block_id'] );

		// A stored id that reads like a position is a position.
		$literal = parse_blocks( str_replace( '"same"', '"loop-2"', $markup ) . '<!-- wp:visual-portfolio/loop {"queryType":"posts"} --><div class="vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->' );
		$this->assertSame( array( 'loop-1', 'loop-2' ), array_column( Visual_Portfolio_Loop_Gallery::find_loops( $literal ), 'gallery_id' ) );
		$this->assertSame( 1, Visual_Portfolio_Loop_Gallery::find_loop( $literal, 'loop-2' )['index'] );
	}

	/**
	 * Loops saved the way the editor saves them: attributes at their default
	 * left out, and a loop inside another loop.
	 */
	public function test_editor_shaped_markup() {
		$inner   = '<!-- wp:visual-portfolio/loop {"block_id":"inner"} --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-image {"clickAction":"popup"} /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->';
		$outer   = '<!-- wp:visual-portfolio/loop {"block_id":"outer","baseQuery":{"perPage":-1}} --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-image {"clickAction":"popup"} /--><!-- /wp:visual-portfolio/item-template -->' . $inner . '<!-- wp:paragraph --><p>Tail</p><!-- /wp:paragraph --></div><!-- /wp:visual-portfolio/loop -->';
		$third   = '<!-- wp:visual-portfolio/loop {"block_id":"third"} --><div class="wp-block-visual-portfolio-loop vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->';
		$content = $outer . "\n\n" . $third;
		$blocks  = parse_blocks( $content );
		$loops   = Visual_Portfolio_Loop_Gallery::find_loops( $blocks );

		$this->assertSame( array( 'outer', 'inner', 'third' ), array_map( function ( $found ) { return $found['block']['attrs']['block_id']; }, $loops ) );

		// A settings-only change leaves what it does not name: the lightbox
		// and every item on one page of a posts loop with no stored source.
		$found   = Visual_Portfolio_Loop_Gallery::find_loop( $blocks, 'outer' );
		$updated = Visual_Portfolio_Loop_Gallery::update( $found['block'], array( 'settings' => array( 'columns' => 2 ) ), $blocks, $found['index'] );
		$this->assertSame(
			array(
				'per_page' => -1,
				'lightbox' => true,
				'columns'  => 2,
			),
			Visual_Portfolio_Loop_Gallery::describe( $updated )['settings']
		);

		$written = Visual_Portfolio_Loop_Gallery::replace_in_content( $content, $found['index'], $found['block'], $updated );
		$this->assertStringEndsWith( "\n\n" . $third, $written );
		$this->assertSame( 1, substr_count( $written, '<p>Tail</p>' ) );

		// The last loop is the third one, not the one nested in the first.
		$found   = Visual_Portfolio_Loop_Gallery::find_loop( $blocks, 'third' );
		$updated = Visual_Portfolio_Loop_Gallery::update( $found['block'], array( 'settings' => array( 'per_page' => 2 ) ), $blocks, $found['index'] );
		$written = Visual_Portfolio_Loop_Gallery::replace_in_content( $content, $found['index'], $found['block'], $updated );
		$this->assertStringStartsWith( $outer . "\n\n", $written );

		// Where the delimiter scanner and the parser disagree, nothing is written.
		$odd     = '<!-- wp:visual-portfolio/loop {"block_id":"odd","note":"a --> b"} --><div class="vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->' . $third;
		$odd_blocks = parse_blocks( $odd );
		$found      = Visual_Portfolio_Loop_Gallery::find_loop( $odd_blocks, 'third' );

		if ( version_compare( get_bloginfo( 'version' ), '7.2-alpha', '>=' ) ) {
			// WordPress 7.2 parses with the delimiter scanner, which reads this markup as one freeform block.
			$this->assertSame( array(), Visual_Portfolio_Loop_Gallery::find_loops( $odd_blocks ) );
		} else {
			$updated = Visual_Portfolio_Loop_Gallery::update( $found['block'], array( 'settings' => array( 'per_page' => 2 ) ), $odd_blocks, $found['index'] );
			$this->assertNull( Visual_Portfolio_Loop_Gallery::replace_in_content( $odd, $found['index'], $found['block'], $updated ) );
		}

		// A partial posts update keeps the block's default post type.
		$updated = Visual_Portfolio_Loop_Gallery::update(
			$loops[2]['block'],
			array(
				'source' => array(
					'type'  => 'posts',
					'order' => 'asc',
				),
			),
			$blocks,
			2
		);
		$this->assertSame( 'portfolio', $updated['attrs']['postsQuery']['source'] );

		// Pictures that open the lightbox keep it over a layout change, whichever comes first.
		$mixed   = parse_blocks( '<!-- wp:visual-portfolio/loop {"block_id":"mixed","queryType":"images"} --><div class="vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-image /--><!-- wp:visual-portfolio/item-cover {"clickAction":"popup"} /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->' );
		$relaid  = Visual_Portfolio_Loop_Gallery::update( $mixed[0], array( 'layout' => 'visual-portfolio/gallery-grid-classic' ), $mixed );
		$this->assertTrue( Visual_Portfolio_Loop_Gallery::describe( $relaid )['settings']['lightbox'] );
	}

	/**
	 * Image operations on a gallery of posts are refused.
	 */
	public function test_image_operations_need_an_images_gallery() {
		$loop   = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-posts-classic', array( 'source' => array( 'type' => 'posts' ) ), array() );
		$result = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'order' => array( 1 ) ), array( $loop ) );

		$this->assertWPError( $result );
		$this->assertSame( 'vpf_not_images_gallery', $result->get_error_code() );
	}

	/**
	 * Columns apply where the layout counts columns; the lightbox off leaves
	 * a picture of an images gallery with no click.
	 */
	public function test_settings() {
		$tiles = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-tiles-mosaic',
			array(
				'source'   => $this->images_source( 1 ),
				'settings' => array( 'columns' => 5 ),
			),
			array()
		);
		$grid  = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-masonry-captions',
			array(
				'source'   => $this->images_source( 1 ),
				'settings' => array(
					'columns'  => 5,
					'lightbox' => false,
					'per_page' => 8,
				),
			),
			array()
		);

		$this->assertArrayNotHasKey( 'columns', Visual_Portfolio_Loop_Gallery::describe( $tiles )['settings'] );

		// The captions layout lays out by a minimum column width.
		$auto = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-masonry-captions', array( 'source' => $this->images_source( 1 ) ), array() );
		$this->assertArrayNotHasKey( 'columns', Visual_Portfolio_Loop_Gallery::describe( $auto )['settings'] );
		$this->assertSame(
			array(
				'per_page' => 8,
				'lightbox' => false,
				'columns'  => 5,
			),
			Visual_Portfolio_Loop_Gallery::describe( $grid )['settings']
		);

		$template = array_values( wp_list_filter( $this->flatten( $grid['innerBlocks'] ), array( 'blockName' => Visual_Portfolio_Loop_Gallery::TEMPLATE ) ) );
		$this->assertSame( 'manual', $template[0]['attrs']['layoutColumnsMode'] );
	}

	/**
	 * The lightbox setting is about pictures: a title the user set to open the
	 * lightbox still does once the setting is off and on again.
	 */
	public function test_lightbox_setting_leaves_a_title_alone() {
		$loop = parse_blocks( '<!-- wp:visual-portfolio/loop {"queryType":"images"} --><div class="vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-image {"clickAction":"popup"} /--><!-- wp:visual-portfolio/item-title {"clickAction":"popup"} /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->' )[0];

		foreach ( array( false, true ) as $is_on ) {
			$loop = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'settings' => array( 'lightbox' => $is_on ) ), array() );
		}

		$items = $loop['innerBlocks'][0]['innerBlocks'];

		$this->assertSame( array( 'popup', 'popup' ), array_column( array_column( $items, 'attrs' ), 'clickAction' ) );
	}

	/**
	 * Without Pro, its sources are offered as requiring it and refused.
	 */
	public function test_pro_sources_require_pro() {
		if ( visual_portfolio()->is_pro() ) {
			$this->markTestSkipped( 'Pro describes its own sources.' );
		}

		$sources = Visual_Portfolio_Loop_Gallery::get_vocabulary()['sources'];

		$this->assertTrue( $sources['social-stream']['requires_pro'] );
		$this->assertFalse( $sources['social-stream']['available'] );

		$result = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-grid-classic', array( 'source' => array( 'type' => 'social-stream' ) ), array() );

		$this->assertWPError( $result );
		$this->assertSame( 'vpf_requires_pro', $result->get_error_code() );
	}

	/**
	 * A source and a setting added through the vocabulary filter reach the
	 * loop through the apply filter.
	 */
	public function test_filters_add_a_source() {
		$vocabulary = function ( $vocabulary ) {
			$vocabulary['sources']['acme'] = array(
				'label'        => 'Acme',
				'description'  => 'Acme feed.',
				'available'    => true,
				'requires_pro' => false,
				'keys'         => array( 'feed' ),
			);
			$vocabulary['sources']['beta'] = array(
				'label'        => 'Beta',
				'description'  => 'Beta feed.',
				'available'    => true,
				'requires_pro' => false,
			);

			return $vocabulary;
		};
		$before_type = null;
		$apply       = function ( $loop, $input, $action, $before ) use ( &$before_type ) {
			$before_type = $before['attrs']['queryType'] ?? null;

			if ( isset( $input['source']['feed'] ) ) {
				$loop['attrs']['sourceQuery'] = array( 'feed' => $input['source']['feed'] );
			}

			return $loop;
		};

		add_filter( 'vpf_gallery_ability_vocabulary', $vocabulary );
		add_filter( 'vpf_gallery_ability_apply', $apply, 10, 4 );

		$loop = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-grid-classic',
			array(
				'source' => array(
					'type' => 'acme',
					'feed' => 'news',
				),
			),
			array()
		);

		$switched = Visual_Portfolio_Loop_Gallery::update(
			$loop,
			array(
				'source' => array(
					'type'     => 'beta',
					'settings' => array( 'size' => 2 ),
				),
			),
			array( $loop )
		);

		$changed = Visual_Portfolio_Loop_Gallery::update(
			$loop,
			array(
				'source' => array(
					'type'     => 'acme',
					'settings' => array( 'feed' => 'sport' ),
				),
			),
			array( $loop )
		);

		remove_filter( 'vpf_gallery_ability_vocabulary', $vocabulary );
		remove_filter( 'vpf_gallery_ability_apply', $apply );

		$this->assertSame( array( 'feed' => 'sport' ), $changed['attrs']['sourceQuery'] );

		// A switch keeps what the loop held, as the editor's source picker
		// does; the filter gets the loop before the change to drop keys.
		$this->assertSame(
			array(
				'feed' => 'news',
				'size' => 2,
			),
			$switched['attrs']['sourceQuery']
		);
		$this->assertSame( 'acme', $before_type );

		// get-gallery reports the fields the source declares, not what other
		// features keep beside them.
		$guarded                                       = $changed;
		$guarded['attrs']['sourceQuery']['protection'] = array( 'rightClick' => true );
		add_filter( 'vpf_gallery_ability_vocabulary', $vocabulary );
		$described = Visual_Portfolio_Loop_Gallery::describe( $guarded );
		remove_filter( 'vpf_gallery_ability_vocabulary', $vocabulary );
		$this->assertSame( array( 'feed' => 'sport' ), $described['source']['settings'] );

		// A posts loop showing every item keeps doing so on another source.
		$all  = Visual_Portfolio_Loop_Gallery::create(
			'visual-portfolio/gallery-posts-classic',
			array(
				'source'   => array( 'type' => 'posts' ),
				'settings' => array( 'per_page' => -1 ),
			),
			array()
		);
		add_filter( 'vpf_gallery_ability_vocabulary', $vocabulary );
		$moved = Visual_Portfolio_Loop_Gallery::update( $all, array( 'source' => array( 'type' => 'acme' ) ), array( $all ) );
		remove_filter( 'vpf_gallery_ability_vocabulary', $vocabulary );
		$this->assertSame( -1, $moved['attrs']['baseQuery']['perPage'] );

		$this->assertSame( 'acme', $loop['attrs']['queryType'] );
		$this->assertSame( array( 'feed' => 'news' ), $loop['attrs']['sourceQuery'] );
		$this->assertSame(
			array(
				'type'     => 'acme',
				'settings' => array( 'feed' => 'news' ),
			),
			Visual_Portfolio_Loop_Gallery::describe( $loop )['source']
		);
	}

	/**
	 * Syncing takes the layout's item template with no overrides; settings
	 * changed on the page become overrides, render, and the same call twice
	 * equals one call.
	 */
	public function test_synced_loop_changes_become_overrides() {
		$layout = $this->create_saved_layout();
		$loop   = $this->synced_loop( $layout );

		$this->assertSame( $layout, $loop['attrs']['savedLayout']['id'] );
		$this->assertSame( array(), Visual_Portfolio_Saved_Layouts::sanitize_overrides( $loop['attrs']['savedLayout']['overrides'] ) );
		$this->assertSame( 'masonry', $this->attrs_of( $loop, Visual_Portfolio_Loop_Gallery::TEMPLATE )['layoutType'] );
		$this->assertSame( $this->image_ids( $loop ), array_slice( self::$image_ids, 0, 2 ) );

		$input   = array(
			'settings' => array(
				'columns'  => 2,
				'lightbox' => false,
			),
		);
		$changed = Visual_Portfolio_Loop_Gallery::update( $loop, $input, array( $loop ) );
		$keys    = array(
			'template' => $this->attrs_of( $changed, Visual_Portfolio_Loop_Gallery::TEMPLATE )['metadata']['vpSyncKey'],
			'image'    => $this->attrs_of( $changed, 'visual-portfolio/item-image' )['metadata']['vpSyncKey'],
		);

		$this->assertSame(
			array(
				$keys['template'] => array( 'layoutColumnCount' ),
				$keys['image']    => array( 'clickAction' ),
			),
			$changed['attrs']['savedLayout']['overrides']
		);
		$this->assertSame(
			array(
				'per_page' => -1,
				'lightbox' => false,
				'columns'  => 2,
			),
			Visual_Portfolio_Loop_Gallery::describe( $changed )['settings']
		);
		$this->assertStringContainsString( '--vp-layout-columns:2"', render_block( $changed ) );

		$this->assertSame( $changed, Visual_Portfolio_Loop_Gallery::update( $changed, $input, array( $changed ) ) );

		// Items per page are the loop's own and stay out of the overrides.
		$paged = Visual_Portfolio_Loop_Gallery::update( $changed, array( 'settings' => array( 'per_page' => 8 ) ), array( $changed ) );
		$this->assertSame( $changed['attrs']['savedLayout'], $paged['attrs']['savedLayout'] );
	}

	/**
	 * A synced loop is described as the page renders it, whatever its own
	 * blocks hold.
	 */
	public function test_synced_loop_is_described_as_rendered() {
		$layout = $this->create_saved_layout();
		$loop   = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-grid-classic', array( 'source' => $this->images_source( 2 ) ), array() );

		$loop['attrs']['savedLayout'] = array( 'id' => $layout );

		$described = Visual_Portfolio_Loop_Gallery::describe( $loop );

		$this->assertSame( 'masonry', $described['layout_type'] );
		$this->assertSame( 4, $described['settings']['columns'] );
	}

	/**
	 * A locked layout refuses a change to what it provides and lets the
	 * loop's own settings change; a source switch keeps its click action,
	 * and the overrides stored before the lock keep their values.
	 */
	public function test_locked_layout_refuses_synced_changes() {
		$layout = $this->create_saved_layout();
		$loop   = $this->synced_loop( $layout );
		$loop   = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'settings' => array( 'columns' => 2 ) ), array( $loop ) );

		update_post_meta( $layout, Visual_Portfolio_Saved_Layouts::LOCK_META, true );

		$this->assertSame( 4, Visual_Portfolio_Loop_Gallery::describe( $loop )['settings']['columns'] );

		// What the page shows is accepted back; the hidden override value is not.
		$echoed = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'settings' => Visual_Portfolio_Loop_Gallery::describe( $loop )['settings'] ), array( $loop ) );
		$this->assertSame( 2, $this->attrs_of( $echoed, Visual_Portfolio_Loop_Gallery::TEMPLATE )['layoutColumnCount'] );
		$this->assertWPError( Visual_Portfolio_Loop_Gallery::update( $loop, array( 'settings' => array( 'columns' => 2 ) ), array( $loop ) ) );

		$refused = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'settings' => array( 'columns' => 3 ) ), array( $loop ) );

		$this->assertWPError( $refused );
		$this->assertSame( 'vpf_saved_layout_locked', $refused->get_error_code() );
		$this->assertStringContainsString( '“Studio & Co”', $refused->get_error_message() );

		$posts = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'source' => array( 'type' => 'posts' ) ), array( $loop ) );

		$this->assertSame( 'posts', $posts['attrs']['queryType'] );
		$this->assertSame( 'popup', $this->attrs_of( $posts, 'visual-portfolio/item-image' )['clickAction'] );
		$this->assertSame( $loop['attrs']['savedLayout'], $posts['attrs']['savedLayout'] );

		delete_post_meta( $layout, Visual_Portfolio_Saved_Layouts::LOCK_META );

		$this->assertSame( 2, Visual_Portfolio_Loop_Gallery::describe( $posts )['settings']['columns'] );
	}

	/**
	 * A layout change on a synced loop is refused unless the same call
	 * detaches it; detaching keeps what the page showed.
	 */
	public function test_layout_change_needs_detach() {
		$layout = $this->create_saved_layout();
		$loop   = $this->synced_loop( $layout );
		$loop   = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'settings' => array( 'columns' => 2 ) ), array( $loop ) );

		$refused = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'layout' => 'visual-portfolio/gallery-tiles-mosaic' ), array( $loop ) );

		$this->assertWPError( $refused );
		$this->assertSame( 'vpf_synced_layout', $refused->get_error_code() );
		$this->assertStringContainsString( '“Studio & Co” (' . $layout . ')', $refused->get_error_message() );
		$this->assertStringContainsString( '`saved_layout: null`', $refused->get_error_message() );

		$detached = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'saved_layout' => null ), array( $loop ) );

		$this->assertArrayNotHasKey( 'savedLayout', $detached['attrs'] );
		$this->assertSame( 'masonry', Visual_Portfolio_Loop_Gallery::describe( $detached )['layout_type'] );
		$this->assertSame( 2, Visual_Portfolio_Loop_Gallery::describe( $detached )['settings']['columns'] );

		$relaid = Visual_Portfolio_Loop_Gallery::update(
			$loop,
			array(
				'saved_layout' => null,
				'layout'       => 'visual-portfolio/gallery-tiles-mosaic',
			),
			array( $loop )
		);

		$this->assertArrayNotHasKey( 'savedLayout', $relaid['attrs'] );
		$this->assertSame( 'tiles', Visual_Portfolio_Loop_Gallery::describe( $relaid )['layout_type'] );
	}

	/**
	 * Only a block-based layout can be synced with.
	 */
	public function test_sync_needs_a_block_layout() {
		$legacy = self::factory()->post->create( array( 'post_type' => Visual_Portfolio_Saved_Layouts::POST_TYPE ) );
		$loop   = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-grid-classic', array( 'source' => $this->images_source( 1 ) ), array() );

		foreach ( array( $legacy, $legacy + 1000 ) as $id ) {
			$result = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'saved_layout' => $id ), array( $loop ) );

			$this->assertWPError( $result );
			$this->assertSame( 'vpf_unknown_saved_layout', $result->get_error_code() );
		}

		$this->assertSame( $loop, Visual_Portfolio_Loop_Gallery::update( $loop, array( 'saved_layout' => null ), array( $loop ) ) );
	}

	/**
	 * A layout saved before its pattern was picked can be synced with; a
	 * loop whose item template sits in a wrapper, which the layout cannot
	 * reach, is refused.
	 */
	public function test_sync_with_layouts_and_loops_of_any_shape() {
		$this->create_saved_layout();

		$empty = self::factory()->post->create(
			array(
				'post_type'    => Visual_Portfolio_Saved_Layouts::POST_TYPE,
				'post_status'  => 'publish',
				'post_content' => '<!-- wp:visual-portfolio/loop {"align":"wide"} /-->',
			)
		);
		$loop  = Visual_Portfolio_Loop_Gallery::create( 'visual-portfolio/gallery-grid-classic', array( 'source' => $this->images_source( 1 ) ), array() );
		$plain = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'saved_layout' => $empty ), array( $loop ) );

		$this->assertSame( $empty, $plain['attrs']['savedLayout']['id'] );
		$this->assertSame( $loop['innerBlocks'], $plain['innerBlocks'] );

		// Such a layout provides no item template, so a locked one leaves the gallery's own to change.
		update_post_meta( $empty, Visual_Portfolio_Saved_Layouts::LOCK_META, true );
		$columns = Visual_Portfolio_Loop_Gallery::update( $plain, array( 'settings' => array( 'columns' => 2 ) ), array( $plain ) );
		$this->assertSame( 2, Visual_Portfolio_Loop_Gallery::describe( $columns )['settings']['columns'] );

		// A count the layout leaves to the block default, sent back as the page shows it, is no change.
		$defaults = self::factory()->post->create(
			array(
				'post_type'    => Visual_Portfolio_Saved_Layouts::POST_TYPE,
				'post_status'  => 'publish',
				'post_content' => '<!-- wp:visual-portfolio/loop --><div class="vp-block-loop"><!-- wp:visual-portfolio/item-template {"layoutColumnsMode":"manual"} /--></div><!-- /wp:visual-portfolio/loop -->',
			)
		);
		$follows  = Visual_Portfolio_Loop_Gallery::update( $loop, array( 'saved_layout' => $defaults ), array( $loop ) );
		update_post_meta( $defaults, Visual_Portfolio_Saved_Layouts::LOCK_META, true );
		$echoed = Visual_Portfolio_Loop_Gallery::update( $follows, array( 'settings' => Visual_Portfolio_Loop_Gallery::describe( $follows )['settings'] ), array( $follows ) );
		$this->assertNotWPError( $echoed );
		$this->assertSame( 3, Visual_Portfolio_Loop_Gallery::describe( $echoed )['settings']['columns'] );

		// A layout whose item template sits in a wrapper cannot fill an empty gallery.
		$grouped = self::factory()->post->create(
			array(
				'post_type'    => Visual_Portfolio_Saved_Layouts::POST_TYPE,
				'post_status'  => 'publish',
				'post_content' => '<!-- wp:visual-portfolio/loop --><div class="vp-block-loop"><!-- wp:group --><div class="wp-block-group"><!-- wp:visual-portfolio/item-template /--></div><!-- /wp:group --></div><!-- /wp:visual-portfolio/loop -->',
			)
		);
		$bare    = parse_blocks( '<!-- wp:visual-portfolio/loop {"queryType":"images"} --><div class="vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->' )[0];
		$this->assertSame( 'vpf_saved_layout_nested_template', Visual_Portfolio_Loop_Gallery::update( $bare, array( 'saved_layout' => $grouped ), array( $bare ) )->get_error_code() );

		$wrapped = $loop;
		$wrapped = array_merge(
			$wrapped,
			array(
				'innerBlocks' => array(
					array(
						'blockName'    => 'core/group',
						'attrs'        => array(),
						'innerBlocks'  => array( $loop['innerBlocks'][0] ),
						'innerHTML'    => '<div class="wp-block-group"></div>',
						'innerContent' => array( '<div class="wp-block-group">', null, '</div>' ),
					),
				),
			)
		);
		$refused = Visual_Portfolio_Loop_Gallery::update( $wrapped, array( 'saved_layout' => $this->create_saved_layout() ), array( $wrapped ) );

		$this->assertWPError( $refused );
		$this->assertSame( 'vpf_saved_layout_nested_template', $refused->get_error_code() );
	}
}
