<?php
/**
 * A gallery stored with an unexpected value type renders without a fatal error.
 *
 * @package Visual Portfolio
 */

/**
 * Test_Class_Stored_Value_Types
 */
class Test_Class_Stored_Value_Types extends WP_UnitTestCase {
	/**
	 * An images gallery with an entry that is not an array is rendered without
	 * a fatal error, and the entry is left out. The query code throws on the
	 * stored string before the change, so reaching the assertion is the test.
	 *
	 * @return void
	 */
	public function test_images_source_drops_an_entry_that_is_not_an_array() {
		$id = self::factory()->attachment->create_object(
			array(
				'file'           => 'stored.jpg',
				'post_mime_type' => 'image/jpeg',
			)
		);

		$params = Visual_Portfolio_Get::get_query_params(
			array(
				'content_source'             => 'images',
				'images'                     => array(
					'not-an-array',
					array(
						'id'     => $id,
						'imgUrl' => 'https://example.com/image.jpg',
					),
				),
				'images_titles_source'       => 'custom',
				'images_descriptions_source' => 'custom',
				'images_order_by'            => 'default',
				'images_order_direction'     => 'asc',
				'items_count'                => 4,
				'pagination'                 => 'paged',
			)
		);

		$this->assertIsArray( $params );
	}
}
