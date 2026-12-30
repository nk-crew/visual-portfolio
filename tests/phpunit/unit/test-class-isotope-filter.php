<?php
/**
 * Isotope filters a gallery by a plain selector.
 *
 * @package visual-portfolio
 */

/**
 * A gallery shows and hides its items with Isotope. Isotope has a second mode
 * that passes the selector to jQuery, which reads a value that looks like
 * markup as HTML. The plugin keeps the selector a test on the element, so a
 * value saved in the page cannot turn into markup.
 */
class ClassIsotopeFilter extends WP_UnitTestCase {
	/**
	 * The hardening script loads right after Isotope.
	 *
	 * @return void
	 */
	public function test_isotope_carries_the_selector_test() {
		( new Visual_Portfolio_Assets() )->register_scripts();

		$after = wp_scripts()->get_data( 'isotope', 'after' );
		$after = is_array( $after ) ? implode( "\n", array_filter( $after ) ) : (string) $after;

		$this->assertStringContainsString( '_getFilterTest', $after );
		$this->assertStringContainsString( '.matches( filter )', $after );
		$this->assertStringNotContainsString( 'jQuery', $after );
	}
}
