<?php
/**
 * Tests for Visual_Portfolio_Get::calculate_max_pages
 *
 * @package Visual Portfolio
 */

/**
 * Max pages test case.
 */
class ClassGetPortfolioMaxPages extends WP_UnitTestCase {
	/**
	 * Clean up the request between tests.
	 *
	 * @return void
	 */
	public function tear_down() {
		unset( $_GET['vp_filter'] );

		parent::tear_down();
	}

	/**
	 * Build legacy options the same way the Gallery Loop block does.
	 *
	 * @param string $query_type - modern content source.
	 * @param int    $per_page - items per page.
	 * @param array  $query - `postsQuery` or `imagesQuery` overrides.
	 *
	 * @return array
	 */
	private function get_options( $query_type, $per_page, $query = array() ) {
		$group = 'images' === $query_type ? 'imagesQuery' : 'postsQuery';

		return Visual_Portfolio_Convert_Attributes::modern_to_legacy(
			array(
				'queryType' => $query_type,
				'baseQuery' => array( 'perPage' => $per_page ),
				$group      => $query,
			),
			true
		);
	}

	/**
	 * Build the image items the `images` content source expects.
	 *
	 * @param int    $count - number of images.
	 * @param string $category - category assigned to every image.
	 *
	 * @return array
	 */
	private function get_images( $count, $category = '' ) {
		$images = array();

		for ( $i = 0; $i < $count; $i++ ) {
			$images[] = array(
				'id'         => $i + 1,
				'categories' => $category ? array( $category ) : array(),
			);
		}

		return $images;
	}

	/**
	 * A query that fits on one page reports a single page.
	 *
	 * @return void
	 */
	public function test_single_page() {
		$max_pages = Visual_Portfolio_Get::calculate_max_pages(
			$this->get_options( 'images', 6, array( 'images' => $this->get_images( 4 ) ) )
		);

		$this->assertSame( 1, $max_pages );
	}

	/**
	 * Images are split into pages of `items_count`.
	 *
	 * @return void
	 */
	public function test_images_are_paged() {
		$max_pages = Visual_Portfolio_Get::calculate_max_pages(
			$this->get_options( 'images', 4, array( 'images' => $this->get_images( 10 ) ) )
		);

		$this->assertSame( 3, $max_pages );
	}

	/**
	 * Images may arrive as a JSON encoded string.
	 *
	 * @return void
	 */
	public function test_images_as_json_string() {
		$options           = $this->get_options( 'images', 2, array( 'images' => array() ) );
		$options['images'] = wp_json_encode( $this->get_images( 5 ) );

		$this->assertSame( 3, Visual_Portfolio_Get::calculate_max_pages( $options ) );
	}

	/**
	 * Posts are counted with a real query, and the count follows the content.
	 *
	 * This is what makes the pagination blocks correct without re-saving the
	 * post they live in.
	 *
	 * @return void
	 */
	public function test_posts_are_paged() {
		self::factory()->post->create_many( 7 );

		$options = $this->get_options( 'posts', 3, array( 'source' => 'post' ) );

		$this->assertSame( 3, Visual_Portfolio_Get::calculate_max_pages( $options ) );

		// Publishing more posts adds a page, without touching the options.
		self::factory()->post->create_many( 3 );

		$this->assertSame( 4, Visual_Portfolio_Get::calculate_max_pages( $options ) );
	}

	/**
	 * An active `vp_filter` narrows the query, so it changes the page count.
	 *
	 * @return void
	 */
	public function test_active_filter_is_applied() {
		$options = $this->get_options(
			'images',
			2,
			array(
				'images' => array_merge(
					$this->get_images( 2, 'Nature' ),
					$this->get_images( 6, 'City' )
				),
			)
		);

		$this->assertSame( 4, Visual_Portfolio_Get::calculate_max_pages( $options ) );

		$_GET['vp_filter'] = Visual_Portfolio_Get::create_slug( 'Nature' );

		$this->assertSame( 1, Visual_Portfolio_Get::calculate_max_pages( $options ) );
	}

	/**
	 * Malformed options never divide by zero or report less than one page.
	 *
	 * @return void
	 */
	public function test_malformed_options() {
		$options = $this->get_options( 'images', 0, array( 'images' => $this->get_images( 3 ) ) );

		$this->assertSame( 1, Visual_Portfolio_Get::calculate_max_pages( $options ) );

		// No content source at all.
		$this->assertSame( 1, Visual_Portfolio_Get::calculate_max_pages( array() ) );
	}

