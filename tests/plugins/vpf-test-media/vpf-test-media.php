<?php
/**
 * Plugin Name: vpf-test-media
 * Description: Give Playwright fresh attachments without resizing identical images again, on a site without WP-Cron.
 *
 * @package Visual Portfolio
 */

defined( 'ABSPATH' ) || exit;

// ImageMagick spends 6 seconds of CPU on the sizes of an indexed PNG such as
// image-800x600.png, which most specs upload. GD makes them in 0.3.
add_filter(
	'wp_image_editors',
	function ( $editors ) {
		return array_unique( array_merge( array( 'WP_Image_Editor_GD' ), $editors ) );
	}
);

// A WP-Cron request that lands on a save of the archive page setting flushes
// the rewrite rules before the setting is stored, and the archive is lost.
remove_action( 'init', 'wp_cron' );

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'vpf-test/v1',
			'/image/(?P<hash>[a-f0-9]{64})',
			array(
				'methods'             => 'POST',
				'permission_callback' => function () {
					return current_user_can( 'manage_options' );
				},
				'callback'            => 'vpf_test_image',
			)
		);
	}
);

/**
 * Snapshot the first real REST upload outside the media library. Tests can
 * delete all attachments, edit captions or watermark files between requests.
 *
 * @param WP_REST_Request $request Fixture request.
 */
function vpf_test_image( $request ) {
	$uploads = wp_upload_dir();
	$key     = 'vpf_test_' . $request->get_url_params()['hash'];
	$cache   = $uploads['basedir'] . '/' . $key;
	$id      = absint( $request['id'] );
	if ( $id ) {
		$meta = wp_get_attachment_metadata( $id );
		$path = get_attached_file( $id );
		if ( ! wp_attachment_is_image( $id ) || ! $meta || ! wp_mkdir_p( $cache ) ) {
			return new WP_Error( 'fixture', 'Cannot snapshot image.' );
		}
		$files = array_merge( array( basename( $path ) ), wp_list_pluck( $meta['sizes'], 'file' ) );
		if ( isset( $meta['original_image'] ) ) {
			$files[] = $meta['original_image'];
		}
		foreach ( $files as $file ) {
			if ( ! copy( dirname( $path ) . '/' . $file, $cache . '/' . $file ) ) {
				return new WP_Error( 'fixture', 'Cannot save image size.' );
			}
		}
		update_option( $key, $meta, false );
		return true;
	}

	$meta = get_option( $key );
	if ( ! $meta ) {
		return false;
	}
	$name = sanitize_file_name( $request['name'] );
	$type = wp_check_filetype( $name );
	if ( ! $type['type'] || $type['type'] !== wp_get_image_mime( $cache . '/' . basename( $meta['file'] ) ) ) {
		return new WP_Error( 'fixture', 'Invalid fixture name.' );
	}
	// Let WordPress choose a unique name and fire the upload hooks. Proofing
	// uses them to remember the camera filename even if WordPress renames it.
	$original = $meta['original_image'] ?? basename( $meta['file'] );
	$upload   = wp_upload_bits( $name, null, file_get_contents( $cache . '/' . $original ) );
	if ( $upload['error'] ) {
		return new WP_Error( 'fixture', $upload['error'] );
	}
	$stem   = pathinfo( $original, PATHINFO_FILENAME );
	$prefix = pathinfo( $upload['file'], PATHINFO_FILENAME );
	$clone  = function ( $file ) use ( $cache, $uploads, $stem, $prefix ) {
		$target = $prefix . substr( $file, strlen( $stem ) );
		if ( ! copy( $cache . '/' . $file, $uploads['path'] . '/' . $target ) ) {
			throw new RuntimeException( 'Cannot copy fixture size.' );
		}
		return $target;
	};
	$file = basename( $upload['file'] );
	if ( isset( $meta['original_image'] ) ) {
		$meta['original_image'] = $file;
		$file                   = $clone( basename( $meta['file'] ) );
	}
	$meta['file'] = ltrim( $uploads['subdir'] . '/' . $file, '/' );
	foreach ( $meta['sizes'] as $size => $data ) {
		$meta['sizes'][ $size ]['file'] = $clone( $data['file'] );
	}
	$id = wp_insert_attachment(
		array(
			'post_mime_type' => $type['type'],
			'post_title'     => pathinfo( $name, PATHINFO_FILENAME ),
			'post_status'    => 'inherit',
			'guid'           => $uploads['url'] . '/' . $file,
		),
		$uploads['path'] . '/' . $file,
		0,
		true
	);
	if ( is_wp_error( $id ) ) {
		return $id;
	}
	wp_update_attachment_metadata( $id, $meta );
	return rest_do_request( '/wp/v2/media/' . $id );
}
