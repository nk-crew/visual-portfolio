<?php
/**
 * Tests for what the Gallery Loop family hands to the outside: the texts WPML
 * translates, the pattern category a white label renames, and the translations
 * of the editor scripts.
 *
 * @package Visual Portfolio
 */

/**
 * Loop integrations test case.
 */
class ClassLoopIntegrations extends WP_UnitTestCase {
	use Visual_Portfolio_Loop_Blocks_Trait;

	/**
	 * Scripts registry before the test replaced it.
	 *
	 * @var WP_Scripts|null
	 */
	private $scripts;

	/**
	 * Skip where the family is not registered.
	 *
	 * @return void
	 */
	public function set_up() {
		parent::set_up();

		$this->skip_without_loop_blocks();

		$this->scripts = $GLOBALS['wp_scripts'] ?? null;
	}

	/**
	 * Put back the scripts registry and the screen.
	 *
	 * @return void
	 */
	public function tear_down() {
		$GLOBALS['wp_scripts'] = $this->scripts;

		set_current_screen( 'front' );

		parent::tear_down();
	}

	/**
	 * Every text a user writes into a loop block is listed for WPML, nested keys
	 * the way the classic block's images are.
	 *
	 * @return void
	 */
	public function test_wpml_config_lists_the_texts_of_the_loop_blocks() {
		$xml = simplexml_load_file( visual_portfolio()->plugin_path . 'wpml-config.xml' );

		$this->assertInstanceOf( SimpleXMLElement::class, $xml );

		$keys = array();

		foreach ( $xml->xpath( '/wpml-config/gutenberg-blocks/gutenberg-block' ) as $block ) {
			$type = (string) $block['type'];

			if ( 0 !== strpos( $type, 'visual-portfolio/' ) || 'visual-portfolio/block' === $type ) {
				continue;
			}

			if ( '0' === (string) $block['translate'] ) {
				$this->assertCount( 0, $block->xpath( './/key' ), $type );

				continue;
			}

			$this->assertSame( '1', (string) $block['translate'], $type );

			foreach ( $block->xpath( './/key[not(key)]' ) as $leaf ) {
				$path = array();

				foreach ( $leaf->xpath( 'ancestor-or-self::key' ) as $key ) {
					$path[] = (string) $key['name'];
				}

				$keys[ $type ][] = implode( '.', $path );
			}
		}

		$this->assertSame(
			array(
				'visual-portfolio/saved'                    => array( 'ghostkit.attributes.*.value' ),
				'visual-portfolio/loop'                     => array(
					'imagesQuery.images.*.title',
					'imagesQuery.images.*.description',
					'imagesQuery.images.*.alt',
					'imagesQuery.images.*.author',
					'imagesQuery.images.*.categories',
				),
				'visual-portfolio/loop-filter'              => array( 'label' ),
				'visual-portfolio/loop-filter-item'         => array( 'text' ),
				'visual-portfolio/loop-sort'                => array( 'labels.*' ),
				'visual-portfolio/loop-search'              => array( 'placeholder', 'label' ),
				'visual-portfolio/loop-pagination-next'     => array( 'label' ),
				'visual-portfolio/loop-pagination-previous' => array( 'label' ),
				'visual-portfolio/loop-pagination-trigger'  => array( 'label', 'loadingLabel' ),
				'visual-portfolio/item-read-more'           => array( 'text' ),
				'visual-portfolio/item-meta'                => array( 'prefix', 'suffix' ),
				'visual-portfolio/item-author'              => array( 'prefix' ),
				'visual-portfolio/item-categories'          => array( 'separator' ),
				'visual-portfolio/item-date'                => array( 'format' ),
			),
			$keys
		);
	}

	/**
	 * Every block has an entry, because WPML guesses the translatable attributes of a block
	 * without one and sends values such as `popup` or `300px` to translators.
	 *
	 * @return void
	 */
	public function test_wpml_config_has_an_entry_for_every_block() {
		$xml        = simplexml_load_file( visual_portfolio()->plugin_path . 'wpml-config.xml' );
		$configured = array();

		foreach ( $xml->xpath( '/wpml-config/gutenberg-blocks/gutenberg-block' ) as $block ) {
			$configured[] = (string) $block['type'];
		}

		// The legacy name of the saved layout block is registered in PHP and has no block.json.
		$names = array( 'nk/visual-portfolio' );

		foreach ( new RecursiveIteratorIterator( new RecursiveDirectoryIterator( visual_portfolio()->plugin_path . 'gutenberg', FilesystemIterator::SKIP_DOTS ) ) as $file ) {
			if ( 'block.json' === $file->getFilename() ) {
				$names[] = json_decode( file_get_contents( $file->getPathname() ), true )['name'] ?? '';
			}
		}

		$missing = array_values( array_diff( $names, $configured ) );

		$this->assertSame( array(), $missing );
	}

