<?php
/**
 * Tests for Visual_Portfolio_SEO_Optimization
 *
 * @package Visual Portfolio
 */

/**
 * Robots meta test case.
 */
class ClassSeoOptimization extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Drop the request state a test wrote.
	 *
	 * @return void
	 */
	public function tear_down() {
		$_GET = array();

		parent::tear_down();
	}

	/**
	 * Whether the robots meta is printed for the given query string.
	 *
	 * @param string $query - query string, without the leading question mark.
	 *
	 * @return bool
	 */
	private function has_noindex( $query ) {
		parse_str( $query, $params );

		$_GET = $params;

		ob_start();
		wp_robots();
		$output = ob_get_clean();

		return false !== strpos( $output, 'noindex' );
	}

	/**
	 * The canonical view of a page stays indexable.
	 *
	 * @return void
	 */
	public function test_untouched_page_is_indexable() {
		$this->assertFalse( $this->has_noindex( '' ) );
		$this->assertFalse( $this->has_noindex( 'utm_source=newsletter' ) );

		// Page one is the canonical view under either naming.
		$this->assertFalse( $this->has_noindex( 'vp_page=1' ) );
		$this->assertFalse( $this->has_noindex( 'vp-2-page=1' ) );
	}

	/**
	 * The legacy parameters keep their rules.
	 *
	 * @return void
	 */
	public function test_legacy_parameters_are_noindexed() {
		$this->assertTrue( $this->has_noindex( 'vp_filter=category%3Acats' ) );
		$this->assertTrue( $this->has_noindex( 'vp_sort=title' ) );
		$this->assertTrue( $this->has_noindex( 'vp_search=cats' ) );
		$this->assertTrue( $this->has_noindex( 'vp_page=2' ) );
	}

	/**
	 * A view narrowed by a single loop is a duplicate as well.
	 *
	 * @return void
	 */
	public function test_namespaced_parameters_are_noindexed() {
		$this->assertTrue( $this->has_noindex( 'vp-1-filter=category%3Acats' ) );
		$this->assertTrue( $this->has_noindex( 'vp-1-sort=title' ) );
		$this->assertTrue( $this->has_noindex( 'vp-12-page=3' ) );

		// One loop paged past its first page is enough.
		$this->assertTrue( $this->has_noindex( 'vp-1-page=1&vp-2-page=2' ) );

		$this->assertTrue( $this->has_noindex( 'vp-1-year=2024' ) );
		$this->assertTrue( $this->has_noindex( 'vp-1-field-country=norway' ) );
		$this->assertTrue( $this->has_noindex( 'vp-1-category%5B%5D=web' ) );
	}

	/**
	 * A parameter that only looks like ours does not hide the page.
	 *
	 * @return void
	 */
	public function test_unrelated_parameters_are_ignored() {
		$this->assertFalse( $this->has_noindex( 'vp_page_query=2' ) );
		$this->assertFalse( $this->has_noindex( 'vpfilter=cats' ) );
		$this->assertFalse( $this->has_noindex( 'my_vp_filter=cats' ) );
		$this->assertFalse( $this->has_noindex( 'vp_year=2024' ) );
		$this->assertFalse( $this->has_noindex( 'vp-x-year=2024' ) );
	}

	/**
	 * A seeded order is the canonical page shuffled - a duplicate of it.
	 *
	 * @return void
	 */
	public function test_random_seed_is_noindexed() {
		$this->assertTrue( $this->has_noindex( 'vpf_random_seed=1234' ) );
	}

	/**
	 * A consumer of the WordPress filter can change a gallery directive.
	 */
	public function test_gallery_noindex_can_be_removed_through_wp_robots() {
		add_filter(
			'wp_robots',
			static function ( $robots ) {
				unset( $robots['noindex'] );

				return $robots;
			},
			20
		);

		$this->assertFalse( $this->has_noindex( 'vp-1-page=2' ) );
	}

	/**
	 * Rank Math and All in One SEO print their own robots tag, which gets the directive too.
	 */
	public function test_seo_plugin_robots_get_noindex() {
		$rank_math = array(
			'index'  => 'index',
			'follow' => 'follow',
		);
		$aioseo    = array(
			'noindex'  => '',
			'nofollow' => '',
		);

		$this->assertSame( $rank_math, apply_filters( 'rank_math/frontend/robots', $rank_math ) );
		$this->assertSame( $aioseo, apply_filters( 'aioseo_robots_meta', $aioseo ) );

		$_GET = array( 'vp-1-filter' => 'category:cats' );

		$this->assertSame(
			array(
				'index'  => 'noindex',
				'follow' => 'follow',
			),
			apply_filters( 'rank_math/frontend/robots', $rank_math )
		);
		$this->assertSame(
			array(
				'noindex'  => 'noindex',
				'nofollow' => '',
			),
			apply_filters( 'aioseo_robots_meta', $aioseo )
		);
	}

	/**
	 * A filtered gallery respects the site's nofollow directive.
	 */
	public function test_gallery_robots_preserve_site_nofollow() {
		update_option( 'blog_public', '0' );
		$_GET = array( 'vp-1-page' => '2' );

		$robots = apply_filters( 'wp_robots', array() );

		$this->assertTrue( $robots['noindex'] );
		$this->assertTrue( $robots['nofollow'] );
		$this->assertArrayNotHasKey( 'follow', $robots );
	}

	/**
	 * Publish a page holding one paged Gallery Loop.
	 *
	 * @param int   $per_page - items per page.
	 * @param int   $count    - number of posts to page through.
	 * @param int[] $ids      - optional explicit posts for the loop query.
	 *
	 * @return int Post id.
	 */
	private function create_loop_page( $per_page, $count, $ids = array() ) {
		if ( ! $ids ) {
			self::factory()->post->create_many( $count );
		}

		$attrs = array(
			'block_id'   => 'seo-loop',
			'queryId'    => 1,
			'queryType'  => 'posts',
			'baseQuery'  => array( 'perPage' => $per_page ),
			'postsQuery' => $ids ? array( 'source' => 'ids', 'ids' => $ids ) : array( 'source' => 'post' ),
		);

		return self::factory()->post->create(
			array(
				'post_type'    => 'page',
				'post_content' => sprintf(
					'<!-- wp:visual-portfolio/loop %s --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-title /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->',
					wp_json_encode( $attrs )
				),
			)
		);
	}

	/**
	 * The pagination links of the document head, for the current request.
	 *
	 * @param int    $post_id - page holding the loop.
	 * @param string $query   - query string, without the leading question mark.
	 *
	 * @return string
	 */
	private function get_pagination_links( $post_id, $query ) {
		parse_str( $query, $params );

		// A test site runs on plain permalinks, so the page is addressed by a
		// query string of its own and the parameters are added to it.
		$this->go_to( add_query_arg( $params, get_permalink( $post_id ) ) );

		$_GET = $params;

		$seo = new Visual_Portfolio_SEO_Optimization();

		ob_start();
		$seo->add_pagination_links();

		return ob_get_clean();
	}

	/**
	 * A paged loop names the page before it and the page after it.
	 *
	 * @return void
	 */
	public function test_paged_loop_links_its_neighbours() {
		$this->skip_without_loop_blocks();

		$post_id = $this->create_loop_page( 2, 6 );

		$links = $this->get_pagination_links( $post_id, 'vp-1-page=2' );

		$this->assertStringContainsString( 'rel="next"', $links );
		$this->assertStringContainsString( 'vp-1-page=3', $links );

		// Page one is the canonical view, so the link back to it carries no
		// page parameter at all.
		$this->assertStringContainsString( 'rel="prev"', $links );
		$this->assertDoesNotMatchRegularExpression( '/rel="prev"[^>]*vp-1-page/', $links );
	}

	/**
	 * A query filter enabled during rendering can change the paged items.
	 */
	public function test_head_pagination_does_not_cache_items_for_render() {
		$this->skip_without_loop_blocks();

		$head_ids = self::factory()->post->create_many( 6 );
		$post_id  = $this->create_loop_page( 2, 6, $head_ids );
		$ids      = self::factory()->post->create_many( 6, array( 'post_title' => 'Render-only gallery item' ) );

		$links = $this->get_pagination_links( $post_id, 'vp-1-page=2' );

		$this->assertStringContainsString( 'rel="next"', $links );

		add_filter(
			'vpf_extend_query_args',
			static function ( $args ) use ( $ids ) {
				$args['post__in'] = $ids;
				$args['orderby']  = 'post__in';

				return $args;
			}
		);

		$html = do_blocks( get_post( $post_id )->post_content );
		$this->assertStringContainsString( 'Render-only gallery item', $html );
	}

	/**
	 * The last page has nothing after it.
	 *
	 * @return void
	 */
	public function test_last_page_has_no_next() {
		$this->skip_without_loop_blocks();

		$post_id = $this->create_loop_page( 2, 6 );

		$links = $this->get_pagination_links( $post_id, 'vp-1-page=3' );

		$this->assertStringContainsString( 'rel="prev"', $links );
		$this->assertStringNotContainsString( 'rel="next"', $links );
	}

	/**
	 * The canonical view says nothing: it would cost a query on every page of
	 * the site to find out whether there even is a second one.
	 *
	 * @return void
	 */
	public function test_first_page_is_silent() {
		$this->skip_without_loop_blocks();

		$post_id = $this->create_loop_page( 2, 6 );

		$this->assertSame( '', $this->get_pagination_links( $post_id, '' ) );
		$this->assertSame( '', $this->get_pagination_links( $post_id, 'vp-1-page=1' ) );
	}

	/**
	 * A page beyond the end of the loop is not part of the series.
	 *
	 * @return void
	 */
	public function test_page_past_the_end_is_silent() {
		$this->skip_without_loop_blocks();

		$post_id = $this->create_loop_page( 2, 6 );

		$this->assertSame( '', $this->get_pagination_links( $post_id, 'vp-1-page=9' ) );
	}
}
