<?php
/**
 * REST API of the Saved Layouts library.
 *
 * @package visual-portfolio/saved-layouts-rest
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_Saved_Layouts_REST
 *
 * The library reads and writes layouts through core's `wp/v2/vp_lists`
 * route, which this class extends with a `vpf_layout` field. What core has no
 * route for lives under `visual-portfolio/v1/saved-layouts`.
 */
class Visual_Portfolio_Saved_Layouts_REST {
	/**
	 * Route namespace.
	 */
	const REST_NAMESPACE = 'visual-portfolio/v1';

	/**
	 * Type of an exported file.
	 */
	const EXPORT_TYPE = 'visual-portfolio/saved-layouts';

	/**
	 * Newest version of the exported file format.
	 *
	 * Version 2 has a layout marked with `needsPassword`. Plugins that know
	 * version 1 alone would publish its gallery without a password, so they
	 * have to refuse the file. Any other file stays at version 1.
	 */
	const EXPORT_VERSION = 2;

	/**
	 * Usage counts of the layouts in the current response, keyed by id.
	 *
	 * @var array
	 */
	private static $counts = array();

	/**
	 * Constructor.
	 */
	public function __construct() {
		// REST.
		add_action( 'rest_api_init', array( $this, 'register_fields' ) );
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
		add_filter( 'the_posts', array( $this, 'prime_counts' ), 10, 2 );
	}

	/**
	 * Add the library's data to every layout core returns.
	 */
	public function register_fields() {
		register_rest_field(
			Visual_Portfolio_Saved_Layouts::POST_TYPE,
			'vpf_layout',
			array(
				'get_callback' => array( $this, 'get_layout_field' ),
				'schema'       => array(
					'type'     => 'object',
					'context'  => array( 'edit' ),
					'readonly' => true,
				),
			)
		);
	}

	/**
	 * Count usage for a whole page of layouts at once.
	 *
	 * @param WP_Post[] $posts - queried posts.
	 * @param WP_Query  $query - query.
	 *
	 * @return WP_Post[]
	 */
	public function prime_counts( $posts, $query ) {
		if ( defined( 'REST_REQUEST' ) && REST_REQUEST && Visual_Portfolio_Saved_Layouts::POST_TYPE === $query->get( 'post_type' ) && $posts && self::can_manage_layouts() ) {
			Visual_Portfolio_Saved_Layout_Usage::run_pending();

			self::$counts += Visual_Portfolio_Saved_Layout_Usage::get_counts( wp_list_pluck( $posts, 'ID' ) );
		}

		return $posts;
	}

	/**
	 * Whether the user works with the library.
	 *
	 * @return bool
	 */
	private static function can_manage_layouts() {
		$type = get_post_type_object( Visual_Portfolio_Saved_Layouts::POST_TYPE );

		return $type && current_user_can( $type->cap->edit_posts );
	}

	/**
	 * Library data of one layout.
	 *
	 * @param array $prepared - post as core prepared it.
	 *
	 * @return array
	 */
	public function get_layout_field( $prepared ) {
		$id = (int) $prepared['id'];

		if ( ! isset( self::$counts[ $id ] ) ) {
			self::$counts += Visual_Portfolio_Saved_Layout_Usage::get_counts( array( $id ) );
		}

		return array_merge(
			self::describe( $id ),
			array(
				'locked'     => Visual_Portfolio_Saved_Layouts::is_locked( $id ),
				'shortcode'  => sprintf( '[visual_portfolio id="%d"]', $id ),
				'usage'      => self::$counts[ $id ],
				'usageReady' => (bool) get_option( Visual_Portfolio_Saved_Layout_Usage::INDEXED_OPTION ),
				'editUrl'    => get_edit_post_link( $id, 'raw' ),
				'previewUrl' => Visual_Portfolio_Saved_Layout_Preview::get_url( $id ),
			)
		);
	}