	/**
	 * The pattern category carries the name a white label gave the plugin.
	 *
	 * @return void
	 */
	public function test_pattern_category_follows_the_plugin_name() {
		$name = visual_portfolio()->plugin_name;

		// Stored escaped for HTML, as the plugin and the white label set it.
		visual_portfolio()->plugin_name = esc_html( 'Acme & Galleries' );

		try {
			( new Visual_Portfolio_Gutenberg() )->register_block_patterns();

			$category = WP_Block_Pattern_Categories_Registry::get_instance()->get_registered( 'visual-portfolio' );

			$this->assertSame( 'Acme & Galleries', $category['label'] );
		} finally {
			visual_portfolio()->plugin_name = $name;

			( new Visual_Portfolio_Gutenberg() )->register_block_patterns();
		}
	}

	/**
	 * The editor scripts load their JSON translations, from the plugin's own
	 * folder first and the language packs after it.
	 *
	 * @return void
	 */
	public function test_editor_scripts_load_their_translations() {
		$GLOBALS['wp_scripts'] = new WP_Scripts();

		set_current_screen( 'post' );
		add_filter( 'should_load_block_editor_scripts_and_styles', '__return_true' );

		( new Visual_Portfolio_Gutenberg() )->enqueue_block_editor_assets();

		foreach ( array( 'visual-portfolio-gutenberg', 'visual-portfolio-gutenberg-custom-post-meta' ) as $handle ) {
			$script = wp_scripts()->registered[ $handle ];

			$this->assertSame( 'visual-portfolio', $script->textdomain, $handle );
			$this->assertSame( visual_portfolio()->plugin_path . 'languages', $script->translations_path, $handle );
		}
	}

	/**
	 * A filter, a page or a gallery inside an item changes how many ids the
	 * blocks in a gallery take. WordPress numbers the classes of section styles
	 * from the same counter, and the router drops the styles of numbers the next
	 * page does not have, so the blocks after the gallery keep their numbers.
	 *
	 * @return void
	 */
	public function test_ids_after_a_loop_do_not_depend_on_what_the_loop_holds() {
		$inner = 0;

		register_block_type(
			'vpf-test/ids',
			array(
				'render_callback' => static function () use ( &$inner ) {
					for ( $i = 0; $i < $inner; $i++ ) {
						wp_unique_id();
					}

					return '<p>ids</p>';
				},
			)
		);

		$nested = '<!-- wp:visual-portfolio/loop {"block_id":"in"} --><div class="vp-block-loop"><!-- wp:vpf-test/ids /--></div><!-- /wp:visual-portfolio/loop -->';
		$taken  = function ( $count, $content ) use ( &$inner ) {
			$inner  = $count;
			$before = (int) wp_unique_id();

			do_blocks( '<!-- wp:visual-portfolio/loop {"block_id":"out"} --><div class="vp-block-loop"><!-- wp:vpf-test/ids /-->' . $content . '</div><!-- /wp:visual-portfolio/loop -->' );

			return (int) wp_unique_id() - $before;
		};

		try {
			$expected = $taken( 0, '' );

			$this->assertSame( $expected, $taken( 7, '' ) );
			$this->assertSame( $expected, $taken( 3, $nested ) );
			$this->assertSame( $expected, $taken( 1, $nested . $nested ) );

			// An extension can render a gallery without the filters of core.
			register_block_type(
				'vpf-test/direct',
				array(
					'render_callback' => static function () use ( $nested ) {
						return ( new WP_Block( parse_blocks( $nested )[0] ) )->render();
					},
				)
			);

			$this->assertSame( $expected, $taken( 3, '<!-- wp:vpf-test/direct /--><!-- wp:vpf-test/ids /-->' ) );

			// The gallery around it has no id, so only the inner one is a region.
			$after = function ( $count ) use ( &$inner, $nested ) {
				$inner  = $count;
				$before = (int) wp_unique_id();

				do_blocks( '<!-- wp:visual-portfolio/loop --><div class="vp-block-loop">' . $nested . '</div><!-- /wp:visual-portfolio/loop -->' );

				return (int) wp_unique_id() - $before;
			};

			$this->assertSame( $after( 0 ), $after( 5 ) );
		} finally {
			unregister_block_type( 'vpf-test/ids' );

			if ( WP_Block_Type_Registry::get_instance()->is_registered( 'vpf-test/direct' ) ) {
				unregister_block_type( 'vpf-test/direct' );
			}
		}
	}
}
