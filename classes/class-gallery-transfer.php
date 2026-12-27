<?php
/**
 * Moves galleries with their images between sites.
 *
 * @package visual-portfolio/gallery-transfer
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_Gallery_Transfer
 *
 * The browser packs and unpacks the archive, so its size is not bound by the
 * site's upload limit. The server describes a gallery for the archive's
 * `config.json`, hands over its files, and makes the gallery again from that
 * description once the browser has uploaded them.
 *
 * In an archive an image keeps the attachment id of the site it comes from.
 * It is only a key there: the import is given the new attachment of each key,
 * and never looks the old id up.
 */
class Visual_Portfolio_Gallery_Transfer {
	/**
	 * Version of the archive's description. Files with settings only stay at
	 * `Visual_Portfolio_Saved_Layouts_REST::EXPORT_VERSION`.
	 */
	const VERSION = 2;

	/**
	 * Longest side of the smaller copy an export offers.
	 */
	const WEB_SIZE = 2560;

	/**
	 * Image settings, Pro's among them, that hold an attachment id or a list of them.
	 */
	const ID_FIELDS = array( 'album_images', 'hover_image', 'custom_popup_image', 'video_cover_image' );

	/**
	 * Image settings that hold an address.
	 */
	const URL_FIELDS = array( 'url', 'author_url', 'video_url', 'audio_url', 'hover_image' );

	/**
	 * Image settings only Pro shows.
	 */
	const PRO_FIELDS = array( 'album_images', 'hover_image', 'custom_popup_image', 'video_cover_image', 'audio_url' );

	/**
	 * Settings that name posts, terms and users of one site by their ids.
	 */
	const POSTS_QUERY_IDS  = array( 'ids', 'excludeIds', 'taxonomies', 'excludeTaxonomies', 'authors' );
	const SOURCE_QUERY_IDS = array( 'terms', 'parent' );
	const META_IDS         = array( 'vp_posts_ids', 'vp_posts_excluded_ids', 'vp_posts_taxonomies', 'vp_posts_authors', 'vp_taxonomy_terms', 'vp_taxonomy_parent' );

	/**
	 * Attachment meta with the archived file it was made from.
	 */
	const FILE_META = '_vpf_transfer_file';

	/**
	 * Constructor.
	 */
	public function __construct() {
		// REST.
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
		add_action( 'rest_after_insert_attachment', array( $this, 'record_file' ), 10, 3 );
	}

