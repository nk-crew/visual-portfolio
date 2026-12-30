<?php
/**
 * Rest API functions
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Visual_Portfolio_Rest
 */
class Visual_Portfolio_Rest extends WP_REST_Controller {
	/**
	 * Namespace.
	 *
	 * @var string
	 */
	protected $namespace = 'visual-portfolio/v';

	/**
	 * Version.
	 *
	 * @var string
	 */
	protected $version = '1';

	/**
	 * Visual_Portfolio_Rest constructor.
	 */
	public function __construct() {
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
	}

	/**
	 * Register rest routes.
	 */
	public function register_routes() {
		$namespace = $this->namespace . $this->version;
		$post_args = array(
			'post_id' => array(
				'required' => true,
				'type'     => 'integer',
				'minimum'  => 1,
			),
		);

		// Get layouts list.
		register_rest_route(
			$namespace,
			'/get_layouts/',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_layouts' ),
				'permission_callback' => array( $this, 'get_layouts_permission' ),
				'args'                => array( 'thumbnails' => array( 'type' => 'boolean' ) ),
			)
		);

		// Get the settings of one layout.
		register_rest_route(
			$namespace,
			'/get_layout/',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_layout' ),
				'permission_callback' => array( $this, 'get_layout_permission' ),
				'args'                => array(
					'id' => array(
						'required'          => true,
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
				),
			)
		);

		// Update layout data.
		register_rest_route(
			$namespace,
			'/update_layout/',
			array(
				'methods'             => WP_REST_Server::EDITABLE,
				'callback'            => array( $this, 'update_layout' ),
				'permission_callback' => array( $this, 'update_layout_permission' ),
				'args'                => $post_args,
			)
		);

		// Update gallery items count notice state.
		register_rest_route(
			$namespace,
			'/update_gallery_items_count_notice_state/',
			array(
				'methods'             => WP_REST_Server::EDITABLE,
				'callback'            => array( $this, 'update_gallery_items_count_notice_state' ),
				'permission_callback' => array( $this, 'update_gallery_items_count_notice_state_permission' ),
				'args'                => $post_args,
			)
		);

		// Get the filter items and the gallery items for the editor preview of
		// a Gallery Loop block.
		if ( visual_portfolio()->supports_loop_blocks() ) {
			$source_args = array( 'queryType' => array( 'type' => 'string' ) );

			register_rest_route(
				$namespace,
				'/get_filter_items/',
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'callback'            => array( $this, 'get_filter_items' ),
					'permission_callback' => array( $this, 'get_filter_items_permission' ),
					'args'                => $source_args,
				)
			);

