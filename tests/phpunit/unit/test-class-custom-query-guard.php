<?php
/**
 * Tests for the custom query guard: a custom query saved by a user who cannot
 * read other users' private posts asks for no status visitors may not see.
 *
 * @package Visual Portfolio
 */

/**
 * Custom query guard test case.
 */
class ClassCustomQueryGuard extends WP_UnitTestCase {
	/**
	 * Log the user out after every test.
	 *
	 * @return void
	 */
	public function tear_down() {
		global $wp_rest_server;

		$wp_rest_server = null;

		wp_set_current_user( 0 );

		foreach ( array( 'vpf_internal', 'vpf_listed' ) as $type ) {
			if ( post_type_exists( $type ) ) {
				unregister_post_type( $type );
			}
		}

		parent::tear_down();
	}

	/**
	 * A Gallery Loop block with the given custom query.
	 *
	 * @param string $query - custom query.
	 *
	 * @return string
	 */
	private function loop_block( $query ) {
		return sprintf(
			'<!-- wp:visual-portfolio/loop %s --><div class="wp-block-visual-portfolio-loop vp-block-loop"></div><!-- /wp:visual-portfolio/loop -->',
			wp_json_encode(
				array(
					'block_id'   => 'guard',
					'postsQuery' => array(
						'source'      => 'custom_query',
						'customQuery' => $query,
					),
				)
			)
		);
	}

	/**
	 * Save a page with the given content as the given role, and return what
	 * was stored.
	 *
	 * @param string      $content - post content.
	 * @param string|null $role    - role of the user saving, none for no user.
	 *
	 * @return string
	 */
	private function save_as( $content, $role ) {
		wp_set_current_user( $role ? self::factory()->user->create( array( 'role' => $role ) ) : 0 );

		$post_id = wp_insert_post(
			wp_slash(
				array(
					'post_type'    => 'page',
					'post_status'  => 'draft',
					'post_title'   => 'Guarded',
					'post_content' => $content,
				)
			)
		);

		return get_post( $post_id )->post_content;
	}

	/**
	 * Custom queries of the blocks stored in a post, in document order.
	 *
	 * @param string $content - post content.
	 *
	 * @return array
	 */
	private function stored_queries( $content ) {
		$queries = array();

		$walk = static function ( $blocks ) use ( &$walk, &$queries ) {
			foreach ( $blocks as $block ) {
				if ( isset( $block['attrs']['postsQuery']['customQuery'] ) ) {
					$queries[] = $block['attrs']['postsQuery']['customQuery'];
				} elseif ( isset( $block['attrs']['posts_custom_query'] ) ) {
					$queries[] = $block['attrs']['posts_custom_query'];
				}

				$walk( $block['innerBlocks'] );
			}
		};

		$walk( parse_blocks( $content ) );

		return $queries;
	}

	/**
	 * The statuses a stored custom query ends up asking for.
	 *
	 * @param string $query - stored custom query.
	 *
	 * @return mixed
	 */
	private function asked_statuses( $query ) {
		$vars = array();

		parse_str( html_entity_decode( $query ), $vars );

		return $vars['post_status'] ?? null;
	}

	/**
	 * Titles a visitor sees in a gallery with the given post options.
	 *
	 * @param array $options - gallery options in the legacy format.
	 *
	 * @return string[]
	 */
	private function shown_titles( $options ) {
		wp_set_current_user( 0 );

		$result = Visual_Portfolio_Items::get_loop_items(
			array_merge(
				array(
					'block_id'       => wp_unique_id( 'guard-' ),
					'content_source' => 'post-based',
					'items_count'    => -1,
				),
				$options
			)
		);

		return array_values( wp_list_pluck( $result['items'], 'title' ) );
	}