	/**
	 * Register the routes.
	 */
	public function register_routes() {
		$namespace = Visual_Portfolio_Saved_Layouts_REST::REST_NAMESPACE;
		$file_args = array(
			'file'         => array(
				'type'     => 'object',
				'required' => true,
			),
			'media'        => array( 'type' => 'object' ),
			'replaceLinks' => array(
				'type'    => 'boolean',
				'default' => false,
			),
			'importId'     => array( 'type' => 'string' ),
		);

		register_rest_route(
			$namespace,
			'/gallery-transfer/export',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'export' ),
				'permission_callback' => array( $this, 'can_export' ),
				'args'                => array(
					'ids'     => array(
						'type'    => 'array',
						'items'   => array( 'type' => 'integer' ),
						'default' => array(),
					),
					'gallery' => array(
						'type'       => 'object',
						'properties' => array(
							'title'   => array( 'type' => 'string' ),
							'content' => array( 'type' => 'string' ),
						),
					),
					'images'  => array(
						'type'    => 'boolean',
						'default' => true,
					),
				),
			)
		);

		register_rest_route(
			$namespace,
			'/gallery-transfer/file/(?P<id>\d+)',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_file' ),
				'permission_callback' => array( $this, 'can_read_file' ),
				'args'                => array(
					'size' => array(
						'type'    => 'string',
						'enum'    => array( 'original', 'web' ),
						'default' => 'original',
					),
				),
			)
		);

		register_rest_route(
			$namespace,
			'/gallery-transfer/matches',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'get_matches' ),
				'permission_callback' => array( $this, 'can_upload' ),
				'args'                => array(
					'files' => array(
						'type'     => 'array',
						'required' => true,
						'items'    => array(
							'type'       => 'object',
							'properties' => array(
								'name'        => array( 'type' => 'string' ),
								'size'        => array( 'type' => 'integer' ),
								'checksum'    => array( 'type' => 'string' ),
								'title'       => array( 'type' => 'string' ),
								'alt'         => array( 'type' => 'string' ),
								'caption'     => array( 'type' => 'string' ),
								'description' => array( 'type' => 'string' ),
								'date'        => array( 'type' => 'string' ),
							),
						),
					),
				),
			)
		);

		register_rest_route(
			$namespace,
			'/gallery-transfer/prepare',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'prepare' ),
				'permission_callback' => array( $this, 'can_prepare' ),
				'args'                => $file_args,
			)
		);

		register_rest_route(
			$namespace,
			'/gallery-transfer/import',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'import' ),
				'permission_callback' => array( $this, 'can_import' ),
				'args'                => $file_args,
			)
		);
	}

	/**
	 * Whether the user can create Saved Layouts.
	 *
	 * @return bool
	 */
	public function can_import() {
		$type = get_post_type_object( Visual_Portfolio_Saved_Layouts::POST_TYPE );

		return $type && current_user_can( $type->cap->create_posts );
	}

	/**
	 * Whether the user can upload files.
	 *
	 * @return bool
	 */
	public function can_upload() {
		return current_user_can( 'upload_files' );
	}

	/**
	 * Whether the user can put an imported gallery somewhere.
	 *
	 * @return bool
	 */
	public function can_prepare() {
		return current_user_can( 'edit_posts' ) || $this->can_import();
	}

	/**
	 * Whether the user can edit every layout asked for, or, for a gallery of
	 * the block editor, works with posts and media.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return bool
	 */
	public function can_export( $request ) {
		if ( ! $request['ids'] ) {
			return ! empty( $request['gallery'] ) && current_user_can( 'edit_posts' ) && $this->can_upload();
		}

		foreach ( $request['ids'] as $id ) {
			if ( Visual_Portfolio_Saved_Layouts::POST_TYPE !== get_post_type( $id ) || ! current_user_can( 'edit_post', $id ) ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Whether the server may hand over the file by itself.
	 *
	 * A file read from the disk passes by the rules of the web server, which
	 * keep the paid downloads of a shop closed, for one. Everyone but an
	 * administrator gets the files by their addresses, as a browser does.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return bool
	 */
	public function can_read_file( $request ) {
		return current_user_can( 'manage_options' ) && self::is_readable( (int) $request['id'] );
	}

	/**
	 * Whether the attachment exists and the user can read it.
	 *
	 * @param int $id - attachment id.
	 *
	 * @return bool
	 */
	private static function is_readable( $id ) {
		return 'attachment' === get_post_type( $id ) && current_user_can( 'read_post', $id );
	}

	/**
	 * The description of galleries and of the files they need.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response
	 */
	public function export( $request ) {
		$layouts = array_map( array( 'Visual_Portfolio_Saved_Layouts_REST', 'get_export_layout' ), $request['ids'] );

		if ( ! $layouts ) {
			$content   = (string) ( $request['gallery']['content'] ?? '' );
			$layouts[] = array(
				'title'   => sanitize_text_field( $request['gallery']['title'] ?? '' ),
				'kind'    => 'blocks',
				'content' => $content,
				'meta'    => array(),
			);
		}

		if ( ! $request['images'] ) {
			return rest_ensure_response( Visual_Portfolio_Saved_Layouts_REST::get_export_file( $layouts ) );
		}

		$ids      = array();
		$extra    = array();
		$is_dated = false;

		foreach ( $layouts as $index => $layout ) {
			$is_dated = $is_dated || 'date' === ( $layout['meta']['vp_images_order_by'] ?? '' );

			$layout['status']    = $request['ids'] ? get_post_status( $request['ids'][ $index ] ) : 'publish';
			$layout['protected'] = false;

			$layouts[ $index ] = self::map_layout(
				$layout,
				function ( $images ) use ( &$ids, &$extra ) {
					foreach ( array_filter( $images, 'is_array' ) as $image ) {
						$ids[] = (int) ( $image['id'] ?? 0 );
						$extra = array_merge( $extra, self::get_extra_media( $image ) );
					}

					return $images;
				},
				function ( $attrs ) use ( &$layout, &$is_dated ) {
					$is_dated = $is_dated || 'date' === ( $attrs['imagesQuery']['orderBy'] ?? '' );

					// Whoever gets the file must not get the password.
					if ( ! empty( $attrs['sourceQuery']['protection']['passwordText'] ) ) {
						$layout['protected'] = $layout['protected'] || ! empty( $attrs['sourceQuery']['protection']['password'] );
						unset( $attrs['sourceQuery']['protection']['passwordText'] );
					}

					return $attrs;
				}
			);

			if ( ! empty( $layout['meta']['vp_password_protection_password'] ) ) {
				$layout['protected'] = $layout['protected'] || ! empty( $layout['meta']['vp_password_protection'] );
				unset( $layouts[ $index ]['meta']['vp_password_protection_password'] );
			}

			$layouts[ $index ]['meta']      = (object) $layouts[ $index ]['meta'];
			$layouts[ $index ]['protected'] = $layout['protected'];
		}

		$media   = array();
		$missing = array();
		$all     = array_unique( array_merge( $ids, $extra ) );

		_prime_post_caches( $all, false );

		foreach ( $all as $id ) {
			// The gallery already shows nothing for an attachment that is gone.
			if ( 'attachment' !== get_post_type( $id ) ) {
				continue;
			}

			// It does show one this user cannot read, such as an image of another author's draft.
			if ( ! self::is_readable( $id ) ) {
				$missing[] = '#' . $id;
				continue;
			}

			$item = self::describe_media( $id ) + array( 'isExtra' => ! in_array( $id, $ids, true ) );

			// The new site keeps the date of an upload only where a gallery is sorted by it.
			if ( $is_dated ) {
				$item['date'] = mysql_to_rfc3339( get_post( $id )->post_date );
			}

			if ( $item['sizes'] || ( $item['url'] && ! self::is_local_url( $item['url'] ) ) ) {
				$media[] = $item;
			} else {
				$missing[] = $item['name'];
			}
		}

		return rest_ensure_response(
			array(
				'type'    => Visual_Portfolio_Saved_Layouts_REST::EXPORT_TYPE,
				'version' => self::VERSION,
				'site'    => home_url(),
				'uploads' => self::get_uploads_url(),
				'layouts' => $layouts,
				'media'   => $media,
				'missing' => $missing,
			)
		);
	}

	/**
	 * Address of the uploads folder.
	 *
	 * @return string
	 */
	private static function get_uploads_url() {
		return wp_get_upload_dir()['baseurl'];
	}

	/**
	 * An address without its scheme and `www.`, which vary for one page.
	 *
	 * @param string $url - address.
	 *
	 * @return string
	 */
	private static function get_bare_url( $url ) {
		return (string) preg_replace( '#^(https?:)?//(www\.)?#i', '', $url );
	}

	/**
	 * An address without its query and fragment.
	 *
	 * @param string $url - address.
	 *
	 * @return string
	 */
	private static function get_url_path( $url ) {
		return substr( $url, 0, strcspn( $url, '?#' ) );
	}

	/**
	 * Whether an address is under another one.
	 *
	 * @param string $url - address.
	 * @param string $base - address it may start with.
	 *
	 * @return bool
	 */
	private static function is_url_under( $url, $base ) {
		$base = untrailingslashit( self::get_bare_url( $base ) );
		$bare = self::get_bare_url( $url );

		return $base && $bare !== $url && 0 === stripos( $bare, $base ) && in_array( substr( $bare, strlen( $base ), 1 ), array( '', '/', '?', '#' ), true );
	}

	/**
	 * Whether an address is a file of this site's uploads folder.
	 *
	 * @param string $url - address.
	 *
	 * @return bool
	 */
	private static function is_local_url( $url ) {
		return self::is_url_under( $url, self::get_uploads_url() );
	}

	/**
	 * Attachments an image of a gallery needs besides its own: the ones of its
	 * other settings, and the files it links to.
	 *
	 * @param array $image - image.
	 *
	 * @return int[]
	 */
	private static function get_extra_media( $image ) {
		$ids = array();

		foreach ( self::ID_FIELDS as $field ) {
			foreach ( (array) ( $image[ $field ] ?? array() ) as $value ) {
				$ids[] = is_numeric( $value ) ? (int) $value : 0;
			}
		}

		foreach ( self::URL_FIELDS as $field ) {
			$url = $image[ $field ] ?? '';

			if ( is_string( $url ) && self::is_local_url( $url ) && ( $image['imgUrl'] ?? '' ) !== $url ) {
				$ids[] = attachment_url_to_postid( self::get_url_path( $url ) );
			}
		}

		return $ids;
	}

	/**
	 * What the archive tells about an attachment.
	 *
	 * @param int $id - attachment id.
	 *
	 * @return array `sizes` holds the bytes of each copy on this server's disk, `urls` their addresses where `get_file()` does not serve this user.
	 */
	private static function describe_media( $id ) {
		$post  = get_post( $id );
		$url   = (string) wp_get_attachment_url( $id );
		$sizes = array();
		$urls  = array();
		$name  = '';
		// A plugin that hands files over by itself has addresses of its own, and
		// gives those who cannot use `get_file()` one file of each attachment.
		$attached = (string) get_attached_file( $id );
		$is_plain = current_user_can( 'manage_options' ) || wp_basename( self::get_url_path( $url ) ) === wp_basename( $attached );

		foreach ( array( 'original', 'web' ) as $size ) {
			$path = self::get_file_path( $id, $size );

			if ( $path ) {
				$sizes[ $size ] = filesize( $is_plain || ! is_file( $attached ) ? $path : $attached );
				$urls[ $size ]  = $is_plain ? path_join( dirname( $url ), wp_basename( $path ) ) : $url;
				$name           = $name ? $name : wp_basename( $path );
			}
		}

		return array(
			'id'          => $id,
			'name'        => $name ? $name : wp_basename( (string) get_post_meta( $id, '_wp_attached_file', true ) ),
			'type'        => $post->post_mime_type,
			'url'         => $url,
			'title'       => $post->post_title,
			'alt'         => (string) get_post_meta( $id, '_wp_attachment_image_alt', true ),
			'caption'     => $post->post_excerpt,
			'description' => $post->post_content,
			'sizes'       => $sizes,
			'urls'        => current_user_can( 'manage_options' ) ? array() : $urls,
		);
	}

	/**
	 * The file an attachment was made from.
	 *
	 * Core keeps naming the upload the original after a crop in the media
	 * library, and after it converted the upload to another format. Then the
	 * attachment's own file is what the gallery shows.
	 *
	 * @param int $id - attachment id.
	 *
	 * @return string path, or an empty string when the server has no such file.
	 */
	private static function get_source_path( $id ) {
		$attached = (string) get_attached_file( $id );
		$original = (string) wp_get_original_image_path( $id );
		$stem     = pathinfo( $original, PATHINFO_FILENAME );
		$scaled   = array( $stem . '-scaled', $stem . '-rotated' );

		if ( $original && is_file( $original ) && in_array( pathinfo( $attached, PATHINFO_FILENAME ), $scaled, true ) && pathinfo( $attached, PATHINFO_EXTENSION ) === pathinfo( $original, PATHINFO_EXTENSION ) ) {
			return $original;
		}

		return $attached && is_file( $attached ) ? $attached : '';
	}

	/**
	 * The file of an attachment an export takes.
	 *
	 * @param int    $id - attachment id.
	 * @param string $size - `original`, or `web` for a copy of at most `WEB_SIZE` where there is one.
	 *
	 * @return string path, or an empty string when the server has no such file.
	 */
	private static function get_file_path( $id, $size ) {
		$source = self::get_source_path( $id );

		// A smaller copy of a GIF does not move.
		if ( 'original' === $size || ! wp_attachment_is_image( $id ) || 'image/gif' === get_post_mime_type( $id ) ) {
			return $source;
		}

		$attached = (string) get_attached_file( $id );
		$meta     = wp_get_attachment_metadata( $id );
		$width    = (int) ( $meta['width'] ?? 0 );
		$height   = (int) ( $meta['height'] ?? 0 );
		$best     = is_file( $attached ) ? $attached : $source;

		if ( max( $width, $height ) <= self::WEB_SIZE ) {
			return $best;
		}

		$longest = 0;

		foreach ( $meta['sizes'] ?? array() as $copy ) {
			$side = max( $copy['width'], $copy['height'] );
			$path = path_join( dirname( $attached ), wp_basename( $copy['file'] ) );

			// A cropped copy, or one too small for a screen, does not stand in for the photo.
			if ( $side > $longest && $side >= self::WEB_SIZE / 2 && $side <= self::WEB_SIZE && wp_image_matches_ratio( $width, $height, $copy['width'], $copy['height'] ) && is_file( $path ) ) {
				$longest = $side;
				$best    = $path;
			}
		}

		return $best;
	}

	/**
	 * Hand over the file of an attachment.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_file( $request ) {
		$path = self::get_file_path( (int) $request['id'], $request['size'] );

		if ( ! $path ) {
			return new WP_Error( 'vpf_file_missing', __( 'The file is missing on this site.', 'visual-portfolio' ), array( 'status' => 404 ) );
		}

		$response = new WP_REST_Response( null, 200, array( 'Content-Type' => 'application/octet-stream' ) );

		add_filter(
			'rest_pre_serve_request',
			static function ( $served, $result ) use ( $path, $response ) {
				if ( $result !== $response ) {
					return $served;
				}

				// A buffer would hold the whole file in memory.
				while ( ob_get_level() && ob_end_clean() ) {
					continue;
				}

				readfile( $path ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_readfile

				return true;
			},
			10,
			2
		);

		return $response;
	}

	/**
	 * Attachments of this site whose content is that of a file.
	 *
	 * Names narrow the library down, since a checksum of every file on the
	 * disk would take minutes, and the size and the CRC-32 decide. The same
	 * photo with another caption is not a match: the gallery would show it.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response `matches`: a list of attachment ids for each of `files`.
	 */
	public function get_matches( $request ) {
		$files = $request['files'];
		$known = array();
		$found = array();

		foreach ( $files as $file ) {
			$known[ self::get_name_key( sanitize_file_name( $file['name'] ?? '' ) ) ] = array();
		}

		self::add_attachments_named( $known );
		_prime_post_caches( array_merge( ...array_values( $known ) ), false );

		// The photos of one shoot share a name but for its number, so each file
		// of theirs is measured once, not once per photo.
		$paths    = array();
		$recorded = array();

		foreach ( $known as $key => $ids ) {
			foreach ( $ids as $id ) {
				$path = self::is_readable( $id ) ? self::get_source_path( $id ) : '';

				if ( $path ) {
					$paths[ $key ][ filesize( $path ) ][ $id ] = $path;

					// A crop in the media library gives the attachment another file.
					$record = get_post_meta( $id, self::FILE_META, true );

					// Later the file may have been replaced on purpose.
					if ( is_array( $record ) && wp_basename( $path ) === $record['name'] && time() - $record['time'] < DAY_IN_SECONDS ) {
						$recorded[ $record['file'] ][] = $id;
					}
				}
			}
		}

		$checksums = array();

		foreach ( $files as $index => $file ) {
			$key             = self::get_name_key( sanitize_file_name( $file['name'] ?? '' ) );
			$found[ $index ] = array();

			foreach ( $paths[ $key ][ (int) ( $file['size'] ?? 0 ) ] ?? array() as $id => $path ) {
				$checksums[ $path ] ??= hash_file( 'crc32b', $path );

				if ( ( $file['checksum'] ?? '' ) === $checksums[ $path ] && self::has_texts( $id, $file ) ) {
					$found[ $index ][] = $id;
				}
			}

			foreach ( $recorded[ self::get_file_key( $file ) ] ?? array() as $id ) {
				if ( ! in_array( $id, $found[ $index ], true ) && self::has_texts( $id, $file ) ) {
					$found[ $index ][] = $id;
				}
			}
		}

		return rest_ensure_response( array( 'matches' => $found ) );
	}

	/**
	 * Remember which file of an archive an upload was made from, and keep the
	 * title and the caption it had there.
	 *
	 * Plugins that compress uploads change the file on the disk, and the same
	 * archive chosen again would not recognize it. An empty title or caption
	 * WordPress fills in from the photo's EXIF.
	 *
	 * @param WP_Post         $attachment - attachment.
	 * @param WP_REST_Request $request - request; `vpf_transfer` holds the size, the checksum and the texts.
	 * @param bool            $creating - whether the attachment is new.
	 */
	public function record_file( $attachment, $request, $creating ) {
		$file = $request['vpf_transfer'];

		if ( $creating && is_array( $file ) ) {
			update_post_meta(
				$attachment->ID,
				self::FILE_META,
				array(
					'file' => self::get_file_key( $file ),
					'name' => wp_basename( (string) get_attached_file( $attachment->ID ) ),
					'time' => time(),
				)
			);
			wp_update_post(
				wp_slash(
					array(
						'ID'           => $attachment->ID,
						'post_title'   => $file['title'] ?? '',
						'post_excerpt' => $file['caption'] ?? '',
					)
				)
			);
		}
	}

	/**
	 * An archived file by its content.
	 *
	 * @param array $file - `size` and `checksum`.
	 *
	 * @return string
	 */
	private static function get_file_key( $file ) {
		return (int) ( $file['size'] ?? 0 ) . '-' . sanitize_key( $file['checksum'] ?? '' );
	}

	/**
	 * Whether an attachment carries the texts, and the date if there is one, a
	 * gallery may show of the archived image or sort it by.
	 *
	 * @param int   $id - attachment id.
	 * @param array $file - image of the archive.
	 *
	 * @return bool
	 */
	private static function has_texts( $id, $file ) {
		$post = get_post( $id );

		foreach ( array(
			'title'       => 'post_title',
			'caption'     => 'post_excerpt',
			'description' => 'post_content',
		) as $key => $field ) {
			// An upload keeps them the way this user's rights allow.
			if ( wp_unslash( sanitize_post_field( $field, wp_slash( $file[ $key ] ?? '' ), 0, 'db' ) ) !== $post->$field ) {
				return false;
			}
		}

		return sanitize_text_field( $file['alt'] ?? '' ) === (string) get_post_meta( $id, '_wp_attachment_image_alt', true )
			&& ( empty( $file['date'] ) || mysql_to_rfc3339( $post->post_date ) === $file['date'] );
	}

	/**
	 * A file name without what WordPress adds to it on an upload.
	 *
	 * @param string $name - file name.
	 *
	 * @return string
	 */
	private static function get_name_key( $name ) {
		return strtolower( preg_replace( '/(-(scaled|rotated|\d+))+$/', '', pathinfo( $name, PATHINFO_FILENAME ) ) . '.' . pathinfo( $name, PATHINFO_EXTENSION ) );
	}

	/**
	 * Collect the attachments under each name.
	 *
	 * A file name has no index in the database, so one pass over all of them
	 * costs less than a search for each file of an archive.
	 *
	 * @param array $known - lists of ids by `get_name_key()`, filled in place.
	 */
	private static function add_attachments_named( &$known ) {
		global $wpdb;

		$last = 0;

		do {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			$rows = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT meta_id, post_id, meta_value FROM {$wpdb->postmeta} WHERE meta_key = '_wp_attached_file' AND meta_id > %d ORDER BY meta_id LIMIT 10000",
					$last
				)
			);

			foreach ( $rows as $row ) {
				$key  = self::get_name_key( wp_basename( $row->meta_value ) );
				$last = (int) $row->meta_id;

				if ( isset( $known[ $key ] ) ) {
					$known[ $key ][] = (int) $row->post_id;
				}
			}
		} while ( 10000 === count( $rows ) );
	}

	/**
	 * What an import of a file would make here. Changes nothing.
	 *
	 * Without `media` it answers as if every file of the archive were
	 * uploaded. With it, the answer carries the content of each gallery, for
	 * the block editor to insert.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function prepare( $request ) {
		$file = $request['file'];

		if ( Visual_Portfolio_Saved_Layouts_REST::EXPORT_TYPE !== ( $file['type'] ?? '' ) || ! is_array( $file['layouts'] ?? null ) ) {
			return new WP_Error( 'vpf_import_invalid', __( 'This file does not hold a gallery.', 'visual-portfolio' ), array( 'status' => 400 ) );
		}

		if ( (int) ( $file['version'] ?? 0 ) > self::VERSION ) {
			return new WP_Error( 'vpf_import_newer', __( 'This file was made by a newer version of the plugin.', 'visual-portfolio' ), array( 'status' => 400 ) );
		}

		if ( (int) ( $file['version'] ?? 0 ) < self::VERSION ) {
			return rest_ensure_response( array( 'dropped' => Visual_Portfolio_Saved_Layouts_REST::count_missing_images( $file ) ) );
		}

		$has_media = is_array( $request['media'] );
		$listed    = self::get_listed_media( $file );
		$map       = $has_media ? self::get_media_map( $request['media'] ) : array_fill_keys( array_keys( $listed ), 0 );
		$layouts   = array();

		foreach ( $file['layouts'] as $index => $layout ) {
			$layout = self::localize_layout( $layout, $file, $map, $request['replaceLinks'] );

			if ( $layout ) {
				$layouts[] = array(
					'index'  => $index,
					'title'  => $layout['title'],
					'kind'   => $layout['kind'],
					'status' => $layout['status'],
				) + $layout['facts'] + ( $has_media ? array( 'content' => $layout['content'] ) : array() );
			}
		}

		$blocked = array();

		foreach ( $listed as $id => $item ) {
			if ( (int) ( $item['size'] ?? 0 ) > wp_max_upload_size() ) {
				$blocked[ $id ] = 'size';
			} elseif ( ! wp_check_filetype( sanitize_file_name( $item['name'] ?? '' ) )['type'] ) {
				$blocked[ $id ] = 'type';
			}
		}

		return rest_ensure_response(
			array(
				'layouts'       => $layouts,
				'blocked'       => (object) $blocked,
				'canUpload'     => $this->can_upload(),
				'maxUploadSize' => wp_max_upload_size(),
				'isPro'         => visual_portfolio()->is_pro(),
			)
		);
	}

	/**
	 * Create the Saved Layouts of an archive whose files are uploaded.
	 *
	 * @param WP_REST_Request $request - request; `media` holds the new attachment id by the archive's, `importId` is the same for each retry.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function import( $request ) {
		$file = $request['file'];

		if ( Visual_Portfolio_Saved_Layouts_REST::EXPORT_TYPE !== ( $file['type'] ?? '' ) || self::VERSION !== (int) ( $file['version'] ?? 0 ) || ! is_array( $file['layouts'] ?? null ) ) {
			return new WP_Error( 'vpf_import_invalid', __( 'This file does not hold a gallery.', 'visual-portfolio' ), array( 'status' => 400 ) );
		}

		$map     = self::get_media_map( (array) $request['media'] );
		$created = array();
		$failed  = array();
		$dropped = 0;

		// The answer to a request can be lost after the layouts are made, so a
		// retry finds here which of them it has.
		$key = 'vpf_transfer_' . md5( get_current_user_id() . $request['importId'] );

		if ( $request['importId'] && ! self::lock( $key ) ) {
			return new WP_Error( 'vpf_import_running', __( 'The site is still creating the gallery. Try again in a minute.', 'visual-portfolio' ), array( 'status' => 409 ) );
		}

		$made = $request['importId'] ? (array) get_transient( $key ) : array();

		foreach ( $file['layouts'] as $index => $source ) {
			$layout = self::localize_layout( $source, $file, $map, $request['replaceLinks'] );

			if ( $layout && ! empty( $made[ $index ] ) && get_post( $made[ $index ] ) ) {
				$created[] = $made[ $index ];
				$dropped  += $layout['facts']['dropped'];
				continue;
			}

			$id = $layout
				? Visual_Portfolio_Saved_Layouts_REST::create_layout( $layout['title'], $layout['status'], $layout['content'], $layout['meta'] )
				: new WP_Error( 'vpf_import_empty', __( 'The file has no data for this layout.', 'visual-portfolio' ) );

			if ( is_wp_error( $id ) ) {
				$failed[] = array(
					'index'   => $index,
					'title'   => $layout['title'] ?? '',
					'message' => $id->get_error_message(),
				);
				continue;
			}

			$created[] = $id;
			$dropped  += $layout['facts']['dropped'];

			if ( $request['importId'] ) {
				$made[ $index ] = $id;
				set_transient( $key, $made, HOUR_IN_SECONDS );
			}
		}

		return rest_ensure_response(
			array(
				'created'       => $created,
				'failed'        => $failed,
				'droppedImages' => $dropped,
			)
		);
	}

	/**
	 * Wait for an earlier request that may still be at work after the browser
	 * gave up on it. The database lets go of the lock when the request ends.
	 *
	 * @param string $name - name of the lock.
	 *
	 * @return bool
	 */
	private static function lock( $name ) {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		return '0' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK( %s, 20 )', $name ) );
	}

	/**
	 * Files an archive lists, by their id in it.
	 *
	 * @param array $file - the archive's description.
	 *
	 * @return array
	 */
	private static function get_listed_media( $file ) {
		$listed = array();

		foreach ( (array) ( $file['media'] ?? array() ) as $item ) {
			if ( is_array( $item ) && ! empty( $item['id'] ) ) {
				$listed[ (int) $item['id'] ] = $item;
			}
		}

		return $listed;
	}

	/**
	 * New attachments by the ids of an archive, without those the user cannot read.
	 *
	 * @param array $media - ids by ids.
	 *
	 * @return int[]
	 */
	private static function get_media_map( $media ) {
		$media = array_map( 'intval', $media );

		_prime_post_caches( array_values( $media ), false );

		return array_filter(
			$media,
			static function ( $id ) {
				return self::is_readable( $id );
			}
		);
	}

	/**
	 * A layout of an archive the way this site would keep it.
	 *
	 * @param mixed $layout - layout of the archive.
	 * @param array $file - the archive's description.
	 * @param int[] $map - attachment ids by the ids of the archive.
	 * @param bool  $replace_links - whether links to the archive's site lead to this one.
	 *
	 * @return array|null
	 */
	private static function localize_layout( $layout, $file, $map, $replace_links ) {
		if ( ! is_array( $layout ) ) {
			return null;
		}

		$site     = is_string( $file['site'] ?? null ) ? $file['site'] : '';
		$uploads  = is_string( $file['uploads'] ?? null ) ? $file['uploads'] : '';
		$is_moved = self::get_bare_url( untrailingslashit( $site ) ) !== self::get_bare_url( untrailingslashit( home_url() ) );
		$urls     = array();
		$facts    = array(
			'images'    => 0,
			'dropped'   => 0,
			'external'  => 0,
			'links'     => 0,
			'cleared'   => false,
			'custom'    => false,
			'pro'       => false,
			'remote'    => false,
			'protected' => ! empty( $layout['protected'] ),
			'source'    => 'images',
		);

		foreach ( self::get_listed_media( $file ) as $id => $item ) {
			if ( isset( $map[ $id ] ) && is_string( $item['url'] ?? null ) && $item['url'] ) {
				$urls[ self::get_bare_url( $item['url'] ) ] = $map[ $id ];
			}
		}

		$map_url = static function ( $url ) use ( $urls, $site, $uploads, $is_moved, $replace_links, &$facts ) {
			$bare = self::get_bare_url( $url );
			$path = isset( $urls[ $bare ] ) ? $bare : self::get_url_path( $bare );

			if ( isset( $urls[ $path ] ) ) {
				return wp_get_attachment_url( $urls[ $path ] ) . substr( $bare, strlen( $path ) );
			}

			if ( ! $is_moved || ! self::is_url_under( $url, $site ) || self::is_url_under( $url, $uploads ) ) {
				return $url;
			}

			++$facts['links'];

			return $replace_links ? home_url( substr( $bare, strlen( untrailingslashit( self::get_bare_url( $site ) ) ) ) ) : $url;
		};

		$status = $layout['status'] ?? 'publish';
		$result = self::map_layout(
			array(
				'title'   => sanitize_text_field( $layout['title'] ?? '' ),
				'kind'    => 'legacy' === ( $layout['kind'] ?? '' ) ? 'legacy' : 'blocks',
				// A layout does not go public before its author publishes it or sets its password.
				'status'  => in_array( $status, array( 'publish', 'private' ), true ) && ! $facts['protected'] ? $status : 'draft',
				'content' => is_string( $layout['content'] ?? null ) ? $layout['content'] : '',
				'meta'    => is_array( $layout['meta'] ?? null ) ? $layout['meta'] : array(),
			),
			static function ( $images ) use ( $map, $map_url, &$facts ) {
				$kept = array();

				foreach ( $images as $image ) {
					$image = is_array( $image ) ? self::localize_image( $image, $map, $map_url, $facts ) : null;

					if ( $image ) {
						$kept[] = $image;
					} else {
						++$facts['dropped'];
					}
				}

				$facts['images'] += count( $kept );

				return $kept;
			},
			static function ( $attrs ) use ( $is_moved, &$facts ) {
				$facts['source'] = $attrs['queryType'] ?? 'posts';

				// It would sync with whatever layout has that id here.
				unset( $attrs['savedLayout'] );

				if ( ! $is_moved ) {
					return $attrs;
				}

				$facts['custom'] = 'posts' === $facts['source'] && 'custom_query' === ( $attrs['postsQuery']['source'] ?? '' );

				foreach ( array(
					'postsQuery'  => self::POSTS_QUERY_IDS,
					'sourceQuery' => self::SOURCE_QUERY_IDS,
				) as $query => $keys ) {
					foreach ( $keys as $key ) {
						if ( ! empty( $attrs[ $query ][ $key ] ) ) {
							$facts['cleared']        = true;
							$attrs[ $query ][ $key ] = is_array( $attrs[ $query ][ $key ] ) ? array() : '';
						}
					}
				}

				return $attrs;
			}
		);

		if ( 'legacy' === $result['kind'] ) {
			$facts['source'] = $result['meta']['vp_content_source'] ?? 'images';
			$facts['custom'] = $is_moved && 'post-based' === $facts['source'] && 'custom_query' === ( $result['meta']['vp_posts_source'] ?? '' );

			foreach ( $is_moved ? self::META_IDS : array() as $key ) {
				if ( ! empty( $result['meta'][ $key ] ) ) {
					$facts['cleared'] = true;
					unset( $result['meta'][ $key ] );
				}
			}
		}

		if ( in_array( $facts['source'], array( 'social-stream', 'taxonomies' ), true ) ) {
			$facts['pro'] = true;
		}

		$facts['remote'] = $is_moved && $uploads && false !== stripos( $result['content'] . wp_json_encode( $result['meta'], JSON_UNESCAPED_SLASHES ), self::get_bare_url( $uploads ) . '/' );
		$result['facts'] = $facts;

		return $result;
	}

	/**
	 * An image of an archive with the attachments and addresses of this site.
	 *
	 * @param array    $image - image.
	 * @param int[]    $map - attachment ids by the ids of the archive.
	 * @param callable $map_url - address of this site for one of the archive's.
	 * @param array    $facts - facts about the layout, updated in place.
	 *
	 * @return array|null null for an image whose file did not arrive.
	 */
	private static function localize_image( $image, $map, $map_url, &$facts ) {
		$old_id = (int) ( $image['id'] ?? 0 );

		if ( $old_id ? ! isset( $map[ $old_id ] ) : empty( $image['imgUrl'] ) ) {
			return null;
		}

		foreach ( self::PRO_FIELDS as $field ) {
			if ( ! empty( $image[ $field ] ) ) {
				$facts['pro'] = true;
			}
		}

		foreach ( self::URL_FIELDS as $field ) {
			if ( ! empty( $image[ $field ] ) && is_string( $image[ $field ] ) && ! is_numeric( $image[ $field ] ) ) {
				$image[ $field ] = $map_url( $image[ $field ] );
			}
		}

		foreach ( self::ID_FIELDS as $field ) {
			if ( empty( $image[ $field ] ) ) {
				continue;
			}

			if ( is_array( $image[ $field ] ) ) {
				$new = array();

				foreach ( $image[ $field ] as $value ) {
					if ( is_numeric( $value ) && isset( $map[ (int) $value ] ) ) {
						$new[] = $map[ (int) $value ];
					} else {
						++$facts['dropped'];
					}
				}

				$image[ $field ] = $new;
			} elseif ( is_numeric( $image[ $field ] ) ) {
				$new = $map[ (int) $image[ $field ] ] ?? null;

				if ( null !== $new ) {
					$image[ $field ] = is_string( $image[ $field ] ) ? (string) $new : $new;
				} else {
					unset( $image[ $field ] );
					++$facts['dropped'];
				}
			}
		}

		if ( ! $old_id ) {
			++$facts['external'];

			return $image;
		}

		$id          = $map[ $old_id ];
		$image['id'] = $id;

		if ( isset( $image['imgUrl'] ) ) {
			$image['imgUrl'] = (string) wp_get_attachment_url( $id );
		}

		if ( isset( $image['imgThumbnailUrl'] ) ) {
			$image['imgThumbnailUrl'] = (string) Visual_Portfolio_Images::wp_get_attachment_image_url( $id, 'large' );
		}

		return $image;
	}

	/**
	 * Change the galleries of a layout, in its blocks and in its `vp_images`.
	 *
	 * @param array    $layout - layout with `content` and `meta`.
	 * @param callable $map_images - changes a list of images.
	 * @param callable $map_loop - changes the attributes of a Gallery Loop.
	 *
	 * @return array
	 */
	private static function map_layout( $layout, $map_images, $map_loop ) {
		$map_blocks = static function ( $blocks ) use ( &$map_blocks, $map_images, $map_loop ) {
			foreach ( $blocks as $index => $block ) {
				if ( 'visual-portfolio/loop' === $block['blockName'] ) {
					$attrs = $map_loop( $block['attrs'] );

					if ( is_array( $attrs['imagesQuery']['images'] ?? null ) ) {
						$attrs['imagesQuery']['images'] = $map_images( $attrs['imagesQuery']['images'] );
					}

					$blocks[ $index ]['attrs'] = $attrs;
				}

				$blocks[ $index ]['innerBlocks'] = $map_blocks( $block['innerBlocks'] );
			}

			return $blocks;
		};

		if ( has_blocks( $layout['content'] ) ) {
			$layout['content'] = serialize_blocks( $map_blocks( parse_blocks( $layout['content'] ) ) );
		}

		$images = Visual_Portfolio_Saved_Layouts_REST::get_meta_images( $layout['meta']['vp_images'] ?? null );

		if ( null !== $images ) {
			$images                      = $map_images( $images );
			$layout['meta']['vp_images'] = is_string( $layout['meta']['vp_images'] ) ? wp_json_encode( $images ) : $images;
		}

		return $layout;
	}
}

new Visual_Portfolio_Gallery_Transfer();
