<?php
/**
 * Tests that every query setting of a loop reaches the query everywhere one is built.
 *
 * A setting passes several lists on its way: the conversion to the legacy
 * options, the sanitizers, the allow-list of the page count and the options the
 * REST previews accept. One that is missing from a list is dropped without an
 * error, so the page and the editor quietly show different items.
 *
 * @package Visual Portfolio
 */

/**
 * Loop query settings test case.
 */
class ClassLoopQuerySettings extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * A value other than the default for each setting, by its group in `block.json`.
	 *
	 * @var array
	 */
	const SAMPLES = array(
		'baseQuery'   => array(
			'perPage'       => 3,
			'maxPagesLimit' => 2,
		),
		'postsQuery'  => array(
			'source'             => 'page',
			'postTypesSet'       => array( 'page' ),
			'ids'                => array( 11 ),
			'excludeIds'         => array( 12 ),
			'order'              => 'asc',
			'orderBy'            => 'title',
			'offset'             => 4,
			'taxonomies'         => array( 13 ),
			'taxonomiesRelation' => 'and',
			'avoidDuplicates'    => true,
			'excludeCurrent'     => true,
			'relatedToCurrent'   => true,
			'keyword'            => 'sample',
			'sticky'             => 'only',
			'authors'            => array( 14 ),
			'formats'            => array( 'video' ),
			'excludeTaxonomies'  => array( 15 ),
			'customQuery'        => 'post_type=page',
		),
		'imagesQuery' => array(
			'images'             => array(
				array(
					'id'    => 16,
					'title' => 'Sample',
				),
			),
			'orderBy'            => 'title',
			'order'              => 'desc',
			'titlesSource'       => 'title',
			'descriptionsSource' => 'caption',
		),
	);

	/**
	 * Settings that are not part of the query, with the reason.
	 *
	 * @var array
	 */
	const NOT_QUERIED = array(
		'baseQuery.maxPages'     => 'the page count the editor stores for its own preview',
		'imagesQuery.categories' => 'the categories the images already carry, listed for the editor',
	);

	/**
	 * Boot a REST server for the routes of the editor.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		global $wp_rest_server;

		$wp_rest_server = new WP_REST_Server();

		do_action( 'rest_api_init', $wp_rest_server );

		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
	}

	/**
	 * Drop the REST server.
	 *
	 * @return void
	 */
	public function tear_down() {
		global $wp_rest_server;

		$wp_rest_server = null;

		parent::tear_down();
	}

	/**
	 * Every setting `block.json` declares, as `group.name`.
	 *
	 * @return string[]
	 */
	private static function get_declared_settings() {
		$block    = json_decode( file_get_contents( dirname( __DIR__, 3 ) . '/gutenberg/blocks/loop/block.json' ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
		$settings = array();

		foreach ( array_keys( self::SAMPLES ) as $group ) {
			foreach ( array_keys( $block['attributes'][ $group ]['default'] ) as $name ) {
				$settings[] = $group . '.' . $name;
			}
		}

		return $settings;
	}

	/**
	 * Settings of the query.
	 *
	 * @return array
	 */
	public static function data_settings() {
		$cases = array();

		foreach ( array_diff( self::get_declared_settings(), array_keys( self::NOT_QUERIED ) ) as $setting ) {
			$cases[ $setting ] = explode( '.', $setting );
		}

		return $cases;
	}

	/**
	 * Options the query is built from.
	 *
	 * @param string $route - `page`, `count`, or a REST route of the editor.
	 * @param array  $attributes - loop attributes.
	 *
	 * @return array
	 */
	private function get_options( $route, $attributes ) {
		$options = array();
		$capture = static function ( $query_opts, $query_options ) use ( &$options ) {
			$options = $query_options;

			return $query_opts;
		};

		// A loop asked for its items twice answers from memory, without a query.
		$attributes['block_id'] = wp_unique_id( 'settings-test-' );

		add_filter( 'vpf_extend_query_args', $capture, 10, 2 );

		if ( 'page' === $route || 'count' === $route ) {
			$context = Visual_Portfolio_Block_Loop::get_context_from_attributes( $attributes );
			$legacy  = Visual_Portfolio_Gutenberg::transform_context_to_attributes( $context );

			if ( 'page' === $route ) {
				Visual_Portfolio_Get::get_loop_items( $legacy, 1 );
			} else {
				Visual_Portfolio_Get::calculate_max_pages( $legacy, 1 );
			}
		} else {
			$request = new WP_REST_Request( 'POST', '/visual-portfolio/v1/' . $route );
			$request->set_header( 'content-type', 'application/json' );
			$request->set_body( wp_json_encode( $attributes ) );
			$response = rest_get_server()->dispatch( $request );

			$this->assertSame( 200, $response->get_status(), $route );
		}

		remove_filter( 'vpf_extend_query_args', $capture );

		$this->assertNotEmpty( $options, "`$route` builds no query." );

		unset( $options['id'], $options['block_id'] );

		return $options;
	}

	/**
	 * Each setting is the same option of the query on the page, in its page
	 * count and in the previews of the editor.
	 *
	 * @dataProvider data_settings
	 *
	 * @param string $group - attribute that holds the setting.
	 * @param string $name  - setting.
	 *
	 * @return void
	 */
	public function test_setting_reaches_every_query( $group, $name ) {
		$this->assertArrayHasKey( $name, self::SAMPLES[ $group ], "New setting `$group.$name`: add a value for it to SAMPLES, or say in NOT_QUERIED why no query reads it." );

		$loop    = array(
			'queryType' => 'imagesQuery' === $group ? 'images' : 'posts',
			'baseQuery' => array( 'perPage' => 6 ),
			'fresh'     => true,
		);
		$changed = $loop;

		$changed[ $group ][ $name ] = self::SAMPLES[ $group ][ $name ];

		$before  = $this->get_options( 'page', $loop );
		$after   = $this->get_options( 'page', $changed );
		$options = array_filter(
			array_keys( $after ),
			static function ( $key ) use ( $before, $after ) {
				return ! array_key_exists( $key, $before ) || $before[ $key ] !== $after[ $key ];
			}
		);

		$this->assertNotEmpty( $options, "`$group.$name` does not change the query of the page." );

		$routes = array( 'count' );

		// The editor does not send the ceiling on the pages, and a filter lists
		// the terms of every page.
		if ( 'maxPagesLimit' !== $name ) {
			array_push( $routes, 'get_loop_items', 'get_max_pages' );
		}
		if ( 'baseQuery' !== $group ) {
			$routes[] = 'get_filter_items';
		}

		foreach ( $routes as $route ) {
			$asked = $this->get_options( $route, $changed );

			foreach ( $options as $option ) {
				$this->assertEquals( $after[ $option ], $asked[ $option ] ?? null, "`$group.$name` is lost on the way to `$route`." );
			}
		}
	}

	/**
	 * A loop saved before "Exclude the current post" existed carries no value for
	 * it. A `false` there would let "Avoid duplicates" show the post being viewed.
	 *
	 * @return void
	 */
	public function test_a_loop_without_exclude_current_leaves_it_unset() {
		$loop = array(
			'queryType'  => 'posts',
			'baseQuery'  => array( 'perPage' => 6 ),
			'postsQuery' => array( 'source' => 'post' ),
			'fresh'      => true,
		);

		foreach ( array( 'page', 'count', 'get_loop_items', 'get_max_pages' ) as $route ) {
			$this->assertArrayNotHasKey( 'posts_exclude_current', $this->get_options( $route, $loop ), $route );
		}
	}

	/**
	 * The settings left out of the query still exist.
	 *
	 * @return void
	 */
	public function test_exceptions_are_declared() {
		$this->assertSame( array(), array_diff( array_keys( self::NOT_QUERIED ), self::get_declared_settings() ) );
	}
}
