<?php
/**
 * Tests that the sort and filter dropdowns carry the query string as text.
 *
 * @package Visual Portfolio
 */

/**
 * Loop form values test case.
 */
class ClassLoopFormValues extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	const SORT   = '<!-- wp:visual-portfolio/loop-sort /-->';
	const FILTER = '<!-- wp:visual-portfolio/loop-filter {"showAllItem":true,"displayAsDropdown":true} /-->';

	/**
	 * The `id` of every test shortcode that ran.
	 *
	 * Core drops what a shortcode prints inside an input, so the markup alone
	 * does not show that one ran.
	 *
	 * @var array
	 */
	private $shortcodes = array();

	/**
	 * Register the test shortcode and create categories to filter by.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		Visual_Portfolio_Filter_Terms::forget();

		foreach ( self::factory()->category->create_many( 2 ) as $category ) {
			self::factory()->post->create( array( 'post_category' => array( $category ) ) );
		}

		add_shortcode(
			'vp_test',
			function ( $attributes ) {
				$this->shortcodes[] = $attributes['id'];

				return 'output';
			}
		);
	}

	/**
	 * Leave no request and no shortcode to the next test.
	 *
	 * @return void
	 */
	public function tear_down() {
		$_GET = array();

		remove_shortcode( 'vp_test' );

		parent::tear_down();
	}

	/**
	 * A loop of posts around the given control.
	 *
	 * @param string $control - block markup of the control.
	 *
	 * @return string Serialized block.
	 */
	private function get_loop( $control ) {
		return '<!-- wp:visual-portfolio/loop {"block_id":"form-values","queryId":1,"queryType":"posts","postsQuery":{"source":"post"}} --><div class="wp-block-visual-portfolio-loop vp-block-loop">' . $control . '</div><!-- /wp:visual-portfolio/loop -->';
	}

	/**
	 * Hidden inputs in the markup, as the browser reads them.
	 *
	 * @param string $html - rendered page.
	 *
	 * @return array Pairs of a name and a value.
	 */
	private function read_hidden_inputs( $html ) {
		$inputs    = array();
		$processor = new WP_HTML_Tag_Processor( $html );

		while ( $processor->next_tag( 'input' ) ) {
			if ( 'hidden' === $processor->get_attribute( 'type' ) ) {
				$inputs[] = array( $processor->get_attribute( 'name' ), $processor->get_attribute( 'value' ) );
			}
		}

		return $inputs;
	}

	/**
	 * Hidden inputs of a control on a page requested with a query string. The
	 * page holds a shortcode of its own.
	 *
	 * @param string $control      - block markup of the control.
	 * @param string $query_string - query string of the request.
	 *
	 * @return array Pairs of a name and a value.
	 */
	private function get_hidden_inputs( $control, $query_string ) {
		wp_parse_str( $query_string, $query );

		$_GET = wp_slash( $query );

		return $this->read_hidden_inputs(
			apply_filters(
				'the_content',
				'<!-- wp:shortcode -->[vp_test id=page]<!-- /wp:shortcode -->' . $this->get_loop( $control )
			)
		);
	}

	/**
	 * A shortcode in the query string stays text, as a value and as an array
	 * key, and the one in the page still runs.
	 *
	 * @dataProvider data_shortcodes_in_the_query_string
	 *
	 * @param string $control      - block markup of the control.
	 * @param string $query_string - query string of the request.
	 * @param array  $expected     - the hidden input it becomes.
	 *
	 * @return void
	 */
	public function test_a_shortcode_in_the_query_string_stays_text( $control, $query_string, $expected ) {
		$inputs = $this->get_hidden_inputs( $control, $query_string );

		$this->assertSame( array( 'page' ), $this->shortcodes );
		$this->assertSame( array( $expected ), $inputs );
	}

	/**
	 * Controls and query strings with a shortcode in them.
	 *
	 * @return array
	 */
	public function data_shortcodes_in_the_query_string() {
		return array(
			'sort, value'       => array( self::SORT, 'zz=%5Bvp_test%20id%3Durl%5D', array( 'zz', '[vp_test id=url]' ) ),
			'filter, value'     => array( self::FILTER, 'zz=%5Bvp_test%20id%3Durl%5D', array( 'zz', '[vp_test id=url]' ) ),
			'sort, array key'   => array( self::SORT, 'zz%5Bvp_test%20id%3Durl%5D=1', array( 'zz[vp_test id=url]', '1' ) ),
			'filter, array key' => array( self::FILTER, 'zz%5Bvp_test%20id%3Durl%5D=1', array( 'zz[vp_test id=url]', '1' ) ),
		);
	}

	/**
	 * A gallery placed by its shortcode, in content that runs shortcodes again,
	 * such as a list of posts with their content.
	 *
	 * @return void
	 */
	public function test_a_shortcode_in_the_query_string_stays_text_in_a_shortcode_gallery() {
		$gallery_id = self::factory()->post->create(
			array(
				'post_type'    => 'vp_lists',
				'post_content' => $this->get_loop( self::SORT ),
			)
		);

		$_GET = array( 'zz' => '[vp_test id=url]' );

		$html = do_shortcode( do_shortcode( '[visual_portfolio id="' . $gallery_id . '"]' ) );

		$this->assertSame( array(), $this->shortcodes );
		$this->assertSame( array( array( 'zz', '[vp_test id=url]' ) ), $this->read_hidden_inputs( $html ) );
	}

	/**
	 * A gallery whose markup a shortcode filters before it returns it, such as
	 * a card of a theme, in content that runs shortcodes again.
	 *
	 * @return void
	 */
	public function test_a_shortcode_in_the_query_string_stays_text_after_kses() {
		if ( '7.1' === substr( get_bloginfo( 'version' ), 0, 3 ) ) {
			$this->markTestSkipped( 'WordPress 7.1 decodes every entity of an attribute in wp_kses().' );
		}

		$_GET = array( 'zz' => '[vp_test id=url]' );

		add_shortcode(
			'vp_card',
			function () {
				return wp_kses(
					do_blocks( $this->get_loop( self::SORT ) ),
					array(
						'input' => array(
							'type'  => true,
							'name'  => true,
							'value' => true,
						),
					)
				);
			}
		);

		$html = do_shortcode( do_shortcode( '[vp_card]' ) );

		remove_shortcode( 'vp_card' );

		$this->assertSame( array(), $this->shortcodes );
		$this->assertSame( array( array( 'zz', '[vp_test id=url]' ) ), $this->read_hidden_inputs( $html ) );
	}

	/**
	 * The rest of the query string reaches the next request under the same
	 * names, with the same values, arrays included.
	 *
	 * @return void
	 */
	public function test_the_query_string_survives_the_form() {
		$inputs = $this->get_hidden_inputs(
			self::SORT,
			'page_id=7&vp-2-page=3&vp-1-sort=title&vp-1-page=2&0=zero&tags%5B%5D=a&tags%5B%5D=b&range%5Bfrom%5D%5Bday%5D=1&note=%5Bdraft%5D+%22A%22+%26+B'
		);

		$this->assertSame(
			array(
				array( 'page_id', '7' ),
				array( 'vp-2-page', '3' ),
				array( '0', 'zero' ),
				array( 'tags[0]', 'a' ),
				array( 'tags[1]', 'b' ),
				array( 'range[from][day]', '1' ),
				array( 'note', '[draft] "A" & B' ),
			),
			$inputs
		);
	}
}