	/**
	 * Kind, source and the settings a preview is drawn from.
	 *
	 * @param int $id - layout id.
	 *
	 * @return array
	 */
	public static function describe( $id ) {
		$loop = Visual_Portfolio_Saved_Layouts::get_layout_loop( $id );

		if ( $loop ) {
			$template = Visual_Portfolio_Saved_Layouts::find_block( $loop['innerBlocks'], 'visual-portfolio/item-template' );
			$attrs    = $template['attrs'] ?? array();
			$type     = $attrs['layoutType'] ?? 'grid';

			return array(
				'kind'    => 'blocks',
				'source'  => $loop['attrs']['queryType'] ?? 'posts',
				'preview' => array(
					'type'    => $type,
					'columns' => (int) ( $attrs['layoutColumnCount'] ?? 3 ),
					'tiles'   => $attrs['layoutTiles'] ?? '',
				),
			);
		}

		$options = Visual_Portfolio_Query::get_options( array( 'id' => $id ) );
		$type    = $options['layout'] ?? 'tiles';
		$sources = array(
			'post-based'    => 'posts',
			'images'        => 'images',
			'social-stream' => 'social',
		);

		return array(
			'kind'    => 'legacy',
			'source'  => $sources[ $options['content_source'] ?? '' ] ?? ( $options['content_source'] ?? '' ),
			'preview' => array(
				'type'    => $type,
				'columns' => (int) ( $options[ $type . '_columns' ] ?? 3 ),
				'tiles'   => (string) ( $options['tiles_type'] ?? '' ),
			),
		);
	}

	/**
	 * Register the routes core has no equivalent of.
	 */
	public function register_routes() {
		$id_arg = array(
			'id' => array(
				'type'     => 'integer',
				'required' => true,
			),
		);

		register_rest_route(
			self::REST_NAMESPACE,
			'/saved-layouts/(?P<id>\d+)/usage',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_usage' ),
				'permission_callback' => array( $this, 'can_edit_layout' ),
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::REST_NAMESPACE,
			'/saved-layouts/choices',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_choices' ),
				'permission_callback' => array( $this, 'can_sync' ),
			)
		);

