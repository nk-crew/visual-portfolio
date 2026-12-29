<?php
/**
 * Tests for Visual_Portfolio_Parse_Blocks
 *
 * @package Visual Portfolio
 */

/**
 * Test case for the blocks whose assets a page loads.
 */
class ClassParseBlocks extends WP_UnitTestCase {
	/**
	 * Forget the password a test entered.
	 *
	 * @return void
	 */
	public function tear_down() {
		unset( $_COOKIE[ 'wp-postpass_' . COOKIEHASH ] );

		parent::tear_down();
	}

	/**
	 * Content with a classic gallery.
	 *
	 * @param string $block_id - id of the gallery.
	 *
	 * @return string
	 */
	private function get_gallery( $block_id ) {
		return '<!-- wp:visual-portfolio/block {"block_id":"' . $block_id . '","content_source":"images"} /-->';
	}

	/**
	 * Ids of the galleries found in the posts of the main query.
	 *
	 * @param int[] $post_ids - posts of the main query.
	 *
	 * @return string[]
	 */
	private function get_parsed_galleries( $post_ids ) {
		$found   = array();
		$collect = static function ( $blocks ) use ( &$found ) {
			foreach ( $blocks as $block ) {
				if ( 'visual-portfolio/block' === $block['blockName'] ) {
					$found[] = $block['attrs']['block_id'];
				}
			}
		};

		// phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
		$GLOBALS['wp_query'] = new WP_Query(
			array(
				'post__in'    => $post_ids,
				'orderby'     => 'post__in',
				'post_status' => 'any',
			)
		);

		$this->assertCount( count( $post_ids ), $GLOBALS['wp_query']->posts );

		// A page load starts with an empty list, while Pro reads the blocks of a post when it is saved.
		Visual_Portfolio_Parse_Blocks::$parsed_reusable_blocks = array();

		add_action( 'vpf_parse_blocks', $collect );
		Visual_Portfolio_Parse_Blocks::maybe_parse_blocks_from_content();
		remove_action( 'vpf_parse_blocks', $collect );

		return $found;
	}

	/**
	 * A post with a password shows its form, and the galleries load once the
	 * password is entered.
	 *
	 * @return void
	 */
	public function test_galleries_of_a_post_with_a_password_wait_for_it() {
		$open      = self::factory()->post->create( array( 'post_content' => $this->get_gallery( 'open' ) ) );
		$protected = self::factory()->post->create(
			array(
				'post_content'  => $this->get_gallery( 'protected' ),
				'post_password' => 'marker',
			)
		);

		$this->assertSame( array( 'open' ), $this->get_parsed_galleries( array( $protected, $open ) ) );

		require_once ABSPATH . WPINC . '/class-phpass.php';
		$_COOKIE[ 'wp-postpass_' . COOKIEHASH ] = ( new PasswordHash( 8, true ) )->HashPassword( 'marker' );

		$this->assertSame( array( 'protected', 'open' ), $this->get_parsed_galleries( array( $protected, $open ) ) );
	}

	/**
	 * A published synced pattern brings its galleries, nested patterns included.
	 *
	 * @return void
	 */
	public function test_galleries_of_a_synced_pattern_are_found() {
		$inner = self::factory()->post->create(
			array(
				'post_type'    => 'wp_block',
				'post_content' => $this->get_gallery( 'inner' ),
			)
		);
		$outer = self::factory()->post->create(
			array(
				'post_type'    => 'wp_block',
				'post_content' => $this->get_gallery( 'outer' ) . '<!-- wp:block {"ref":' . $inner . '} /-->',
			)
		);
		$post  = self::factory()->post->create(
			array( 'post_content' => '<!-- wp:group --><div class="wp-block-group"><!-- wp:block {"ref":' . $outer . '} /--></div><!-- /wp:group -->' )
		);

		$this->assertSame( array( 'outer', 'inner' ), $this->get_parsed_galleries( array( $post ) ) );
	}

	/**
	 * A reference WordPress renders nothing for brings no galleries.
	 *
	 * @dataProvider data_references_without_output
	 *
	 * @param array $target - post the reference points to.
	 *
	 * @return void
	 */
	public function test_reference_without_output_brings_no_galleries( $target ) {
		$ref   = self::factory()->post->create( array_merge( $target, array( 'post_content' => $this->get_gallery( 'referenced' ) ) ) );
		$block = '<!-- wp:block {"ref":' . $ref . '} /-->';
		$post  = self::factory()->post->create( array( 'post_content' => $block . $this->get_gallery( 'own' ) ) );

		$this->assertSame( '', do_blocks( $block ) );
		$this->assertSame( array( 'own' ), $this->get_parsed_galleries( array( $post ) ) );
	}

	/**
	 * Posts a synced pattern block does not show.
	 *
	 * @return array[]
	 */
	public function data_references_without_output() {
		return array(
			'post'                    => array( array( 'post_type' => 'post' ) ),
			'private post'            => array(
				array(
					'post_type'   => 'post',
					'post_status' => 'private',
				),
			),
			'draft pattern'           => array(
				array(
					'post_type'   => 'wp_block',
					'post_status' => 'draft',
				),
			),
			'pattern with a password' => array(
				array(
					'post_type'     => 'wp_block',
					'post_password' => 'marker',
				),
			),
		);
	}
}