	/**
	 * Titles a visitor sees in a gallery saved with a custom query.
	 *
	 * @param string $query - custom query.
	 * @param string $role  - role of the user saving.
	 *
	 * @return string[]
	 */
	private function shown_titles_of_query( $query, $role ) {
		return $this->shown_titles(
			array(
				'posts_source'       => 'custom_query',
				'posts_custom_query' => $this->stored_queries( $this->save_as( $this->loop_block( $query ), $role ) )[0],
			)
		);
	}

	/**
	 * A post type of the site's own records, which has no page visitors open,
	 * with one record in it.
	 *
	 * @return int
	 */
	private function create_internal_post() {
		register_post_type( 'vpf_internal', array( 'taxonomies' => array( 'category' ) ) );

		return self::factory()->post->create(
			array(
				'post_type'  => 'vpf_internal',
				'post_title' => 'Internal record',
			)
		);
	}

	/**
	 * An author's gallery leaves out post types that have no page of their
	 * own, however the query spells them.
	 *
	 * @return void
	 */
	public function test_an_author_shows_post_types_visitors_can_open() {
		$this->create_internal_post();
		self::factory()->post->create( array( 'post_title' => 'Public post' ) );

		foreach ( array( 'post_type=vpf_internal', 'post_type=VPF_Internal&post_status=publish', 'post_type=vpf_,internal', 'post_type[]=vpf_internal' ) as $query ) {
			$this->assertSame( array(), $this->shown_titles_of_query( $query, 'author' ), $query );
		}

		$this->assertSame( array( 'Public post' ), $this->shown_titles_of_query( 'post_type[]=post&post_type[]=vpf_internal', 'contributor' ) );

		unregister_post_type( 'vpf_internal' );

		$this->assertSame( array(), $this->shown_titles_of_query( 'post_type=vpf_internal', 'author' ) );
	}

	/**
	 * The post type picker of a gallery follows the same rule.
	 *
	 * @return void
	 */
	public function test_an_author_picks_post_types_visitors_can_open() {
		$this->create_internal_post();
		self::factory()->post->create( array( 'post_title' => 'Public post' ) );

		$content = '<!-- wp:visual-portfolio/loop {"block_id":"a","postsQuery":{"source":"vpf_int%65ernal"}} /-->'
			. '<!-- wp:visual-portfolio/loop {"block_id":"b","postsQuery":{"source":"post_types_set","postTypesSet":["post","vpf_internal"]}} /-->'
			. '<!-- wp:visual-portfolio/block {"block_id":"c","posts_source":"vpf_internal"} /-->'
			. '<!-- wp:visual-portfolio/block {"block_id":"d","posts_source":"post_types_set","post_types_set":["vpf_internal"]} /-->';

		$blocks = parse_blocks( $this->save_as( $content, 'author' ) );

		$this->assertSame( array(), $this->shown_titles( array( 'posts_source' => $blocks[0]['attrs']['postsQuery']['source'] ) ) );
		$this->assertSame(
			array( 'Public post' ),
			$this->shown_titles(
				array(
					'posts_source'   => 'post_types_set',
					'post_types_set' => $blocks[1]['attrs']['postsQuery']['postTypesSet'],
				)
			)
		);
		$this->assertSame( array(), $this->shown_titles( array( 'posts_source' => $blocks[2]['attrs']['posts_source'] ) ) );
		$this->assertSame(
			array(),
			$this->shown_titles(
				array(
					'posts_source'   => 'post_types_set',
					'post_types_set' => $blocks[3]['attrs']['post_types_set'],
				)
			)
		);

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$post_id = self::factory()->post->create( array( 'post_author' => get_current_user_id() ) );

		add_post_meta( $post_id, 'vp_posts_source', 'vpf_internal' );
		add_post_meta( $post_id, 'vp_post_types_set', array( 'vpf_internal', 'page' ) );

		$this->assertSame( array(), $this->shown_titles( array( 'posts_source' => get_post_meta( $post_id, 'vp_posts_source', true ) ) ) );
		$this->assertSame( array( 'page' ), get_post_meta( $post_id, 'vp_post_types_set', true ) );
	}