			register_rest_route(
				$namespace,
				'/get_loop_items/',
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'get_loop_items' ),
					'permission_callback' => array( $this, 'get_loop_items_permission' ),
					'args'                => $source_args,
				)
			);
		}

		register_rest_route(
			$namespace,
			'/gallery_file_matches/',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'get_gallery_file_matches' ),
				'permission_callback' => array( $this, 'get_gallery_file_matches_permission' ),
				'args'                => array(
					'ids'   => array(
						'type'    => 'array',
						'items'   => array( 'type' => 'integer' ),
						'default' => array(),
					),
					'files' => array(
						'type'    => 'array',
						'items'   => array(
							'type'       => 'object',
							'properties' => array(
								'name'     => array( 'type' => 'string' ),
								'size'     => array( 'type' => 'integer' ),
								'checksum' => array( 'type' => 'string' ),
							),
						),
						'default' => array(),
					),
				),
			)
		);

		// What a gallery points at that the site cannot show.
		register_rest_route(
			$namespace,
			'/check_gallery/',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'check_gallery' ),
				'permission_callback' => array( $this, 'check_gallery_permission' ),
				'args'                => array(
					'images' => array(
						'type'    => 'array',
						'items'   => array( 'type' => 'integer' ),
						'default' => array(),
					),
					'source' => array( 'type' => 'string' ),
					'layout' => array( 'type' => 'integer' ),
				),
			)
		);

		// Get max pages.
		$max_pages_route = array(
			'methods'             => array( WP_REST_Server::READABLE, WP_REST_Server::CREATABLE ),
			'callback'            => array( $this, 'get_max_pages' ),
			'permission_callback' => array( $this, 'get_max_pages_permission' ),
		);

		register_rest_route( $namespace, '/get_max_pages/', $max_pages_route );

		// Deprecated alias, the other routes in this namespace use snake_case.
		register_rest_route( $namespace, '/get-max-pages/', $max_pages_route );
	}

	/**
	 * Check permission for getting max pages.
	 *
	 * @return bool Whether the current user has permission.
	 */
	public function get_max_pages_permission() {
		return current_user_can( 'edit_posts' );
	}

	/**
	 * The post a gallery is previewed on, for `Visual_Portfolio_Query::set_preview_post()`.
	 *
	 * @param array $params - request parameters.
	 *
	 * @return array|false
	 */
	private static function get_preview_post( $params ) {
		$post_id = absint( $params['relatedTo']['id'] ?? 0 );

		return $post_id && current_user_can( 'edit_post', $post_id )
			? array(
				'id'    => $post_id,
				'terms' => (array) ( $params['relatedTo']['terms'] ?? array() ),
			)
			: false;
	}

	/**
	 * Calculate max pages based on modern query attributes.
	 *
	 * @param array $params Full query data in the modern format.
	 * @return int $max_pages Response max pages data.
	 */
	public function calculate_max_pages( $params ) {
		// Anyone who edits a post reaches this endpoint, so a custom query
		// counts only the statuses the user may read.
		$restrict_statuses = array( 'Visual_Portfolio_Custom_Query_Guard', 'restrict_args' );

		add_filter( 'vpf_extend_query_args', $restrict_statuses, PHP_INT_MAX );
		Visual_Portfolio_Query::set_preview_post( self::get_preview_post( $params ) );

		$max_pages = Visual_Portfolio_Query::calculate_max_pages(
			Visual_Portfolio_Convert_Attributes::modern_to_legacy( $params, true )
		);

		Visual_Portfolio_Query::set_preview_post( null );
		remove_filter( 'vpf_extend_query_args', $restrict_statuses, PHP_INT_MAX );

		return $max_pages;
	}

	/**
	 * Get max pages based on query attributes.
	 *
	 * @param WP_REST_Request $request Full data about the request.
	 * @return WP_REST_Response Response object with max pages data.
	 */
	public function get_max_pages( $request ) {
		// Get parameters from either query params or request body.
		$params = $request->get_params();

		// If this is a POST request, also check for JSON body data.
		if ( 'POST' === $request->get_method() ) {
			$json_params = $request->get_json_params();
			if ( ! empty( $json_params ) ) {
				$params = array_merge( $params, $json_params );
			}
		}

		$max_pages = $this->calculate_max_pages( $params );

		// Return response.
		return rest_ensure_response(
			array(
				'max_pages' => $max_pages,
			)
		);
	}

	/**
	 * Build the "All" filter item.
	 *
	 * @param int $post_id - post the filter is displayed on.
	 *
	 * @return array
	 */
	private function get_all_filter_item( $post_id ) {
		$url = get_permalink( $post_id );

		return array(
			'filter'      => '*',
			'label'       => esc_html__( 'All', 'visual-portfolio' ),
			'description' => '',
			'count'       => false,
			'active'      => true,
			'url'         => $url ? $url : home_url(),
			'taxonomy'    => '',
			'id'          => 0,
			'parent'      => 0,
		);
	}

	/**
	 * Options each source may pass to the editor previews of a Gallery Loop.
	 *
	 * @param array $params - request parameters in the legacy format.
	 *
	 * @return array Allowed option names, by content source.
	 */
	private function get_loop_source_configs( $params ) {
		$options = array();

		foreach ( Visual_Portfolio_Convert_Attributes::get_settings() as $path => $setting ) {
			$options[ strtok( $path, '.' ) ][] = $setting['option'];
		}

		return apply_filters(
			'vpf_rest_loop_items_source_configs',
			array(
				'post-based' => $options['postsQuery'],
				'images'     => $options['imagesQuery'],
			),
			$params
		);
	}

	/**
	 * Get filter items.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 * @return WP_REST_Response|WP_Error Response object on success, or WP_Error object on failure.
	 */
	public function get_filter_items( $request ) {
		// Get parameters from either query params or request body.
		$params = $request->get_params();

		// If this is a POST request, also check for JSON body data.
		if ( 'POST' === $request->get_method() ) {
			$json_params = $request->get_json_params();
			if ( ! empty( $json_params ) ) {
				$params = array_merge( $params, $json_params );
			}
		}

		$post_id    = absint( $request->get_param( 'post_id' ) );
		$preview    = self::get_preview_post( $params );
		$extensions = isset( $params['extensions'] ) && is_array( $params['extensions'] ) ? $params['extensions'] : array();

		// Converted the way the block context is when the page renders, so the
		// editor lists the terms the page will.
		$params         = Visual_Portfolio_Convert_Attributes::modern_to_legacy( $params, true );
		$content_source = $params['content_source'] ?? false;

		if ( ! $content_source ) {
			return $this->error(
				'missing_params',
				esc_html__( 'Required parameters are missing.', 'visual-portfolio' )
			);
		}

		// The options the preview of the items takes, so the terms are those of
		// the posts it shows.
		$source_configs = apply_filters( 'vpf_rest_filter_items_source_configs', $this->get_loop_source_configs( $params ), $params );

		// Sources that are not filterable have no terms to offer, but they are
		// not an error - the block simply shows the "All" item.
		if ( ! isset( $source_configs[ $content_source ] ) ) {
			return $this->success( array( $this->get_all_filter_item( $post_id ) ) );
		}

		$options = array_merge(
			array(
				'content_source' => $content_source,
				'block_id'       => 'rest-filter-preview',
			),
			array_intersect_key( $params, array_flip( $source_configs[ $content_source ] ) )
		);

		// `perm` holds back only private posts: drafts and the other statuses a
		// query may ask for are left to whoever asked, and anyone who edits a
		// post of their own reaches this endpoint. The statuses are checked on
		// the arguments the query ends up with, whatever spelling led there.
		$restrict_statuses = array( 'Visual_Portfolio_Custom_Query_Guard', 'restrict_args' );

		$restrict_to_readable = static function ( $query ) {
			$query->set( 'perm', 'readable' );
		};

		add_filter( 'vpf_extend_query_args', $restrict_statuses, PHP_INT_MAX );
		add_action( 'pre_get_posts', $restrict_to_readable );

		Visual_Portfolio_Query::set_preview_post( $preview );

		$terms = Visual_Portfolio_Filter_Terms::get( $options, null, $post_id > 0 ? $post_id : null );

		/**
		 * Filters the terms the editor lists in a Gallery Filter block.
		 *
		 * Runs under the same restrictions as the default list, so the queries an
		 * extension makes here read only what the editor may.
		 *
		 * @param array $terms      - terms as `Visual_Portfolio_Filter_Terms::get()` returns them.
		 * @param array $extensions - the block's `extensions` attribute.
		 * @param array $options    - options of the gallery, in the legacy format.
		 */
		$terms = apply_filters( 'vpf_rest_filter_terms', $terms, $extensions, $options );
		$terms = is_array( $terms ) ? $terms : array();

		Visual_Portfolio_Query::set_preview_post( null );
		remove_action( 'pre_get_posts', $restrict_to_readable );
		remove_filter( 'vpf_extend_query_args', $restrict_statuses, PHP_INT_MAX );

		$url      = get_permalink( $post_id );
		$url      = $url ? $url : home_url();
		$response = array( $this->get_all_filter_item( $post_id ) );

		foreach ( $terms as $term ) {
			// Posts are filtered by `taxonomy:slug`, images by the slug alone.
			$filter = $term['id'] ? rawurlencode( $term['taxonomy'] . ':' ) . $term['filter'] : rawurlencode( $term['filter'] );

			$response[] = array(
				'filter'      => $term['filter'],
				'label'       => $term['label'],
				'description' => $term['description'],
				'count'       => $term['count'],
				'active'      => false,
				'url'         => add_query_arg( 'vp_filter', $filter, $url ),
				'taxonomy'    => $term['taxonomy'],
				'id'          => $term['id'],
				'parent'      => $term['parent'],
			);
		}

		return $this->success( $response );
	}

	/**
	 * Get filter items permission.
	 *
	 * @return mixed
	 */
	public function get_filter_items_permission() {
		if ( Visual_Portfolio_Security::current_user_can_edit_content() ) {
			return true;
		}

		return $this->error( 'not_allowed', esc_html__( 'Sorry, you are not allowed to get filter items.', 'visual-portfolio' ), true );
	}

	/**
	 * Whether the caller may read everything one item would return.
	 *
	 * `read_post` on an attachment follows its parent, so an image of a private
	 * post is refused while an unattached one is allowed - the same answer core
	 * gives for `/wp/v2/media`. A deleted image has nothing left to read, and
	 * the page keeps its place, so the preview does too.
	 *
	 * @param array $item - resolved gallery item.
	 *
	 * @return bool
	 */
	private function can_read_item( $item ) {
		foreach ( array( 'post_id', 'image_id' ) as $key ) {
			$id = isset( $item[ $key ] ) ? (int) $item[ $key ] : 0;

			if ( $id && get_post( $id ) && ! current_user_can( 'read_post', $id ) ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Whether an id names no attachment of this site.
	 *
	 * @param int|string $image_id - attachment id, or the remote id of a Pro social image.
	 *
	 * @return bool
	 */
	private function is_missing_attachment( $image_id ) {
		return $image_id && is_numeric( $image_id ) && 'attachment' !== get_post_type( (int) $image_id );
	}

	/**
	 * Check gallery permission.
	 *
	 * @return true|WP_Error
	 */
	public function check_gallery_permission() {
		if ( Visual_Portfolio_Security::current_user_can_edit_content() ) {
			return true;
		}

		return $this->error( 'not_allowed', esc_html__( 'Sorry, you are not allowed to check galleries.', 'visual-portfolio' ), true );
	}

	/**
	 * Check what a gallery points at: its images, its source, its Saved Layout.
	 *
	 * Answers only what this site knows for certain. Files on the server, a CDN
	 * and page caches are not looked at.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 * @return WP_REST_Response `missing` and `hidden`: ids of images that are not in the Media Library, and that the user may not read. `source`: whether anything provides the source. `layout`: its status, title and edit link.
	 */
	public function check_gallery( $request ) {
		$response = array(
			'missing' => array(),
			'hidden'  => array(),
			'source'  => null,
			'layout'  => null,
		);
		$images   = wp_parse_id_list( $request['images'] );

		_prime_post_caches( $images, false, false );

		foreach ( $images as $id ) {
			if ( $this->is_missing_attachment( $id ) ) {
				$response['missing'][] = $id;
			} elseif ( ! current_user_can( 'read_post', $id ) ) {
				$response['hidden'][] = $id;
			}
		}

		if ( $request['source'] ) {
			$params   = Visual_Portfolio_Convert_Attributes::modern_to_legacy( array( 'queryType' => $request['source'] ), true );
			$source   = $params['content_source'] ?? '';
			$controls = Visual_Portfolio_Controls::get_registered_array();

			// The options name the sources of Pro without Pro too, to advertise them.
			$is_option = isset( $controls['content_source']['options'][ $source ] ) && ! in_array( $source, array( 'taxonomies', 'social-stream' ), true );

			$response['source'] = $is_option || isset( $this->get_loop_source_configs( $params )[ $source ] );
		}

		if ( $request['layout'] ) {
			$id       = (int) Visual_Portfolio_3rd_WPML::get_layout_id( $request['layout'] );
			$exists   = 'vp_lists' === get_post_type( $id );
			$can_edit = $exists && current_user_can( 'edit_post', $id );

			$response['layout'] = array(
				'status'  => $exists ? get_post_status( $id ) : 'missing',
				'title'   => $exists && current_user_can( 'read_post', $id ) ? html_entity_decode( get_the_title( $id ), ENT_QUOTES, 'UTF-8' ) : '',
				'editUrl' => $can_edit ? (string) get_edit_post_link( $id, 'raw' ) : '',
			);
		}

		return $this->success( $response );
	}

	/**
	 * Get loop items permission.
	 *
	 * @return mixed
	 */
	public function get_loop_items_permission() {
		if ( Visual_Portfolio_Security::current_user_can_edit_content() ) {
			return true;
		}

		return $this->error( 'not_allowed', esc_html__( 'Sorry, you are not allowed to get gallery items.', 'visual-portfolio' ), true );
	}

	/**
	 * URLs of an item image in the sizes the editor offers.
	 *
	 * @param int|string $image_id - attachment id, or the remote id of a Pro social image.
	 * @param string     $fallback_url - URL to answer with when the id resolves to nothing.
	 *
	 * @return array
	 */
	private function get_item_image_sizes( $image_id, $fallback_url ) {
		// Remote images of the social sources exist in a single size.
		$is_attachment = $image_id && is_numeric( $image_id );
		$urls          = array();

		// Every size the editor's picker offers, the plugin's own among them -
		// a size missing here falls back to the default URL, so choosing it
		// changed the preview not at all while the page rendered it correctly.
		$sizes = array( 'thumbnail', 'medium', 'large', 'full', 'vp_sm', 'vp_md', 'vp_lg', 'vp_xl' );

		foreach ( $sizes as $size ) {
			$src = $is_attachment ? wp_get_attachment_image_src( (int) $image_id, $size ) : false;

			$urls[ $size ] = $src ? $src[0] : $fallback_url;
		}

		return $urls;
	}

	/**
	 * Get gallery items of a Gallery Loop block.
	 *
	 * Items come from the same pipeline the front end renders, mapped with the
	 * same context mapper the item blocks read - the editor preview cannot drift
	 * away from the rendered gallery because it never resolves anything itself.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 * @return WP_REST_Response|WP_Error Response object on success, or WP_Error object on failure.
	 */
	public function get_loop_items( $request ) {
		$params      = $request->get_params();
		$json_params = $request->get_json_params();

		if ( ! empty( $json_params ) ) {
			$params = array_merge( $params, $json_params );
		}

		// Read before the conversion: the query id is not a query option, it only
		// names the parameters this loop reads its state from.
		$query_id = Visual_Portfolio_Request::sanitize_query_id( $params['queryId'] ?? null );
		$preview  = self::get_preview_post( $params );

		$params         = Visual_Portfolio_Convert_Attributes::modern_to_legacy( $params, true );
		$content_source = $params['content_source'] ?? false;

		if ( ! $content_source ) {
			return $this->error(
				'missing_params',
				esc_html__( 'Required parameters are missing.', 'visual-portfolio' )
			);
		}

		$source_configs = $this->get_loop_source_configs( $params );

		// A source no options are registered for has nothing that can be
		// previewed safely, but it is not an error - the block shows its
		// empty state.
		if ( ! isset( $source_configs[ $content_source ] ) ) {
			return $this->success(
				array(
					'items'     => array(),
					'max_pages' => 1,
				)
			);
		}

		$allowed_keys = array_flip( array_merge( $source_configs[ $content_source ], array( 'items_count' ) ) );

		$options = array_merge(
			array(
				'content_source' => $content_source,

				// The preview is not a gallery on a page, it only needs an id the
				// options resolver accepts.
				'block_id'       => 'rest-loop-preview',
			),
			array_intersect_key( $params, $allowed_keys )
		);

		ksort( $options );

		// The editor debounces its requests, but the social sources of the Pro
		// plugin answer from external APIs - without a cache a few edits are
		// enough to reach an Instagram or Unsplash rate limit.
		//
		// The cached answer is per user: `perm` below narrows the query to what
		// the current user may read, so two editors can get different items for
		// the same options. It is also per request state - the pipeline reads
		// the page, filter and sort out of the request, so options alone would
		// serve page one's items for every page.
		//
		// Those parameters are named after the loop, so the key is read under
		// the very names the pipeline will read below. Keyed on the legacy names
		// instead, a request for `vp-3-page=2` would be answered with the items
		// cached for page one.
		$request_state = array();

		foreach ( array( 'page', 'filter', 'sort' ) as $role ) {
			$name = Visual_Portfolio_Request::get_query_var_name( $role, $query_id );

			$request_state[ $name ] = $request->get_param( $name );
		}

		// An entered post password adds the video of a post to its item.
		$post_password = sanitize_text_field( wp_unslash( $_COOKIE[ 'wp-postpass_' . constant( 'COOKIEHASH' ) ] ?? '' ) );

		$cache_key = 'vpf_loop_preview_v2_' . md5( (string) wp_json_encode( array( $options, $query_id, $request_state, $preview, get_current_user_id(), $post_password ) ) );

		// A refresh asks because the items changed on the server while the
		// options stayed the same, so the cached answer is the one it replaces.
		$cached = $request->get_param( 'fresh' ) ? false : get_transient( $cache_key );

		if ( is_array( $cached ) ) {
			return $this->success( $cached );
		}

		// The `custom_query` source hands a hand-written query string straight to
		// `WP_Query`, so the preview must not be a way to read posts the user
		// cannot open in the editor. `perm` makes `WP_Query` apply the current
		// user's read capabilities to any non-public status the query asks for.
		$restrict_to_readable = static function ( $query ) {
			$query->set( 'perm', 'readable' );
		};

		// The statuses the saved gallery will ask for, so the preview shows what
		// visitors will see; see `Visual_Portfolio_Custom_Query_Guard`.
		$restrict_statuses = array( 'Visual_Portfolio_Custom_Query_Guard', 'restrict_args' );

		add_filter( 'vpf_extend_query_args', $restrict_statuses, PHP_INT_MAX );
		add_action( 'pre_get_posts', $restrict_to_readable );

		Visual_Portfolio_Query::set_preview_post( $preview );

		$result = Visual_Portfolio_Items::get_loop_items( $options, $query_id );

		Visual_Portfolio_Query::set_preview_post( null );

		remove_action( 'pre_get_posts', $restrict_to_readable );
		remove_filter( 'vpf_extend_query_args', $restrict_statuses, PHP_INT_MAX );

		$response = array(
			'items'       => array(),
			'max_pages'   => 1,
			'found_items' => null,
		);

		if ( $result ) {
			foreach ( $result['items'] as $item ) {
				// `perm` is not an authorisation check of its own: WordPress
				// only holds `private` back with it, and every other status a
				// query may ask for - `draft` and `pending` among them - is
				// left to whoever asked. The endpoint is open to anyone who can
				// edit a post of their own, and the custom query source hands
				// the status straight through, so each item is checked against
				// the capability that governs reading that one post.
				//
				// Two ids can carry someone else's content into the response:
				// the post an item stands for, and the attachment its image
				// comes from. An images source has no post at all, so checking
				// the first alone answered for any attachment id on the site.
				if ( ! $this->can_read_item( $item ) ) {
					continue;
				}

				$item_data = array_merge(
					Visual_Portfolio_Block_Item_Template::map_item_to_context( $item, $result['options'], '' ),
					Visual_Portfolio_Block_Item_Template::get_item_post_context( $item, $result['options'] )
				);

				// The preview shows the text of a post without its markup.
				$item_data['itemContent'] = Visual_Portfolio_Items::remove_block_comments( $item_data['itemContent'] ?? '' );

				// An item without a picture, or with a deleted one, shows the
				// placeholder image of the settings on the page, so the preview
				// shows it too.
				$image_id = $item['image_id'] ?? '';

				if ( ( ! $image_id || $this->is_missing_attachment( $image_id ) ) && empty( $item_data['itemImgUrl'] ) ) {
					$image_id = $item_data['itemNoImgId'] ?? '';
				}

				$item_data['imageSizes'] = $this->get_item_image_sizes(
					$image_id,
					$item_data['itemImgUrl'] ?? ''
				);

				$response['items'][] = $item_data;
			}

			$response['max_pages']   = max( 1, (int) $result['max_pages'] );
			$response['found_items'] = $result['found_items'] ?? null;
		}

		// The editor asks for a post when a gallery of posts is empty, and the
		// answer after that has to have it.
		if ( $response['items'] || 'post-based' !== $content_source ) {
			set_transient( $cache_key, $response, MINUTE_IN_SECONDS );
		} else {
			delete_transient( $cache_key );
		}

		return $this->success( $response );
	}

	/**
	 * Get layout data permission.
	 *
	 * @return mixed
	 */
	public function get_layouts_permission() {
		if ( Visual_Portfolio_Security::current_user_can_edit_content() ) {
			return true;
		}

		return $this->error( 'not_allowed', esc_html__( 'Sorry, you are not allowed to get list of saved layouts.', 'visual-portfolio' ), true );
	}

	/**
	 * Get layout data.
	 *
	 * @param WP_REST_Request|null $request Builder requests include thumbnails.
	 *
	 * @return mixed
	 */
	public function get_layouts( $request = null ) {
		$posts   = Visual_Portfolio_Saved_Layouts::get_published();
		$covers  = array();
		$layouts = array();

		if ( ! empty( $request['thumbnails'] ) ) {
			// Read static covers in batches without running a content query for every gallery.
			update_postmeta_cache( wp_list_pluck( $posts, 'ID' ) );
			foreach ( $posts as $post ) {
				$loop = Visual_Portfolio_Saved_Layouts::get_layout_loop( $post->ID );
				if ( $loop ) {
					$source = $loop['attrs']['queryType'] ?? '';
					$images = $loop['attrs']['imagesQuery']['images'] ?? array();
				} else {
					$source = get_post_meta( $post->ID, 'vp_content_source', true );
					$images = get_post_meta( $post->ID, 'vp_images', true );
					if ( is_string( $images ) ) {
						$images = json_decode( $images, true );
					}
				}
				if ( 'images' === $source && empty( $post->post_password ) ) {
					$covers[ $post->ID ] = $images[0] ?? array();
				}
			}
			_prime_post_caches( wp_parse_id_list( array_column( $covers, 'id' ) ), false );
		}

		foreach ( $posts as $post ) {
			$layout = array(
				'id'       => $post->ID,
				'title'    => $post->post_title,
				'edit_url' => (string) get_edit_post_link( $post, 'raw' ),
				'modified' => $post->post_modified_gmt,
			);
			if ( ! empty( $request['thumbnails'] ) ) {
				$cover               = $covers[ $post->ID ] ?? array();
				$id                  = (int) ( $cover['id'] ?? 0 );
				$layout['thumbnail'] = '';
				if ( $id ) {
					if ( current_user_can( 'read_post', $id ) ) {
						$layout['thumbnail'] = (string) Visual_Portfolio_Images::wp_get_attachment_image_url( $id );
					}
				} elseif ( $cover ) {
					foreach ( array( 'imgThumbnailUrl', 'imgUrl' ) as $key ) {
						$url = $cover[ $key ] ?? '';
						$url = is_string( $url ) ? esc_url_raw( $url, array( 'http', 'https' ) ) : '';
						if ( $url ) {
							$layout['thumbnail']          = $url;
							$layout['thumbnail_from_url'] = true;
							break;
						}
					}
				}
			}
			$layouts[] = $layout;
		}

		// An empty list is a valid answer, not a failure. This used to return HTTP 401,
		// which made the editor log a console error on every load and told any other client
		// that the request was unauthenticated when it was not.
		return $this->success( $layouts );
	}

	/**
	 * Get layout settings permission.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 *
	 * @return true|WP_Error
	 */
	public function get_layout_permission( $request ) {
		$post_id = (int) $request['id'];

		if ( ! Visual_Portfolio_Security::current_user_can_edit_content() ) {
			return $this->error( 'not_allowed', esc_html__( 'Sorry, you are not allowed to get saved layouts data.', 'visual-portfolio' ), true );
		}

		if ( 'vp_lists' !== get_post_type( $post_id ) ) {
			return new WP_Error( 'not_found', esc_html__( 'Saved layout not found.', 'visual-portfolio' ), array( 'status' => 404 ) );
		}

		if ( ! current_user_can( 'read_post', $post_id ) ) {
			return $this->error( 'not_allowed', esc_html__( 'Sorry, you are not allowed to get saved layouts data.', 'visual-portfolio' ), true );
		}

		return true;
	}

	/**
	 * Get the settings of a layout, every registered control resolved.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 *
	 * @return WP_REST_Response
	 */
	public function get_layout( $request ) {
		// A layout built from blocks has no legacy settings to convert; a
		// Gallery Loop syncs with it instead.
		if ( Visual_Portfolio_Saved_Layouts::is_block_layout( (int) $request['id'] ) ) {
			return $this->success( false );
		}

		return $this->success( Visual_Portfolio_Query::get_options( array( 'id' => (int) $request['id'] ) ) );
	}

	/**
	 * Update layout data permission.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 *
	 * @return true|WP_Error
	 */
	public function update_layout_permission( $request ) {
		$post_id = (int) $request['post_id'];

		// The endpoint writes the meta of a Saved Layout, so it takes no other post.
		if ( 'vp_lists' !== get_post_type( $post_id ) || ! current_user_can( 'edit_post', $post_id ) ) {
			return $this->error( 'not_allowed', esc_html__( 'Sorry, you are not allowed to edit saved layouts data.', 'visual-portfolio' ), true );
		}

		return true;
	}

	/**
	 * Update layout data.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 *
	 * @return WP_REST_Response|WP_Error Response object on success, or WP_Error object on failure.
	 */
	public function update_layout( $request ) {
		$post_id = isset( $request['post_id'] ) ? intval( $request['post_id'] ) : 0;
		$data    = isset( $request['data'] ) ? $request['data'] : false;

		if ( $post_id && $data ) {
			$meta = array_keys( Visual_Portfolio_Query::get_options( array( 'id' => $post_id ) ) );

			foreach ( $meta as $name ) {
				// Save with prefix.
				$prefixed_name = 'vp_' . $name;

				if ( isset( $data[ $prefixed_name ] ) ) {
					if (
						'vp_images' === $prefixed_name ||
						'vp_layout_elements' === $prefixed_name ||
						'vp_custom_css' === $prefixed_name
					) {
						$result = $data[ $prefixed_name ];
					} elseif ( is_array( $data[ $prefixed_name ] ) ) {
						$result = array_map( 'sanitize_text_field', wp_unslash( $data[ $prefixed_name ] ) );
					} else {
						$result = sanitize_text_field( wp_unslash( $data[ $prefixed_name ] ) );
					}

					update_post_meta( $post_id, $prefixed_name, $result );
				}
			}
		}

		return $this->success( true );
	}

	/**
	 * Update gallery items count notice state permission.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 *
	 * @return true|WP_Error
	 */
	public function update_gallery_items_count_notice_state_permission( $request ) {
		$post_id = (int) $request['post_id'];

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return $this->error( 'user_dont_have_permission', esc_html__( 'User don\'t have permissions to change options.', 'visual-portfolio' ), true );
		}

		return true;
	}

	/**
	 * Update layout data.
	 *
	 * @param WP_REST_Request $request Full details about the request.
	 *
	 * @return WP_REST_Response|WP_Error Response object on success, or WP_Error object on failure.
	 */
	public function update_gallery_items_count_notice_state( $request ) {
		$state = 'hide' === $request->get_param( 'notice_state' ) ? 'hide' : 'show';

		// An administrator answers for the whole site, anyone else for themselves.
		if ( current_user_can( 'manage_options' ) ) {
			update_option( 'visual_portfolio_items_count_notice_state', $state );
		} else {
			update_user_meta( get_current_user_id(), 'vpf_items_count_notice_state', $state );
		}

		return $this->success( true );
	}

	/**
	 * Check permission for matching the files of a bulk import.
	 *
	 * @return bool Whether the current user has permission.
	 */
	public function get_gallery_file_matches_permission() {
		return current_user_can( 'upload_files' );
	}

	/**
	 * The files of a bulk import a gallery already holds.
	 *
	 * A file matches an attachment when its sanitized name and its size are
	 * those of the file the attachment was uploaded as, the original one
	 * before WordPress scaled or rotated it. The `-1` WordPress adds to a name
	 * already taken in the uploads folder is not part of it: cameras number
	 * every shoot from IMG_0001 again. For the same reason two photos can share
	 * a name and a size, so a file sent with a `checksum`, the CRC-32 of its
	 * content, matches only an attachment of that content.
	 *
	 * @param WP_REST_Request $request Full data about the request.
	 * @return WP_REST_Response `matches`: indexes into `files`.
	 */
	public function get_gallery_file_matches( $request ) {
		$known     = array();
		$checksums = array();
		$ids       = array_unique( array_map( 'absint', $request->get_param( 'ids' ) ) );

		_prime_post_caches( $ids, false );

		foreach ( $ids as $id ) {
			if ( 'attachment' !== get_post_type( $id ) || ! current_user_can( 'read_post', $id ) ) {
				continue;
			}

			$path = wp_get_original_image_path( $id );

			if ( ! $path ) {
				$path = get_attached_file( $id );
			}

			if ( $path && is_file( $path ) ) {
				$name = $this->get_file_key( wp_basename( $path ) );
				$size = filesize( $path );

				$known[ $name . '|' . $size ][] = $path;
				$known[ preg_replace( '/-\d+(\.[^.]+)$/', '$1', $name ) . '|' . $size ][] = $path;
			}
		}

		$matches = array();

		foreach ( $request->get_param( 'files' ) as $index => $file ) {
			$key = $this->get_file_key( sanitize_file_name( (string) ( $file['name'] ?? '' ) ) ) . '|' . absint( $file['size'] ?? 0 );

			foreach ( $known[ $key ] ?? array() as $path ) {
				if ( isset( $file['checksum'] ) ) {
					$checksums[ $path ] ??= hash_file( 'crc32b', $path );
				}

				if ( ! isset( $file['checksum'] ) || $checksums[ $path ] === $file['checksum'] ) {
					$matches[] = $index;
					break;
				}
			}
		}

		return $this->success( array( 'matches' => $matches ) );
	}

	/**
	 * A file name with its extension in lower case, the way WordPress saves it.
	 *
	 * @param string $name File name.
	 * @return string
	 */
	private function get_file_key( $name ) {
		$extension = pathinfo( $name, PATHINFO_EXTENSION );

		return $extension ? substr( $name, 0, -strlen( $extension ) ) . strtolower( $extension ) : $name;
	}

	/**
	 * Success rest.
	 *
	 * @param mixed $response response data.
	 * @return mixed
	 */
	public function success( $response ) {
		return new WP_REST_Response(
			array(
				'success'  => true,
				'response' => $response,
			),
			200
		);
	}

	/**
	 * Error rest.
	 *
	 * @param mixed   $code       error code.
	 * @param mixed   $response   response data.
	 * @param boolean $true_error use true error response to stop the code processing.
	 * @return mixed
	 */
	public function error( $code, $response, $true_error = false ) {
		if ( $true_error ) {
			return new WP_Error( $code, $response, array( 'status' => rest_authorization_required_code() ) );
		}

		return new WP_REST_Response(
			array(
				'error'      => true,
				'success'    => false,
				'error_code' => $code,
				'response'   => $response,
			),
			400
		);
	}
}

new Visual_Portfolio_Rest();
