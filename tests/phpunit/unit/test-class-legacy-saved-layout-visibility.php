<?php
/**
 * Tests for the visibility and editor labels of legacy Saved Layouts.
 *
 * @package visual-portfolio
 */

/**
 * Legacy layout visibility test case.
 */
class Test_Visual_Portfolio_Legacy_Saved_Layout_Visibility extends WP_UnitTestCase {
	/**
	 * The shortcode and block hide unpublished galleries from visitors.
	 */
	public function test_unpublished_layouts_render_only_for_editors() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		$item = self::factory()->post->create( array( 'post_title' => 'Legacy gallery project' ) );

		$layout = self::factory()->post->create(
			array(
				'post_type'  => 'vp_lists',
				'meta_input' => array(
					'vp_content_source' => 'post-based',
					'vp_posts_source'   => 'ids',
					'vp_posts_ids'      => array( $item ),
				),
			)
		);

		$shortcode = '[visual_portfolio id="' . $layout . '"]';
		$block     = '<!-- wp:visual-portfolio/saved {"id":"' . $layout . '"} /-->';

		wp_set_current_user( 0 );
		$this->assertStringContainsString( 'Legacy gallery project', do_shortcode( $shortcode ) );
		$this->assertStringContainsString( 'Legacy gallery project', do_blocks( $block ) );

		wp_update_post( array( 'ID' => $layout, 'post_status' => 'draft' ) );
		$this->assertSame( '', do_shortcode( $shortcode ) );
		$this->assertSame( '', do_blocks( $block ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
		$this->assertStringContainsString( 'Legacy gallery project', do_shortcode( $shortcode ) );
		$this->assertStringContainsString( 'Legacy gallery project', do_blocks( $block ) );

		wp_trash_post( $layout );
		wp_set_current_user( 0 );
		$this->assertSame( '', do_shortcode( $shortcode ) );
		$this->assertSame( '', do_blocks( $block ) );
	}

	/**
	 * A block Saved Layout keeps its filter and sort inside the gallery, so their shortcodes print nothing.
	 */
	public function test_filter_and_sort_shortcodes_skip_block_layouts() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		$layout = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_content' => '<!-- wp:visual-portfolio/loop --><div class="wp-block-visual-portfolio-loop"></div><!-- /wp:visual-portfolio/loop -->',
			)
		);

		$this->assertSame( '', do_shortcode( '[visual_portfolio_filter id="' . $layout . '"]' ) );
		$this->assertSame( '', do_shortcode( '[visual_portfolio_sort id="' . $layout . '"]' ) );
	}

	/**
	 * The translated legacy gallery, its controls and its styles share a visible layout ID.
	 */
	public function test_translated_embeds_use_the_visible_layout() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		$item        = self::factory()->post->create( array( 'post_title' => 'Translated project' ) );
		$original    = self::factory()->post->create( array( 'post_type' => 'vp_lists' ) );
		$translation = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_status' => 'draft',
				'meta_input'  => array(
					'vp_content_source' => 'post-based',
					'vp_posts_source'   => 'ids',
					'vp_posts_ids'      => array( $item ),
				),
			)
		);
		$translate   = static function ( $id, $type ) use ( $original, $translation ) {
			return 'vp_lists' === $type && $original === (int) $id ? $translation : $id;
		};
		$gallery     = '[visual_portfolio id="' . $original . '"]';
		$filter      = '[visual_portfolio_filter id="' . $original . '"]';
		$sort        = '[visual_portfolio_sort id="' . $original . '"]';
		$page        = self::factory()->post->create( array( 'post_content' => $gallery . $filter . $sort ) );
		$style       = 'vp-dynamic-styles-' . $translation;

		wp_set_current_user( 0 );
		add_filter( 'wpml_object_id', $translate, 10, 2 );
		try {
			$this->go_to( get_permalink( $page ) );
			$this->assertFalse( wp_style_is( $style, 'enqueued' ) );
			$this->assertSame( '', do_shortcode( $gallery . $filter . $sort ) );

			wp_publish_post( $translation );
			$this->go_to( get_permalink( $page ) );
			$this->assertTrue( wp_style_is( $style, 'enqueued' ) );
			foreach ( array( $gallery, $filter, $sort ) as $shortcode ) {
				$tags = new WP_HTML_Tag_Processor( do_shortcode( $shortcode ) );
				$this->assertTrue( $tags->next_tag( array( 'class_name' => 'vp-id-' . $translation ) ) );
			}
		} finally {
			remove_filter( 'wpml_object_id', $translate );
		}
	}

	/**
	 * The server passes branded block labels as plain text to the editor.
	 */
	public function test_editor_block_labels_follow_the_plugin_name() {
		$original_name = visual_portfolio()->plugin_name;
		$rename        = static function ( $translation, $text ) {
			return 'Visual Portfolio' === $text ? 'Acme & Galleries' : $translation;
		};
		$registry      = WP_Block_Type_Registry::get_instance();
		$blocks        = array(
			'visual-portfolio/block'        => 'gutenberg/block',
			'visual-portfolio/saved'        => 'gutenberg/block-saved',
			'visual-portfolio/saved-editor' => 'gutenberg/layouts-editor/block',
		);
		$originals     = array();

		add_filter( 'gettext_visual-portfolio', $rename, 10, 2 );
		visual_portfolio()->earlier_init_hook();
		remove_filter( 'gettext_visual-portfolio', $rename, 10 );

		try {
			foreach ( $blocks as $name => $path ) {
				$originals[ $name ] = $registry->get_registered( $name );
				if ( $originals[ $name ] ) {
					$registry->unregister( $name );
				}
				register_block_type_from_metadata( visual_portfolio()->plugin_path . $path );
			}

			$settings = get_block_editor_server_block_settings();

			$this->assertSame( 'Acme & Galleries (Legacy)', $settings['visual-portfolio/block']['title'] );
			$this->assertSame( 'Acme & Galleries Saved Layout (Legacy)', $settings['visual-portfolio/saved']['title'] );
			$this->assertSame( 'Display saved Acme & Galleries layouts.', $settings['visual-portfolio/saved']['description'] );
			$this->assertSame( 'Acme & Galleries Editor', $settings['visual-portfolio/saved-editor']['title'] );
			$this->assertSame( 'Edit saved Acme & Galleries layouts.', $settings['visual-portfolio/saved-editor']['description'] );
		} finally {
			foreach ( $originals as $name => $original ) {
				$registry->unregister( $name );
				if ( $original ) {
					$registry->register( $original );
				}
			}

			visual_portfolio()->plugin_name = $original_name;
		}
	}
}