	/**
	 * Galleries of the post types the editor offers, and of the other sources,
	 * are stored as an author wrote them.
	 *
	 * @return void
	 */
	public function test_an_authors_gallery_of_public_types_is_stored_as_written() {
		// Offered by the picker, though its posts have no page.
		register_post_type(
			'vpf_listed',
			array(
				'public'             => true,
				'publicly_queryable' => false,
			)
		);
		register_post_type( 'product', array( 'public' => true ) );

		// Registered on `init`, which the test suite does not run again after
		// resetting the post types.
		if ( ! post_type_exists( 'portfolio' ) ) {
			register_post_type( 'portfolio', array( 'public' => true ) );
		}

		$queries = array(
			'post_type=post&category_name=news&orderby=title',
			'post_type[]=page&post_type[]=portfolio',
			'post_type=product&meta_key=_price&orderby=meta_value_num',
			'post_type=vpf_listed',
			'post_type=attachment&post_status=inherit&post_mime_type=image',
			'post_type=any&s=caf%C3%A9 & bar',
			'posts_per_page=3',
		);
		$content = implode( '', array_map( array( $this, 'loop_block' ), $queries ) );

		foreach ( array( 'post', 'vpf_listed', 'ids', 'current_query', 'extension_source' ) as $source ) {
			$content .= '<!-- wp:visual-portfolio/loop {"block_id":"a","postsQuery":{"source":"' . $source . '","postTypesSet":["post","page"]}} /-->';
		}

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );

		$data = apply_filters( 'wp_insert_post_data', array( 'post_content' => wp_slash( $content ) ), array(), array(), false );

		unregister_post_type( 'product' );