		register_rest_route(
			self::REST_NAMESPACE,
			'/saved-layouts/(?P<id>\d+)/sync-source',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_sync_source' ),
				'permission_callback' => array( $this, 'can_sync' ),
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::REST_NAMESPACE,
			'/saved-layouts/(?P<id>\d+)/restore',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'restore' ),
				'permission_callback' => array( $this, 'can_delete_layout' ),
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::REST_NAMESPACE,
			'/saved-layouts/(?P<id>\d+)/duplicate',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'duplicate' ),
				'permission_callback' => array( $this, 'can_duplicate_layout' ),
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::REST_NAMESPACE,
			'/saved-layouts/export',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'export' ),
				'permission_callback' => array( $this, 'can_export' ),
				'args'                => array(
					'ids' => array(
						'type'     => 'array',
						'items'    => array( 'type' => 'integer' ),
						'required' => true,
					),
				),
			)
		);

		register_rest_route(
			self::REST_NAMESPACE,
			'/saved-layouts/import',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'import' ),
				'permission_callback' => array( $this, 'can_create_layouts' ),
				'args'                => array(
					'file' => array(
						'type'     => 'object',
						'required' => true,
					),
				),
			)
		);
	}

	/**
	 * Whether the request names a layout the user can edit.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return bool
	 */
	public function can_edit_layout( $request ) {
		$id = (int) $request['id'];

		return Visual_Portfolio_Saved_Layouts::POST_TYPE === get_post_type( $id ) && current_user_can( 'edit_post', $id );
	}

	/**
	 * Whether the user edits content that can hold a synced gallery.
	 *
	 * Editors and authors sync galleries without managing Saved Layouts,
	 * the way they insert them with the Saved Layout block.
	 *
	 * @return bool
	 */
	public function can_sync() {
		return current_user_can( 'edit_posts' );
	}

	/**
	 * Whether the user may read a layout to sync with it: a published one, a
	 * trashed one that was published, or any one the user can edit.
	 *
	 * @param WP_Post|null $post - layout.
	 *
	 * @return bool
	 */
	public static function can_read_for_sync( $post ) {
		if ( ! $post || Visual_Portfolio_Saved_Layouts::POST_TYPE !== $post->post_type ) {
			return false;
		}

		if ( current_user_can( 'edit_post', $post->ID ) || 'publish' === $post->post_status ) {
			return true;
		}

		// A trashed layout still syncs when it was published before.
		return 'trash' === $post->post_status && 'publish' === get_post_meta( $post->ID, '_wp_trash_meta_status', true );
	}

	/**
	 * Block-based layouts a gallery can sync with.
	 *
	 * @return WP_REST_Response
	 */
	public function get_choices() {
		return rest_ensure_response( self::get_sync_choices() );
	}

	/**
	 * Block-based layouts the current user can sync a gallery with.
	 *
	 * @return array list of array( id, title ).
	 */
	public static function get_sync_choices() {
		$posts   = get_posts(
			array(
				'post_type'      => Visual_Portfolio_Saved_Layouts::POST_TYPE,
				'post_status'    => array( 'publish', 'draft', 'pending', 'private', 'future' ),
				'posts_per_page' => -1,
				'orderby'        => 'title',
				'order'          => 'ASC',
			)
		);
		$choices = array();

		foreach ( $posts as $post ) {
			if ( self::can_read_for_sync( $post ) && Visual_Portfolio_Saved_Layouts::is_block_layout( $post ) ) {
				$choices[] = array(
					'id'    => $post->ID,
					'title' => html_entity_decode( get_the_title( $post ), ENT_QUOTES, 'UTF-8' ),
				);
			}
		}

		return $choices;
	}

	/**
	 * What a synced gallery takes from a layout.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_sync_source( $request ) {
		$post = get_post( (int) $request['id'] );

		if ( ! $post || Visual_Portfolio_Saved_Layouts::POST_TYPE !== $post->post_type || ! Visual_Portfolio_Saved_Layouts::is_block_layout( $post ) ) {
			return new WP_Error( 'vpf_layout_not_found', __( 'This Saved Layout no longer exists.', 'visual-portfolio' ), array( 'status' => 404 ) );
		}

		if ( ! self::can_read_for_sync( $post ) ) {
			return new WP_Error( 'vpf_layout_forbidden', __( 'This Saved Layout is not published.', 'visual-portfolio' ), array( 'status' => 403 ) );
		}

		return rest_ensure_response(
			array(
				'id'      => $post->ID,
				'title'   => html_entity_decode( get_the_title( $post ), ENT_QUOTES, 'UTF-8' ),
				'status'  => $post->post_status,
				'content' => self::get_sync_content( $post ),
				'locked'  => Visual_Portfolio_Saved_Layouts::is_locked( $post->ID ),
				'editUrl' => current_user_can( 'edit_post', $post->ID ) ? (string) get_edit_post_link( $post->ID, 'raw' ) : '',
			)
		);
	}

	/**
	 * Content of a layout for the editor of a synced gallery.
	 *
	 * A user who cannot edit a layout that holds a gallery password gets its
	 * loop without the source settings, which a synced gallery never takes.
	 * The item template stays whole: the editor saves a copy of it in the
	 * page, and a gallery inside it would lose its password there.
	 *
	 * @param WP_Post $post - block-based layout.
	 *
	 * @return string
	 */
	private static function get_sync_content( $post ) {
		$blocks = parse_blocks( $post->post_content );
		$safe   = $blocks;

		self::remove_block_passwords( $safe );

		if ( $safe === $blocks || current_user_can( 'edit_post', $post->ID ) ) {
			return $post->post_content;
		}

		$loop = Visual_Portfolio_Saved_Layouts::get_layout_loop( $post->ID );

		$loop['attrs'] = array_diff_key( $loop['attrs'], array_flip( array( 'queryType', 'baseQuery', 'postsQuery', 'imagesQuery', 'sourceQuery' ) ) );

		return serialize_block( $loop );
	}

	/**
	 * Whether the request names a layout the user can delete and restore.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return bool
	 */
	public function can_delete_layout( $request ) {
		$id = (int) $request['id'];

		return Visual_Portfolio_Saved_Layouts::POST_TYPE === get_post_type( $id ) && current_user_can( 'delete_post', $id );
	}

	/**
	 * Bring a layout back from the trash with the status it had, so a layout
	 * pages insert shows on them again.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function restore( $request ) {
		add_filter( 'wp_untrash_post_status', 'wp_untrash_post_set_previous_status', 10, 3 );
		$restored = wp_untrash_post( (int) $request['id'] );
		remove_filter( 'wp_untrash_post_status', 'wp_untrash_post_set_previous_status', 10 );

		if ( ! $restored ) {
			return new WP_Error( 'vpf_layout_not_restored', __( 'The Saved Layout could not be restored.', 'visual-portfolio' ), array( 'status' => 400 ) );
		}

		return rest_ensure_response( array( 'status' => get_post_status( (int) $request['id'] ) ) );
	}

	/**
	 * Whether the user can copy the layout into a new one.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return bool
	 */
	public function can_duplicate_layout( $request ) {
		return $this->can_edit_layout( $request ) && $this->can_create_layouts();
	}

	/**
	 * Whether the user can create layouts.
	 *
	 * @return bool
	 */
	public function can_create_layouts() {
		$type = get_post_type_object( Visual_Portfolio_Saved_Layouts::POST_TYPE );

		return $type && current_user_can( $type->cap->create_posts );
	}

	/**
	 * Whether the user can edit every layout asked for.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return bool
	 */
	public function can_export( $request ) {
		$ids = (array) $request['ids'];

		if ( ! $ids ) {
			return false;
		}

		foreach ( $ids as $id ) {
			if ( Visual_Portfolio_Saved_Layouts::POST_TYPE !== get_post_type( (int) $id ) || ! current_user_can( 'edit_post', (int) $id ) ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Posts that use a layout.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response
	 */
	public function get_usage( $request ) {
		if ( ! get_option( Visual_Portfolio_Saved_Layout_Usage::INDEXED_OPTION ) ) {
			Visual_Portfolio_Saved_Layout_Usage::run_backfill();
		}

		return rest_ensure_response( Visual_Portfolio_Saved_Layout_Usage::get_usage( (int) $request['id'] ) );
	}

	/**
	 * Copy a layout into a new one named "<title> (copy)".
	 *
	 * A published layout's copy is published, ready to sync with like an
	 * imported one, and a private one's stays private. Any other is copied as
	 * a draft: a copy does not publish what its author has not. The password of
	 * the layout stays on the copy for the same reason.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function duplicate( $request ) {
		$source = get_post( (int) $request['id'] );
		$id     = wp_insert_post(
			wp_slash(
				array(
					'post_type'     => Visual_Portfolio_Saved_Layouts::POST_TYPE,
					'post_status'   => in_array( $source->post_status, array( 'publish', 'private' ), true ) ? $source->post_status : 'draft',
					'post_password' => $source->post_password,
					'post_title'    => sprintf(
						// translators: %s - title of the copied layout.
						__( '%s (copy)', 'visual-portfolio' ),
						$source->post_title
					),
					'post_content'  => $source->post_content,
				)
			),
			true
		);

		if ( is_wp_error( $id ) ) {
			return $id;
		}

		foreach ( self::get_layout_meta( $source->ID ) as $key => $value ) {
			update_post_meta( $id, $key, wp_slash( $value ) );
		}

		return rest_ensure_response( array( 'id' => $id ) );
	}

	/**
	 * The file an export downloads.
	 *
	 * Gallery passwords stay out of it, since they would let anyone who gets
	 * the file into the galleries they lock. A layout with password protection
	 * turned on is marked with `needsPassword`, also when its password is empty:
	 * it may come from another export.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response
	 */
	public function export( $request ) {
		$layouts = array();
		$files   = array();
		$version = 1;

		foreach ( (array) $request['ids'] as $id ) {
			$post           = get_post( (int) $id );
			$is_blocks      = Visual_Portfolio_Saved_Layouts::is_block_layout( $post );
			$meta           = self::get_layout_meta( $post->ID );
			$blocks         = parse_blocks( $post->post_content );
			$safe           = $blocks;
			$needs_password = self::remove_block_passwords( $safe );

			// A layout with a Gallery Loop does not use the meta it may still have.
			if ( ! $is_blocks && self::is_checked( $meta['vp_password_protection'] ?? false ) ) {
				$needs_password = true;
			}

			unset( $meta['vp_password_protection_password'] );

			$layout = array(
				'title'   => $post->post_title,
				'kind'    => $is_blocks ? 'blocks' : 'legacy',
				'content' => $safe === $blocks ? $post->post_content : serialize_blocks( $safe ),
				'meta'    => $meta,
			);

			if ( $needs_password ) {
				$layout['needsPassword'] = true;
				$version                 = self::EXPORT_VERSION;
			}

			$layouts[] = $layout;

			$ids = self::get_block_image_ids( $blocks );

			foreach ( self::get_meta_images( $meta['vp_images'] ?? null ) ?? array() as $image ) {
				$ids[] = is_array( $image ) ? (int) ( $image['id'] ?? 0 ) : 0;
			}

			foreach ( array_filter( $ids ) as $image_id ) {
				$files[ $image_id ] = self::get_attachment_file_name( $image_id );
			}
		}

		return rest_ensure_response(
			array(
				'type'        => self::EXPORT_TYPE,
				'version'     => $version,
				'layouts'     => $layouts,
				// The file name of every image, so the importing site keeps an
				// image only where its attachment of that id is the same file.
				'attachments' => (object) $files,
			)
		);
	}

	/**
	 * Create layouts from an exported file.
	 *
	 * Attachments do not travel between sites, so an image id the site does
	 * not have, or has for another file, is dropped from the layout, and the
	 * response counts them. A file exported before file names were listed
	 * is checked for the id alone.
	 *
	 * A layout that cannot be created does not stop the others: the response
	 * lists it under `failed`, with its title and the reason.
	 *
	 * A layout marked with `needsPassword` could open to everyone, so it
	 * becomes a draft, counted in `withoutPassword`.
	 *
	 * @param WP_REST_Request $request - request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function import( $request ) {
		$file = $request['file'];

		if ( self::EXPORT_TYPE !== ( $file['type'] ?? '' ) || (int) ( $file['version'] ?? 0 ) > self::EXPORT_VERSION || ! is_array( $file['layouts'] ?? null ) ) {
			return new WP_Error(
				'vpf_import_invalid',
				sprintf(
					/* translators: %s: Plugin name. */
					__( 'This file is not a %s Saved Layouts export.', 'visual-portfolio' ),
					wp_specialchars_decode( visual_portfolio()->plugin_name, ENT_QUOTES )
				),
				array( 'status' => 400 )
			);
		}

		$created = array();
		$failed  = array();
		$dropped = 0;
		$locked  = 0;
		$files   = isset( $file['attachments'] ) && is_array( $file['attachments'] ) ? $file['attachments'] : null;

		foreach ( $file['layouts'] as $layout ) {
			if ( ! is_array( $layout ) ) {
				$failed[] = array(
					'title'   => '',
					'message' => __( 'The file has no data for this layout.', 'visual-portfolio' ),
				);
				continue;
			}

			$missing = 0;
			$title   = sanitize_text_field( $layout['title'] ?? '' );
			$content = is_string( $layout['content'] ?? null ) ? $layout['content'] : '';
			$meta    = is_array( $layout['meta'] ?? null ) ? $layout['meta'] : array();

			if ( has_blocks( $content ) ) {
				$blocks  = parse_blocks( $content );
				$blocks  = self::drop_missing_images( $blocks, $files, $missing );
				$content = serialize_blocks( $blocks );
			}

			$id = wp_insert_post(
				wp_slash(
					array(
						'post_type'    => Visual_Portfolio_Saved_Layouts::POST_TYPE,
						'post_status'  => empty( $layout['needsPassword'] ) ? 'publish' : 'draft',
						'post_title'   => $title,
						'post_content' => $content,
					)
				),
				true
			);

			if ( is_wp_error( $id ) ) {
				$failed[] = array(
					'title'   => $title,
					'message' => $id->get_error_message(),
				);
				continue;
			}

			foreach ( $meta as $key => $value ) {
				if ( ! self::is_layout_meta_key( $key ) ) {
					continue;
				}

				// Older layouts keep their images as JSON.
				$images = 'vp_images' === $key ? self::get_meta_images( $value ) : null;

				if ( null !== $images ) {
					$images = self::filter_existing_images( $images, $files, $missing );
					$value  = is_string( $value ) ? wp_json_encode( $images ) : $images;
				}

				update_post_meta( $id, $key, wp_slash( $value ) );
			}

			$created[] = $id;
			$dropped  += $missing;
			$locked   += empty( $layout['needsPassword'] ) ? 0 : 1;
		}

		return rest_ensure_response(
			array(
				'created'         => $created,
				'failed'          => $failed,
				'droppedImages'   => $dropped,
				'withoutPassword' => $locked,
			)
		);
	}

	/**
	 * Take the passwords of Gallery Loops and classic blocks out of the blocks.
	 *
	 * @param array $blocks - parsed blocks, changed in place.
	 *
	 * @return bool whether one of the galleries has password protection turned on.
	 */
	private static function remove_block_passwords( &$blocks ) {
		$needs_password = false;

		foreach ( $blocks as &$block ) {
			if ( 'visual-portfolio/loop' === $block['blockName'] ) {
				$needs_password = $needs_password || ! empty( $block['attrs']['sourceQuery']['protection']['password'] );

				if ( isset( $block['attrs']['sourceQuery']['protection']['passwordText'] ) ) {
					unset( $block['attrs']['sourceQuery']['protection']['passwordText'] );
				}
			} elseif ( 'visual-portfolio/block' === $block['blockName'] ) {
				$needs_password = $needs_password || self::is_checked( $block['attrs']['password_protection'] ?? false );

				unset( $block['attrs']['password_protection_password'] );
			}

			$needs_password = self::remove_block_passwords( $block['innerBlocks'] ) || $needs_password;
		}

		return $needs_password;
	}

	/**
	 * Whether a checkbox of a classic gallery is on. Older layouts keep an
	 * unchecked one as the text "false".
	 *
	 * @param mixed $value - setting.
	 *
	 * @return bool
	 */
	private static function is_checked( $value ) {
		return ! empty( $value ) && 'false' !== $value;
	}

	/**
	 * Layout meta that belongs in a copy or an export.
	 *
	 * @param int $id - layout id.
	 *
	 * @return array
	 */
	private static function get_layout_meta( $id ) {
		$meta = array();

		foreach ( get_post_meta( $id ) as $key => $values ) {
			if ( self::is_layout_meta_key( $key ) ) {
				$meta[ $key ] = maybe_unserialize( $values[0] );
			}
		}

		return $meta;
	}

	/**
	 * Whether a meta key holds a layout setting.
	 *
	 * @param string $key - meta key.
	 *
	 * @return bool
	 */
	private static function is_layout_meta_key( $key ) {
		return is_string( $key ) && 0 === strpos( $key, 'vp_' );
	}

	/**
	 * Attachment ids of every loop's images source.
	 *
	 * @param array $blocks - parsed blocks.
	 *
	 * @return int[]
	 */
	private static function get_block_image_ids( $blocks ) {
		$ids = array();

		foreach ( $blocks as $block ) {
			if ( 'visual-portfolio/loop' === ( $block['blockName'] ?? '' ) && isset( $block['attrs']['imagesQuery']['images'] ) && is_array( $block['attrs']['imagesQuery']['images'] ) ) {
				foreach ( $block['attrs']['imagesQuery']['images'] as $image ) {
					$ids[] = is_array( $image ) ? (int) ( $image['id'] ?? 0 ) : 0;
				}
			}

			if ( ! empty( $block['innerBlocks'] ) ) {
				$ids = array_merge( $ids, self::get_block_image_ids( $block['innerBlocks'] ) );
			}
		}

		return $ids;
	}

	/**
	 * Images of a legacy layout's `vp_images`, which older layouts keep as JSON.
	 *
	 * @param mixed $value - meta value.
	 *
	 * @return array|null images, null when the value holds none.
	 */
	private static function get_meta_images( $value ) {
		if ( is_string( $value ) ) {
			$value = json_decode( $value, true );
		}

		return is_array( $value ) ? $value : null;
	}

	/**
	 * Name of an attachment's file, without its folders.
	 *
	 * @param int $id - attachment id.
	 *
	 * @return string
	 */
	private static function get_attachment_file_name( $id ) {
		return wp_basename( (string) get_post_meta( $id, '_wp_attached_file', true ) );
	}

	/**
	 * Remove images the site does not have from every loop's images source.
	 *
	 * @param array      $blocks - parsed blocks.
	 * @param array|null $files - file names by id the export listed, if any.
	 * @param int        $dropped - count of removed images.
	 *
	 * @return array
	 */
	private static function drop_missing_images( $blocks, $files, &$dropped ) {
		foreach ( $blocks as $index => $block ) {
			if ( 'visual-portfolio/loop' === ( $block['blockName'] ?? '' ) && isset( $block['attrs']['imagesQuery']['images'] ) && is_array( $block['attrs']['imagesQuery']['images'] ) ) {
				$blocks[ $index ]['attrs']['imagesQuery']['images'] = self::filter_existing_images( $block['attrs']['imagesQuery']['images'], $files, $dropped );
			}

			if ( ! empty( $block['innerBlocks'] ) ) {
				$blocks[ $index ]['innerBlocks'] = self::drop_missing_images( $block['innerBlocks'], $files, $dropped );
			}
		}

		return $blocks;
	}

	/**
	 * Images whose attachment exists here, and is the file the export named.
	 *
	 * @param array      $images - images, each with an `id`.
	 * @param array|null $files - file names by id the export listed, if any.
	 * @param int        $dropped - count of removed images.
	 *
	 * @return array
	 */
	private static function filter_existing_images( $images, $files, &$dropped ) {
		$kept = array();

		foreach ( $images as $image ) {
			if ( ! is_array( $image ) ) {
				++$dropped;
				continue;
			}

			$id = (int) ( $image['id'] ?? 0 );

			// Another site's attachment may hold the same id.
			$is_same_file = null === $files || ( isset( $files[ $id ] ) && self::get_attachment_file_name( $id ) === $files[ $id ] );

			// An image added by URL has no attachment and travels as it is.
			if ( ( ! $id && ! empty( $image['imgUrl'] ) ) || ( $id && 'attachment' === get_post_type( $id ) && $is_same_file ) ) {
				$kept[] = $image;
			} else {
				++$dropped;
			}
		}

		return $kept;
	}
}

new Visual_Portfolio_Saved_Layouts_REST();
