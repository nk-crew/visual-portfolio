<?php
/**
 * Tests for the Saved Layout usage index and the detach on delete.
 *
 * @package Visual Portfolio
 */

/**
 * Saved Layout usage test case.
 */
class ClassSavedLayoutUsage extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Images of the page loops.
	 *
	 * @var array
	 */
	private static $images = array();

	/**
	 * Create the attachments once for the whole case.
	 *
	 * @return void
	 */
	public static function wpSetUpBeforeClass() {
		for ( $i = 1; $i <= 2; $i++ ) {
			self::$images[] = array(
				'id'    => self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' ),
				'title' => 'Image ' . $i,
			);
		}
	}

	/**
	 * Every test needs the loop family, the post type and an editor.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
	}

	/**
	 * Serialized loop.
	 *
	 * @param array $loop - loop attributes.
	 * @param array $template - item template attributes.
	 *
	 * @return string
	 */
	private function loop_markup( $loop, $template ) {
		return sprintf(
			'<!-- wp:visual-portfolio/loop %1$s --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template %2$s --><!-- wp:visual-portfolio/item-title {"metadata":{"vpSyncKey":"title"}} /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->',
			wp_json_encode( (object) $loop ),
			wp_json_encode( (object) $template )
		);
	}

	/**
	 * A published layout: masonry with four columns.
	 *
	 * @return int
	 */
	private function create_layout() {
		return self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_status'  => 'publish',
				'post_content' => $this->loop_markup(
					array(
						'block_id'  => 'layout',
						'queryType' => 'images',
					),
					array(
						'layoutType'        => 'masonry',
						'layoutColumnsMode' => 'manual',
						'layoutColumnCount' => 4,
						'metadata'          => array( 'vpSyncKey' => 'template' ),
					)
				),
			)
		);
	}

	/**
	 * A page whose loop syncs with a layout.
	 *
	 * @param int   $layout - layout id.
	 * @param array $overrides - overrides by sync key.
	 * @param array $template - the page's own item template attributes.
	 *
	 * @return int
	 */
	private function create_synced_page( $layout, $overrides = array(), $template = array() ) {
		return self::factory()->post->create(
			array(
				'post_type'    => 'page',
				'post_status'  => 'publish',
				'post_content' => '<!-- wp:paragraph --><p>Intro</p><!-- /wp:paragraph -->' . $this->loop_markup(
					array(
						'block_id'    => 'page',
						'queryId'     => 1,
						'queryType'   => 'images',
						'baseQuery'   => array( 'perPage' => 10 ),
						'imagesQuery' => array( 'images' => self::$images ),
						'savedLayout' => array(
							'id'        => $layout,
							'overrides' => $overrides,
						),
					),
					array_merge( array( 'metadata' => array( 'vpSyncKey' => 'template' ) ), $template )
				),
			)
		);
	}

	/**
	 * Synced loops, Saved Layout blocks and shortcodes are each indexed once,
	 * and a second save leaves the same rows.
	 */
	public function test_index_records_each_kind_once() {
		$synced   = $this->create_layout();
		$inserted = $this->create_layout();
		$short    = $this->create_layout();

		$page = self::factory()->post->create(
			array(
				'post_content' => $this->loop_markup( array( 'savedLayout' => array( 'id' => $synced ) ), array() )
					. $this->loop_markup( array( 'savedLayout' => array( 'id' => $synced ) ), array() )
					. '<!-- wp:visual-portfolio/saved {"id":"' . $inserted . '"} /-->'
					. '<!-- wp:shortcode -->[visual_portfolio id="' . $short . '"]<!-- /wp:shortcode -->',
			)
		);

		wp_update_post(
			array(
				'ID'         => $page,
				'post_title' => 'Saved again',
			)
		);

		$this->assertSame( array( (string) $synced ), get_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::SYNCED_META ) );
		$this->assertEqualsCanonicalizing(
			array( (string) $inserted, (string) $short ),
			get_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::INSERTED_META )
		);
	}

	/**
	 * Elementor saves the document separately from the page, including on editor switches.
	 */
	public function test_elementor_widget_edits_replace_only_its_inserts() {
		$page = self::factory()->post->create(
			array(
				'post_type'    => 'page',
				'post_content' => '[vc_row][vc_column][visual_portfolio id="42"][/vc_column][/vc_row]',
			)
		);
		$key  = Visual_Portfolio_Saved_Layout_Usage::INSERTED_META;
		$data = '[{"elType":"container","elements":[
			{"elType":"widget","widgetType":"visual-portfolio","settings":{"saved_id":"post-id-42"}},
			{"elType":"widget","widgetType":"visual-portfolio","settings":{"saved_id":"post-id-73","id":"101"}},
			{"elType":"widget","widgetType":"visual-portfolio","settings":{"id":73}},
			{"elType":"widget","widgetType":"image","settings":{"id":101}},
			{"elType":"widget","widgetType":"visual-portfolio","settings":{"saved_id":"post-id-12x"}}
		]}]';

		update_post_meta( $page, '_elementor_edit_mode', 'builder' );
		update_post_meta( $page, '_elementor_data', $data );
		$this->assertEqualsCanonicalizing( array( '42', '73' ), get_post_meta( $page, $key ) );

		update_post_meta( $page, '_elementor_data', '[{"elType":"widget","widgetType":"visual-portfolio","settings":{"id":"post-id-101"}}]' );
		$this->assertEqualsCanonicalizing( array( '42', '101' ), get_post_meta( $page, $key ) );

		delete_post_meta( $page, '_elementor_edit_mode' );
		$this->assertSame( array( '42' ), get_post_meta( $page, $key ) );
		update_post_meta( $page, '_elementor_edit_mode', 'builder' );
		$this->assertEqualsCanonicalizing( array( '42', '101' ), get_post_meta( $page, $key ) );

		update_post_meta( $page, '_elementor_data', '[]' );
		$this->assertSame( array( '42' ), get_post_meta( $page, $key ) );
		update_post_meta( $page, '_elementor_data', $data );
		delete_post_meta( $page, '_elementor_data' );
		$this->assertSame( array( '42' ), get_post_meta( $page, $key ) );
	}

	/**
	 * A completed pre-Elementor index must still pick up pages with empty post content.
	 */
	public function test_builder_backfill_preserves_content_and_page_permissions() {
		$page = self::factory()->post->create(
			array(
				'post_type'    => 'page',
				'post_status'  => 'private',
				'post_content' => '',
			)
		);
		$data = '[{"elType":"widget","widgetType":"visual-portfolio","settings":{"saved_id":"","id":42}}]';
		update_post_meta( $page, '_elementor_data', $data );
		update_post_meta( $page, '_elementor_edit_mode', 'builder' );
		delete_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::INSERTED_META );
		update_option( 'vpf_saved_layout_usage_indexed', true );
		update_option( 'vpf_saved_layout_usage_cursor', $page );

		Visual_Portfolio_Saved_Layout_Usage::run_pending();
		$usage = Visual_Portfolio_Saved_Layout_Usage::get_usage( 42 );
		$this->assertTrue( $usage['ready'] );
		$this->assertSame( 1, $usage['total'] );
		$this->assertSame( $page, $usage['items'][0]['id'] );
		$this->assertTrue( $usage['items'][0]['inserted'] );
		$this->assertFalse( $usage['items'][0]['synced'] );
		$this->assertSame( $data, get_post_meta( $page, '_elementor_data', true ) );
		$this->assertSame( '', get_post( $page )->post_content );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'subscriber' ) ) );
		$this->assertSame( array(), Visual_Portfolio_Saved_Layout_Usage::get_usage( 42 )['items'] );
	}

	/**
	 * A concurrent reader must not see an unchanged gallery disappear during a backfill.
	 */
	public function test_repeated_backfill_keeps_existing_references_visible() {
		$layout = $this->create_layout();
		$page   = $this->create_synced_page( $layout );
		$counts = array();
		$read   = static function ( $meta_ids, $post_id, $key ) use ( $layout, $page, &$counts ) {
			if ( $post_id === $page && Visual_Portfolio_Saved_Layout_Usage::SYNCED_META === $key ) {
				$counts[] = Visual_Portfolio_Saved_Layout_Usage::get_usage( $layout )['total'];
			}
		};

		add_action( 'deleted_post_meta', $read, 10, 3 );
		Visual_Portfolio_Saved_Layout_Usage::run_backfill();
		remove_action( 'deleted_post_meta', $read, 10 );
		$counts[] = Visual_Portfolio_Saved_Layout_Usage::get_usage( $layout )['total'];

		$this->assertSame( array( 1 ), array_unique( $counts ) );
	}

	/**
	 * A second save restores the first gallery while the earlier save is indexing its replacement.
	 */
	public function test_index_keeps_the_latest_save() {
		$page    = self::factory()->post->create( array( 'post_content' => '[visual_portfolio id="42"]' ) );
		$restore = static function ( $meta_id, $post_id, $key, $value ) use ( $page ) {
			if ( $post_id === $page && Visual_Portfolio_Saved_Layout_Usage::INSERTED_META === $key && 73 === (int) $value ) {
				wp_update_post(
					array(
						'ID'           => $page,
						'post_content' => '[visual_portfolio id="42"]',
					)
				);
			}
		};

		add_action( 'added_post_meta', $restore, 10, 4 );
		wp_update_post(
			array(
				'ID'           => $page,
				'post_content' => '[visual_portfolio id="73"]',
			)
		);
		remove_action( 'added_post_meta', $restore, 10 );

		$this->assertSame( '[visual_portfolio id="42"]', get_post( $page )->post_content );
		$this->assertSame( array( '42' ), get_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::INSERTED_META ) );
	}

	/**
	 * Counts and the usage list leave out trashed posts and count changes.
	 */
	public function test_counts_and_usage() {
		$layout = $this->create_layout();
		$first  = $this->create_synced_page( $layout, array( 'template' => array( 'layoutColumnCount', 'layoutType' ) ) );
		$second = self::factory()->post->create( array( 'post_content' => '<!-- wp:visual-portfolio/saved {"id":"' . $layout . '"} /-->' ) );
		$gone   = $this->create_synced_page( $layout );

		wp_trash_post( $gone );

		$this->assertSame(
			array(
				$layout => array(
					'posts'  => 2,
					'synced' => 1,
				),
			),
			Visual_Portfolio_Saved_Layout_Usage::get_counts( array( $layout ) )
		);

		$usage = Visual_Portfolio_Saved_Layout_Usage::get_usage( $layout );

		$this->assertSame( 2, $usage['total'] );
		$this->assertEqualsCanonicalizing(
			array(
				$first  => 2,
				$second => 0,
			),
			wp_list_pluck( $usage['items'], 'changes', 'id' )
		);
	}

	/**
	 * The backfill indexes content saved without the index and is safe to
	 * run again.
	 */
	public function test_backfill_indexes_old_content() {
		$layout = $this->create_layout();
		$page   = $this->create_synced_page( $layout );

		delete_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::SYNCED_META );
		delete_option( Visual_Portfolio_Saved_Layout_Usage::INDEXED_OPTION );

		$this->assertFalse( Visual_Portfolio_Saved_Layout_Usage::run_backfill() );
		$this->assertFalse( Visual_Portfolio_Saved_Layout_Usage::run_backfill() );
		$this->assertSame( array( (string) $layout ), get_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::SYNCED_META ) );
		$this->assertTrue( (bool) get_option( Visual_Portfolio_Saved_Layout_Usage::INDEXED_OPTION ) );
	}

	/**
	 * Synced patterns and trashed pages are detached too, and the first batch
	 * runs during the delete itself, without WP-Cron.
	 */
	public function test_permanent_delete_reaches_every_post_type_and_status() {
		$layout  = $this->create_layout();
		$pattern = $this->create_synced_page( $layout );
		$trashed = $this->create_synced_page( $layout );

		set_post_type( $pattern, 'wp_block' );
		wp_trash_post( $trashed );

		$usage = Visual_Portfolio_Saved_Layout_Usage::get_usage( $layout );

		$this->assertContains( $pattern, wp_list_pluck( $usage['items'], 'id' ) );

		wp_delete_post( $layout, true );

		$this->assertStringNotContainsString( 'savedLayout', get_post( $pattern )->post_content );
		$this->assertStringNotContainsString( 'savedLayout', get_post( $trashed )->post_content );
		$this->assertFalse( get_option( Visual_Portfolio_Saved_Layout_Usage::DETACH_OPTION . $layout ) );
	}

	/**
	 * A layout that holds a loop synced with itself is deleted like any other.
	 */
	public function test_permanent_delete_of_a_layout_synced_with_itself() {
		$layout = $this->create_layout();
		$page   = $this->create_synced_page( $layout );
		$own    = $this->loop_markup( array( 'savedLayout' => array( 'id' => $layout ) ), array( 'metadata' => array( 'vpSyncKey' => 'template' ) ) );

		wp_update_post(
			wp_slash(
				array(
					'ID'           => $layout,
					'post_content' => str_replace( '<!-- /wp:visual-portfolio/item-template -->', $own . '<!-- /wp:visual-portfolio/item-template -->', get_post( $layout )->post_content ),
				)
			)
		);

		wp_delete_post( $layout, true );

		$this->assertNull( get_post( $layout ) );
		$this->assertStringContainsString( '"layoutType":"masonry"', get_post( $page )->post_content );
		$this->assertStringNotContainsString( 'savedLayout', get_post( $page )->post_content );
		$this->assertFalse( get_option( Visual_Portfolio_Saved_Layout_Usage::DETACH_OPTION . $layout ) );
	}

	/**
	 * Deleting a layout for good detaches its loops, and the page renders
	 * exactly as it did while synced.
	 */
	public function test_permanent_delete_detaches_with_the_same_markup() {
		$layout = $this->create_layout();
		$page   = $this->create_synced_page( $layout, array( 'template' => array( 'layoutColumnCount' ) ), array( 'layoutColumnCount' => 2 ) );

		$before = do_blocks( get_post( $page )->post_content );

		wp_delete_post( $layout, true );

		// The delete ran the first batch; another run finds nothing left.
		$this->assertFalse( Visual_Portfolio_Saved_Layout_Usage::run_detach( $layout ) );

		$content = get_post( $page )->post_content;

		$this->assertStringNotContainsString( 'savedLayout', $content );
		$this->assertStringContainsString( '<p>Intro</p>', $content );
		$this->assertSame( $before, do_blocks( $content ) );
		$this->assertSame( array(), get_post_meta( $page, Visual_Portfolio_Saved_Layout_Usage::SYNCED_META ) );
	}

	/**
	 * A sync key that is not text matches nothing, and the layout is still
	 * deleted.
	 */
	public function test_permanent_delete_passes_a_key_that_is_not_text() {
		$layout = $this->create_layout();
		$page   = $this->create_synced_page( $layout, array(), array( 'metadata' => array( 'vpSyncKey' => array( 'template' ) ) ) );

		wp_delete_post( $layout, true );

		$this->assertNull( get_post( $layout ) );
		$this->assertStringNotContainsString( 'savedLayout', get_post( $page )->post_content );
		$this->assertFalse( get_option( Visual_Portfolio_Saved_Layout_Usage::DETACH_OPTION . $layout ) );
	}
}