		$this->assertSame( $content, wp_unslash( $data['post_content'] ) );
	}

	/**
	 * `any` stands for the post types a search looks in, which can hold one
	 * without pages. An author's gallery of `any` leaves that one out.
	 *
	 * @return void
	 */
	public function test_an_authors_gallery_of_any_type_leaves_internal_types_out() {
		$this->create_internal_post();
		get_post_type_object( 'vpf_internal' )->exclude_from_search = false;
		self::factory()->post->create( array( 'post_title' => 'Public record' ) );

		foreach ( array( 's=record', 'post_type=any&s=record', 'post_type=Any&s=record', 'post_type=ANY&s=record', 'post_type[]=any&s=record' ) as $query ) {
			$this->assertSame( array( 'Public record' ), $this->shown_titles_of_query( $query, 'author' ), $query );
			$this->assertEqualSets( array( 'Internal record', 'Public record' ), $this->shown_titles_of_query( $query, 'editor' ), $query );
		}

		// One attachment is still shown in the status it inherits, also when the post is saved another time.
		$attachment = self::factory()->attachment->create( array( 'post_title' => 'Photo' ) );

		foreach ( array( 'attachment_id=' . $attachment, 'post_type=any&attachment_id=' . $attachment, 'post_type=&attachment_id=' . $attachment ) as $query ) {
			$stored = $this->stored_queries( $this->save_as( $this->save_as( $this->loop_block( $query ), 'author' ), 'author' ) )[0];

			$this->assertSame(
				array( 'Photo' ),
				$this->shown_titles(
					array(
						'posts_source'       => 'custom_query',
						'posts_custom_query' => $stored,
					)
				),
				$query
			);
		}
	}

	/**
	 * An editor's and an administrator's gallery of an internal type shows its
	 * posts to visitors.
	 *
	 * @return void
	 */
	public function test_an_editors_gallery_of_an_internal_type_is_shown_to_visitors() {
		$record = $this->create_internal_post();

		foreach ( array( 'editor', 'administrator' ) as $role ) {
			$this->assertSame( array( 'Internal record' ), $this->shown_titles_of_query( 'post_type=vpf_internal', $role ) );
			$this->assertSame( array( 'Internal record' ), $this->shown_titles_of_query( 'post_type=vpf_internal&p=' . $record, $role ) );
		}

	}

	/**
	 * The filter of such a gallery lists the terms of its posts.
	 *
	 * @return void
	 */
	public function test_the_filter_of_an_internal_type_is_shown_to_visitors() {
		if ( ! visual_portfolio()->supports_loop_blocks() ) {
			$this->markTestSkipped( 'The Gallery Loop block family is not registered on this WordPress version.' );
		}

		$record = $this->create_internal_post();
		$term   = self::factory()->category->create( array( 'name' => 'Records' ) );

		wp_set_object_terms( $record, $term, 'category' );

		$terms = Visual_Portfolio_Filter_Terms::get(
			array(
				'block_id'           => 'guard-terms',
				'content_source'     => 'post-based',
				'posts_source'       => 'custom_query',
				'posts_custom_query' => 'post_type=vpf_internal&p=' . $record,
			)
		);

		$this->assertSame( array( 'Records' ), wp_list_pluck( $terms, 'label' ) );
	}

	/**
	 * A query written again reads as the guard read it, also when the post is
	 * saved another time.
	 *
	 * @return void
	 */
	public function test_a_rewritten_query_reads_the_same() {
		$owner = self::factory()->user->create( array( 'role' => 'editor' ) );

		self::factory()->post->create(
			array(
				'post_status' => 'draft',
				'post_title'  => 'Unfinished',
				'post_author' => $owner,
			)
		);

		$queries = array(
			'post_status=draft&x=1&amp;amp;post_status=draft',
			'post_status=draft&x=1&#37;26post_status=draft',
			'post_status=draft&post\\\\_status=draft',
			'post_status=draft&x=1&amp;#37;26post_status=draft',
		);

		foreach ( $queries as $query ) {
			$stored = $this->save_as( $this->loop_block( $query ), 'author' );

			for ( $save = 0; $save < 3; $save++ ) {
				$titles = $this->shown_titles(
					array(
						'posts_source'       => 'custom_query',
						'posts_custom_query' => $this->stored_queries( $stored )[0],
					)
				);

				$this->assertNotContains( 'Unfinished', $titles, $query );

				$stored = $this->save_as( $stored, 'author' );
			}
		}

		// The status is written first, which leaves the value with a space at the end.
		$stored = $this->stored_queries( $this->save_as( $this->loop_block( 's=R&#37;26D, 50&#37; 日本&tax_query[0][terms][]=a.b&meta_value=ABC &post_status=draft' ), 'author' ) )[0];
		$vars   = array();

		// As a gallery reads it.
		$stored = Visual_Portfolio_Security::sanitize_attributes( array( 'posts_custom_query' => $stored ) )['posts_custom_query'];

		parse_str( html_entity_decode( $stored ), $vars );

		$this->assertSame(
			array(
				'post_status' => 'publish',
				's'           => 'R&D, 50% 日本',
				'tax_query'   => array( array( 'terms' => array( 'a.b' ) ) ),
				'meta_value'  => 'ABC ',
			),
			$vars
		);
	}

	/**
	 * `inherit` is a status of attachments, so a query for them shows no
	 * revisions.
	 *
	 * @return void
	 */
	public function test_inherit_is_for_attachments_alone() {
		$post_id = self::factory()->post->create( array( 'post_title' => 'Current title' ) );

		wp_update_post(
			array(
				'ID'         => $post_id,
				'post_title' => 'Newer title',
			)
		);

		$revision = wp_save_post_revision( $post_id );
		$revision = $revision ? $revision : current( wp_get_post_revisions( $post_id ) )->ID;

		foreach ( array( 'x', $revision ) as $id ) {
			$this->assertSame( array(), $this->shown_titles_of_query( 'post_type=revision&post_status=inherit&attachment_id=' . $id, 'author' ) );
		}

		$image = self::factory()->attachment->create( array( 'post_title' => 'Photo' ) );

		$this->assertSame( array( 'Photo' ), $this->shown_titles_of_query( 'attachment_id=' . $image, 'author' ) );
		$this->assertSame( array( 'Photo' ), $this->shown_titles_of_query( 'post_type=attachment&post_status=inherit', 'author' ) );
	}

	/**
	 * A gallery in the description of a media item is checked as one in a post.
	 *
	 * @return void
	 */
	public function test_a_query_in_an_attachment_description_is_checked() {
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$attachment = self::factory()->attachment->create(
			array(
				'post_author'  => get_current_user_id(),
				'post_content' => wp_slash( $this->loop_block( 'post_type=post&post_status=draft' ) ),
			)
		);

		$this->assertSame( 'publish', $this->asked_statuses( $this->stored_queries( get_post( $attachment )->post_content )[0] ) );
	}

	/**
	 * The block renderer of the editor shows what its user may read.
	 *
	 * @return void
	 */
	public function test_the_block_renderer_shows_readable_posts_only() {
		global $wp_rest_server;

		$this->create_internal_post();
		self::factory()->post->create( array( 'post_title' => 'Public post' ) );
		self::factory()->post->create(
			array(
				'post_title'  => 'Unfinished',
				'post_status' => 'draft',
				'post_author' => self::factory()->user->create( array( 'role' => 'editor' ) ),
			)
		);

		$wp_rest_server = new WP_REST_Server();

		do_action( 'rest_api_init', $wp_rest_server );

		$render = static function ( $role, $query, $route = '/wp/v2/block-renderer/visual-portfolio/block' ) {
			wp_set_current_user( self::factory()->user->create( array( 'role' => $role ) ) );

			$request = new WP_REST_Request( 'POST', $route );
			$request->set_param( 'context', 'edit' );
			$request->set_param(
				'attributes',
				array(
					'block_id'                         => wp_unique_id( 'guard' ),
					'content_source'                   => 'post-based',
					'posts_source'                     => 'custom_query',
					'posts_custom_query'               => $query,
					'items_count'                      => -1,
					'items_style'                      => 'default',
					'items_style_default__show_title'  => true,
				)
			);

			return rest_do_request( $request )->get_data()['rendered'];
		};

		$query = 'post_type[]=post&post_type[]=vpf_internal&post_status=publish,draft';

		foreach ( array( '/wp/v2/block-renderer/visual-portfolio/block', '/WP/v2/Block-Renderer/visual-portfolio/block' ) as $route ) {
			$html = $render( 'contributor', $query, $route );

			$this->assertStringContainsString( 'Public post', $html );
			$this->assertStringNotContainsString( 'Unfinished', $html );
			$this->assertStringNotContainsString( 'Internal record', $html );
		}

		$html = $render( 'editor', 'post_type=post&post_status=publish,draft', '/wp/v2/block-renderer/visual-portfolio/block' );

		$this->assertStringContainsString( 'Public post', $html );
		$this->assertStringContainsString( 'Unfinished', $html );

		$this->assertFalse( has_filter( 'vpf_extend_query_args', array( 'Visual_Portfolio_Custom_Query_Guard', 'restrict_args' ) ) );
	}

	/**
	 * The page count of a loop without a `block_id` is made from the query as
	 * it is stored, so the statuses of that spelling are checked as well.
	 *
	 * @return void
	 */
	public function test_the_page_count_of_a_loop_without_an_id_counts_published_posts() {
		if ( ! visual_portfolio()->supports_loop_blocks() ) {
			$this->markTestSkipped( 'The Gallery Loop block family is not registered on this WordPress version.' );
		}

		self::factory()->post->create_many( 3, array( 'post_status' => 'draft' ) );
		self::factory()->post->create_many( 2 );

		$count = function ( $query ) {
			$stored = $this->stored_queries( $this->save_as( $this->loop_block( $query ), 'contributor' ) )[0];

			wp_set_current_user( 0 );

			return Visual_Portfolio_Block_Loop_Pagination::get_max_pages(
				Visual_Portfolio_Block_Loop::get_context_from_attributes(
					array(
						'queryType'  => 'posts',
						'baseQuery'  => array( 'perPage' => 1 ),
						'postsQuery' => array(
							'source'      => 'custom_query',
							'customQuery' => $stored,
						),
					)
				)
			);
		};

		$this->assertSame( 2, $count( 'post_type=post' ) );
		$this->assertSame( 2, $count( 'post_type=post&%70ost_status=draft' ) );
	}

	/**
	 * A user who cannot read other users' private posts saves a query that
	 * asks for published posts only, in a Gallery Loop at any depth and in a
	 * classic block alike.
	 *
	 * @return void
	 */
	public function test_an_author_saves_published_statuses_only() {
		$content = '<!-- wp:group --><div class="wp-block-group">' . $this->loop_block( 'post_type=post&post_status=draft,publish' ) . '</div><!-- /wp:group -->'
			. '<!-- wp:visual-portfolio/block {"block_id":"classic","content_source":"post-based","posts_source":"custom_query","posts_custom_query":"post_type=post&post.status=private"} /-->';

		$queries = $this->stored_queries( $this->save_as( $content, 'author' ) );

		$this->assertSame( 'post_status=publish&post_type=post', $queries[0] );
		$this->assertSame( 'publish', $this->asked_statuses( $queries[0] ) );
		$this->assertSame( 'publish', $this->asked_statuses( $queries[1] ) );
	}

	/**
	 * A query for one post checks no status on its own, so it is given one;
	 * one for an attachment also gets the status an attachment has.
	 *
	 * @return void
	 */
	public function test_a_query_for_one_post_is_given_published_statuses() {
		$queries = $this->stored_queries( $this->save_as( $this->loop_block( 'p=123' ) . $this->loop_block( 'attachment_id=123' ), 'author' ) );

		$this->assertSame( 'publish', $this->asked_statuses( $queries[0] ) );
		$this->assertSame( 'publish,inherit', $this->asked_statuses( $queries[1] ) );
	}

	/**
	 * A status hidden past the vars `parse_str()` reads is not read back.
	 *
	 * @return void
	 */
	public function test_a_long_query_cannot_outrun_the_guard() {
		$padding = '';

		for ( $i = 0; $i < 1200; $i++ ) {
			$padding .= '&k' . $i . '=1';
		}

		$queries = $this->stored_queries(
			$this->save_as(
				$this->loop_block( 'post_type=post&post_status=draft,private' . $padding ) . $this->loop_block( 'p=123' . $padding ),
				'author'
			)
		);

		foreach ( $queries as $query ) {
			$vars = array();

			parse_str( html_entity_decode( $query ), $vars );

			$this->assertSame( 'publish', $vars['post_status'] );
		}
	}

	/**
	 * A custom query written to a post's meta, which the shortcode and the
	 * Saved block read from any post, is checked too.
	 *
	 * @return void
	 */
	public function test_a_custom_query_in_meta_is_checked() {
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$post_id = self::factory()->post->create( array( 'post_author' => get_current_user_id() ) );

		add_post_meta( $post_id, 'vp_posts_custom_query', 'post_type=post&post_status=draft' );

		$this->assertSame( 'publish', $this->asked_statuses( get_post_meta( $post_id, 'vp_posts_custom_query', true ) ) );
	}

	/**
	 * A user who reads other users' private posts keeps what they wrote, and
	 * a save without a user is left alone.
	 *
	 * @return void
	 */
	public function test_a_reader_of_private_posts_and_a_save_without_a_user_keep_the_query() {
		$content = $this->loop_block( 'post_type=post&post_status=draft,private' );

		$this->assertSame( 'draft,private', $this->asked_statuses( $this->stored_queries( $this->save_as( $content, 'editor' ) )[0] ) );
		$this->assertSame( 'draft,private', $this->asked_statuses( $this->stored_queries( $this->save_as( $content, null ) )[0] ) );
	}

	/**
	 * Content that needs no change leaves the guard as it came, not serialized
	 * again.
	 *
	 * @return void
	 */
	public function test_content_that_needs_no_change_is_not_rewritten() {
		$content = "<!-- wp:paragraph -->\n<p>Before</p>\n<!-- /wp:paragraph -->\n\n" . $this->loop_block( 'post_type=post&category_name=news' );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$data = apply_filters( 'wp_insert_post_data', array( 'post_content' => wp_slash( $content ) ), array(), array(), false );

		$this->assertSame( $content, wp_unslash( $data['post_content'] ) );
	}

	/**
	 * The page count the editor asks for counts only what the user may read.
	 *
	 * @return void
	 */
	public function test_the_page_count_counts_readable_posts_only() {
		global $wp_rest_server;

		$owner = self::factory()->user->create( array( 'role' => 'editor' ) );

		self::factory()->post->create_many(
			3,
			array(
				'post_status' => 'draft',
				'post_author' => $owner,
			)
		);

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );

		$wp_rest_server = new WP_REST_Server();

		do_action( 'rest_api_init', $wp_rest_server );

		$request = new WP_REST_Request( 'POST', '/visual-portfolio/v1/get_max_pages' );
		$request->set_header( 'Content-Type', 'application/json' );
		$request->set_body(
			wp_json_encode(
				array(
					'queryType'  => 'posts',
					'baseQuery'  => array( 'perPage' => 1 ),
					// The whole query, as the editor sends it.
					'postsQuery' => array(
						'source'             => 'custom_query',
						'postTypesSet'       => array( 'post' ),
						'ids'                => array(),
						'excludeIds'         => array(),
						'order'              => 'desc',
						'orderBy'            => 'post_date',
						'offset'             => 0,
						'taxonomies'         => array(),
						'taxonomiesRelation' => 'or',
						'avoidDuplicates'    => false,
						'excludeCurrent'     => false,
						'keyword'            => '',
						'customQuery'        => 'post_type=post&post_status=draft',
					),
				)
			)
		);

		$this->assertLessThan( 3, rest_do_request( $request )->get_data()['max_pages'] );
	}

	/**
	 * A Saved Layout's custom query is checked when its editor saves it.
	 *
	 * @return void
	 */
	public function test_a_saved_layout_keeps_published_statuses_only() {
		global $wp_rest_server;

		// Registered on `init`, which the test suite does not run again after
		// resetting the post types.
		if ( ! post_type_exists( 'vp_lists' ) ) {
			register_post_type( 'vp_lists', array( 'map_meta_cap' => true ) );
		}

		$author = self::factory()->user->create( array( 'role' => 'administrator' ) );
		$layout = self::factory()->post->create(
			array(
				'post_type'   => 'vp_lists',
				'post_author' => $author,
			)
		);

		// An administrator who cannot read private posts, the way a site can
		// narrow the role.
		$user = new WP_User( $author );
		$user->add_cap( 'read_private_posts', false );
		$user->add_cap( 'read_private_pages', false );

		wp_set_current_user( $author );

		$wp_rest_server = new WP_REST_Server();

		do_action( 'rest_api_init', $wp_rest_server );

		$request = new WP_REST_Request( 'POST', '/visual-portfolio/v1/update_layout' );
		$request->set_param( 'post_id', $layout );
		$request->set_param( 'data', array( 'vp_posts_custom_query' => 'post_type=post&post_status=private' ) );

		rest_do_request( $request );

		$this->assertSame( 'publish', $this->asked_statuses( get_post_meta( $layout, 'vp_posts_custom_query', true ) ) );
	}
}
