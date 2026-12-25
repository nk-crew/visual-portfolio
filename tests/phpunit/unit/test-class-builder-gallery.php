<?php
/**
 * Saved Layout choices in page builders.
 *
 * @package Visual Portfolio
 */

/**
 * Class BuilderGallery
 */
class BuilderGallery extends WP_UnitTestCase {
	/**
	 * Only builders request covers, and changing the source must hide old images.
	 */
	public function test_builder_thumbnails_follow_the_active_source() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
		$image  = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
		$args   = array( 'post_type' => 'vp_lists' );
		$block  = self::factory()->post->create(
			$args + array(
				'post_content' => sprintf( '<!-- wp:visual-portfolio/loop {"queryType":"images","imagesQuery":{"images":[{"id":%d}]}} /-->', $image ),
			)
		);
		$legacy = self::factory()->post->create( $args );
		update_post_meta( $legacy, 'vp_content_source', 'images' );
		update_post_meta( $legacy, 'vp_images', array( array( 'id' => $image ) ) );

		$rest = new Visual_Portfolio_Rest();
		$this->assertArrayNotHasKey( 'thumbnail', $rest->get_layouts()->get_data()['response'][0] );

		$request = new WP_REST_Request();
		$request->set_param( 'thumbnails', true );
		$choices = wp_list_pluck( $rest->get_layouts( $request )->get_data()['response'], 'thumbnail', 'id' );
		$this->assertSame( wp_get_attachment_image_url( $image ), $choices[ $block ] );
		$this->assertSame( wp_get_attachment_image_url( $image ), $choices[ $legacy ] );

		update_post_meta( $legacy, 'vp_images', wp_json_encode( array( array( 'id' => $image ) ) ) );
		$url = self::factory()->post->create(
			$args + array(
				'post_content' => '<!-- wp:visual-portfolio/loop {"queryType":"images","imagesQuery":{"images":[{"imgUrl":"https://example.org/cover.jpg","imgThumbnailUrl":""}]}} /-->',
			)
		);
		$choices = array_column( $rest->get_layouts( $request )->get_data()['response'], null, 'id' );
		$this->assertSame( wp_get_attachment_image_url( $image ), $choices[ $legacy ]['thumbnail'] );
		$this->assertSame( 'https://example.org/cover.jpg', $choices[ $url ]['thumbnail'] );
		$this->assertTrue( $choices[ $url ]['thumbnail_from_url'] );

		update_post_meta( $legacy, 'vp_content_source', 'post-based' );
		$choices = wp_list_pluck( $rest->get_layouts( $request )->get_data()['response'], 'thumbnail', 'id' );
		$this->assertSame( '', $choices[ $legacy ] );
	}

	/**
	 * Page authors can select published layouts without permission to edit them.
	 */
	public function test_published_choices_respect_layout_permissions() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true, 'show_ui' => true ) );
		}

		$author = self::factory()->user->create( array( 'role' => 'administrator' ) );
		$args   = array(
			'post_type'   => 'vp_lists',
			'post_author' => $author,
			'post_title'  => 'Summer portraits',
		);
		$id     = self::factory()->post->create( $args );
		self::factory()->post->create( $args + array( 'post_status' => 'draft' ) );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );
		$rest    = new Visual_Portfolio_Rest();
		$choices = $rest->get_layouts()->get_data()['response'];
		$this->assertSame( array( $id ), wp_list_pluck( $choices, 'id' ) );
		$this->assertSame( '', $choices[0]['edit_url'] );

		wp_set_current_user( $author );
		$choices = $rest->get_layouts()->get_data()['response'];
		$this->assertSame( admin_url( 'post.php?post=' . $id . '&action=edit' ), $choices[0]['edit_url'] );
	}

	/**
	 * The WPBakery frontend editor shows a Gallery Loop in the preview frame,
	 * since the loop does not start in the markup WPBakery inserts.
	 */
	public function test_wpbakery_editor_previews_only_gallery_loops() {
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		// WPBakery is a paid plugin, so its two helpers are stood in for.
		if ( ! function_exists( 'vc_is_page_editable' ) ) {
			/**
			 * Whether the request is for the page inside the frontend editor.
			 */
			function vc_is_page_editable() {
				return ! empty( $GLOBALS['vp_test_vc_editable'] );
			}

			/**
			 * Class of the Design Options of an element.
			 *
			 * @param string $css - element CSS.
			 */
			function vc_shortcode_custom_css_class( $css ) {
				return $css ? 'vc_custom_1' : '';
			}
		}

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
		$args   = array( 'post_type' => 'vp_lists' );
		$loop   = self::factory()->post->create( $args + array( 'post_content' => '<!-- wp:visual-portfolio/loop {"block_id":"a"} --><div class="vp-block-loop">Loop</div><!-- /wp:visual-portfolio/loop -->' ) );
		$legacy = self::factory()->post->create( $args );

		$shortcode = '[visual_portfolio id="' . $loop . '" class="wide" vc_css=".x{}"]';
		$this->assertStringNotContainsString( '<iframe', do_shortcode( $shortcode ) );

		$page = self::factory()->post->create( array( 'post_type' => 'page' ) );
		$this->go_to( '/?page_id=' . $page );
		the_post();

		$GLOBALS['vp_test_vc_editable'] = true;
		$preview                        = do_shortcode( $shortcode );
		$classic                        = do_shortcode( '[visual_portfolio id="' . $legacy . '"]' );
		$missing                        = do_shortcode( '[visual_portfolio]' );
		unset( $GLOBALS['vp_test_vc_editable'] );

		$processor = new WP_HTML_Tag_Processor( $preview );
		$processor->next_tag( 'div' );
		$this->assertTrue( $processor->has_class( 'wide' ) );
		$this->assertTrue( $processor->has_class( 'vc_custom_1' ) );

		// Padding of the element must not count as room for the gallery.
		$processor->next_tag( 'div' );
		$this->assertSame( 'visual-portfolio-vc-preview', $processor->get_attribute( 'class' ) );
		$processor->next_tag( 'iframe' );
		wp_parse_str( wp_parse_url( $processor->get_attribute( 'src' ), PHP_URL_QUERY ), $query );
		$this->assertSame( (string) $loop, $query['vp_preview_frame_id'] );
		$this->assertSame( (string) $page, $query['p'] );
		$this->assertStringNotContainsString( 'vp-block-loop', $preview );

		$this->assertStringNotContainsString( '<iframe', $classic );
		$this->assertStringNotContainsString( '<iframe', $missing );
	}
}
