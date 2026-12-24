<?php
/**
 * Image editor that resizes the same picture to the same size only once.
 *
 * @package Visual Portfolio
 */

/**
 * Nearly every fixture uploads `fixtures/image.png`, and resizing its copies
 * took most of the suite's time. The first copy is resized for real, and the
 * next ones get its files.
 */
class Visual_Portfolio_Test_Image_Editor extends WP_Image_Editor_Imagick {
	/**
	 * Results by picture, size and quality: the metadata and the file.
	 *
	 * @var array
	 */
	protected static $made = array();

	/**
	 * Create an image sub-size, or copy the one made from the same picture.
	 *
	 * @param array $size_data Width, height and crop.
	 * @return array|WP_Error The image data, as WordPress returns it.
	 */
	public function make_subsize( $size_data ) {
		$key = md5( wp_json_encode( array( md5_file( $this->file ), $this->size, $size_data, $this->get_quality() ) ) );

		if ( isset( self::$made[ $key ] ) ) {
			list( $saved, $contents ) = self::$made[ $key ];

			$path          = $this->generate_filename( "{$saved['width']}x{$saved['height']}" );
			$saved['file'] = wp_basename( $path );

			file_put_contents( $path, $contents );

			return $saved;
		}

		$saved = parent::make_subsize( $size_data );

		if ( ! is_wp_error( $saved ) ) {
			self::$made[ $key ] = array( $saved, file_get_contents( dirname( $this->file ) . '/' . $saved['file'] ) );
		}

		return $saved;
	}
}