	/**
	 * Numbered pagination of a Classic gallery on the requested address.
	 *
	 * @param string $query - query string of the address.
	 * @param array  $atts  - gallery options.
	 *
	 * @return array Page count given to the pagination, number of the current page, and the pages its links lead to.
	 */
	private function get_numbered_pagination( $query, $atts ) {
		$this->go_to( home_url( '/?' . $query ) );

		$max_pages = null;
		$current   = null;
		$linked    = array();

		$args_spy = function ( $args ) use ( &$max_pages ) {
			$max_pages = $args['max_pages'];

			return $args;
		};
		$item_spy = function ( $item ) use ( &$current, &$linked ) {
			if ( $item['active'] ) {
				$current = (int) $item['label'];
			} elseif ( $item['url'] ) {
				wp_parse_str( (string) wp_parse_url( html_entity_decode( $item['url'] ), PHP_URL_QUERY ), $url_args );

				$linked[] = (int) $url_args['vp_page'];
			}

			return $item;
		};

		add_filter( 'vpf_pagination_args', $args_spy );
		add_filter( 'vpf_pagination_item_data', $item_spy );

		Visual_Portfolio_Get::get(
			array_merge(
				array(
					'block_id'                       => 'numbered-pagination',
					'content_source'                 => 'post-based',
					'items_count'                    => 2,
					'pagination'                     => 'paged',
					'pagination_paged__show_arrows'  => true,
					'pagination_paged__show_numbers' => true,
					'layout_elements'                => array(
						'items'  => array( 'elements' => array( 'items' ) ),
						'bottom' => array(
							'elements' => array( 'pagination' ),
							'align'    => 'center',
						),
					),
				),
				$atts
			)
		);

		remove_filter( 'vpf_pagination_args', $args_spy );
		remove_filter( 'vpf_pagination_item_data', $item_spy );

		return array( $max_pages, $current, $linked );
	}

	/**
	 * The numbers follow the pages the gallery has, also on an address that
	 * names a page after the last one.
	 *
	 * @return void
	 */
	public function test_numbered_pagination_ends_at_the_last_page() {
		$category = self::factory()->category->create();

		self::factory()->post->create_many( 5, array( 'post_category' => array( $category ) ) );
		update_option( 'posts_per_page', 2 );

		$posts = array( 'posts_source' => 'post' );

		$this->assertSame( array( 3, 1, array( 2, 3, 2 ) ), $this->get_numbered_pagination( 'vp_page=1', $posts ) );
		$this->assertSame( array( 3, 2, array( 1, 1, 3, 3 ) ), $this->get_numbered_pagination( 'vp_page=2', $posts ) );
		$this->assertSame( array( 3, 3, array( 2, 1, 2 ) ), $this->get_numbered_pagination( 'vp_page=3', $posts ) );

		// Both keep their items on any `vp_page`: the query sets its own page.
		$last_page    = array( 3, 3, array( 2, 1, 2 ) );
		$custom_query = array(
			'posts_source'       => 'custom_query',
			'posts_custom_query' => 'post_type=post&paged=1',
		);

		$this->assertSame( $last_page, $this->get_numbered_pagination( 'vp_page=50', $custom_query ) );
		$this->assertSame( $last_page, $this->get_numbered_pagination( "cat=$category&paged=2&vp_page=50", array( 'posts_source' => 'current_query' ) ) );
	}

	/**
	 * Only a page that has another one after it names the next page.
	 *
	 * @return void
	 */
	public function test_next_page_url_ends_at_the_last_page() {
		self::factory()->post->create_many( 5 );

		$has_next = array();

		foreach ( array( 1, 2, 3, 50 ) as $page ) {
			$this->go_to( home_url( '/?vp_page=' . $page ) );

			$config = Visual_Portfolio_Get::get_output_config(
				array(
					'block_id'       => 'next-page-url',
					'content_source' => 'post-based',
					'posts_source'   => 'post',
					'items_count'    => 2,
					'pagination'     => 'load-more',
				)
			);

			$has_next[ $page ] = (bool) $config['options']['next_page_url'];
		}

		$this->assertSame(
			array(
				1  => true,
				2  => true,
				3  => false,
				50 => false,
			),
			$has_next
		);
	}
}
