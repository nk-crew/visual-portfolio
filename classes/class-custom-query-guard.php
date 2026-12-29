<?php
/**
 * Post types and statuses a gallery may ask for on behalf of a user.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Visual_Portfolio_Custom_Query_Guard
 */
class Visual_Portfolio_Custom_Query_Guard {
	/**
	 * Query vars that ask for one post, which `WP_Query` hands over without a
	 * status check when it is asked for ids.
	 *
	 * @var array
	 */
	const SINGLE_POST_VARS = array( 'p', 'page_id', 'name', 'pagename', 'attachment', 'attachment_id', 'subpost', 'subpost_id' );

	/**
	 * Of those, the vars that ask for an attachment, which is shown in the
	 * status it inherits.
	 *
	 * @var array
	 */
	const ATTACHMENT_VARS = array( 'attachment', 'attachment_id', 'subpost', 'subpost_id' );

	/**
	 * Name of no post type, for a gallery left with none: `WP_Query` reads an
	 * empty type as `post`.
	 *
	 * @var string
	 */
	const NO_TYPE = 'vpf_no_type';

	/**
	 * Visual_Portfolio_Custom_Query_Guard constructor.
	 */
	public function __construct() {
		// check the custom queries of the galleries a post is saved with.
		add_filter( 'wp_insert_post_data', array( $this, 'guard_post_content' ), 10, 2 );
		add_filter( 'wp_insert_attachment_data', array( $this, 'guard_post_content' ), 10, 2 );

		// And the one a Saved Layout keeps in meta, whichever way it is written:
		// the shortcode and the Saved block read that meta from any post.
		add_filter( 'sanitize_post_meta_vp_posts_custom_query', array( $this, 'guard_meta' ) );
		add_filter( 'sanitize_post_meta_vp_posts_source', array( $this, 'guard_type_meta' ) );
		add_filter( 'sanitize_post_meta_vp_post_types_set', array( $this, 'guard_type_meta' ) );

		// The block renderer takes attributes that were never saved.
		add_filter( 'rest_request_before_callbacks', array( $this, 'guard_block_renderer' ), 10, 3 );
		add_filter( 'rest_request_after_callbacks', array( $this, 'guard_block_renderer' ), 10, 3 );
	}

	/**
	 * Query arguments that reach only the posts the current user may show.
	 *
	 * For a gallery the user writes or previews. A gallery that renders for
	 * its visitors keeps its post types, since nothing says who saved it.
	 *
	 * @param array $args - `WP_Query` arguments.
	 *
	 * @return array
	 */
	public static function restrict_args( $args ) {
		if ( ! empty( $args['post_type'] ) ) {
			$types = self::get_types( $args );

			if ( array( 'any' ) === $types && ! is_array( $args['post_type'] ) ) {
				// The types a search looks in, which can hold one without pages.
				$types = array_values( get_post_types( array( 'exclude_from_search' => false ) ) );
			}

			$kept = array_filter( $types, array( __CLASS__, 'can_show_type' ) );

			if ( $kept !== $types ) {
				$args['post_type'] = empty( $kept ) ? self::NO_TYPE : array_values( $kept );
			}
		}

		return self::restrict_statuses( $args );
	}

	/**
	 * Query arguments without the statuses the current user may not read.
	 *
	 * Read from the arguments `WP_Query` gets rather than from the text of the
	 * custom query: `parse_str()` and the sanitizing before it turn many
	 * spellings into `post_status`. A user who can read other users' private
	 * posts of every post type the query names keeps it as written. Anyone
	 * else gets the public statuses they asked for, and `inherit` when the
	 * query names attachments alone or asks for one attachment; a query that
	 * asked for none of them, or for no status at all, is given them all. A
	 * query for one post by id or slug checks no status unless it is given one.
	 *
	 * @param array $args - `WP_Query` arguments.
	 *
	 * @return array
	 */
	public static function restrict_statuses( $args ) {
		$types = self::get_types( $args );

		if ( self::can_read_private( $types ) ) {
			return $args;
		}

		$allowed = self::get_allowed_statuses( $types, $args );
		$kept    = array_values( array_intersect( self::get_statuses( $args ), $allowed ) );

		$args['post_status'] = empty( $kept ) ? $allowed : $kept;

		return $args;
	}

	/**
	 * A custom query string that asks for no post type and no status the
	 * current user may not show.
	 *
	 * The query is read the way a gallery reads it when it renders, and one
	 * that would reach other posts is written again from what was read, with
	 * the types and statuses allowed to the user. Written again rather than
	 * added to: `parse_str()` stops at `max_input_vars`, so a status added
	 * after a long enough query would never be read. For the same reason a
	 * query past that limit is always written again, from the part that is
	 * read. A query that needs no change stays exactly as written.
	 *
	 * @param string $query_string - custom query, as stored.
	 *
	 * @return string
	 */
	public static function restrict_query_string( $query_string ) {
		if ( ! is_string( $query_string ) || '' === trim( $query_string ) ) {
			return $query_string;
		}

		$limit     = (int) ini_get( 'max_input_vars' );
		$sanitized = Visual_Portfolio_Security::sanitize_attributes( array( 'posts_custom_query' => $query_string ) );
		$pairs     = self::get_pairs( (string) ( $sanitized['posts_custom_query'] ?? '' ) );
		$vars      = self::read_pairs( $pairs, $limit );
		$allowed   = self::restrict_vars( $vars );

		// The items come from the sanitized query, while the counts of some
		// controls are made from the query as it is stored.
		$stored_vars = self::read_pairs( self::get_pairs( $query_string ), $limit );

		if ( ( $limit <= 0 || count( $pairs ) <= $limit ) && $allowed === $vars && self::restrict_vars( $stored_vars ) === $stored_vars ) {
			return $query_string;
		}

		// These lead, so the limit never cuts them off.
		$leading = array();

		foreach ( array( 'post_status', 'post_type' ) as $name ) {
			if ( isset( $allowed[ $name ] ) ) {
				$leading[ $name ] = $allowed[ $name ];
			}
		}

		$pairs = self::build_pairs( $leading + $allowed );

		return implode( '&', $limit > 0 ? array_slice( $pairs, 0, $limit ) : $pairs );
	}

	/**
	 * The `name=value` pairs of a custom query, split as a gallery splits them.
	 *
	 * @param string $query_string - custom query.
	 *
	 * @return string[]
	 */
	private static function get_pairs( $query_string ) {
		return explode( '&', html_entity_decode( $query_string ) );
	}

	/**
	 * The vars `parse_str()` reads from the pairs.
	 *
	 * @param string[] $pairs - `name=value` pairs.
	 * @param int      $limit - number of pairs `parse_str()` reads, 0 for all.
	 *
	 * @return array
	 */
	private static function read_pairs( $pairs, $limit ) {
		$vars = array();

		parse_str( implode( '&', $limit > 0 ? array_slice( $pairs, 0, $limit ) : $pairs ), $vars );

		return $vars;
	}

	/**
	 * The vars of a custom query with the types and statuses allowed to the
	 * user, the same vars when it asks for no others.
	 *
	 * @param array $vars - query vars.
	 *
	 * @return array
	 */
	private static function restrict_vars( $vars ) {
		// The type the custom query source falls back to.
		$args       = array_merge( array( 'post_type' => 'any' ), $vars );
		$restricted = self::restrict_args( $args );

		if ( $restricted['post_type'] !== $args['post_type'] ) {
			$vars['post_type'] = $restricted['post_type'];
		}

		// A query for several posts that names no status finds the public ones.
		$asks_status = ! empty( $vars['post_status'] ) || array_filter( array_intersect_key( $vars, array_flip( self::SINGLE_POST_VARS ) ) );

		if ( $asks_status && self::get_statuses( $vars ) !== self::get_statuses( $restricted ) ) {
			$vars['post_status'] = implode( ',', self::get_statuses( $restricted ) );
		}

		return $vars;
	}

	/**
	 * Restrict a Saved Layout's custom query written by a user.
	 *
	 * @param mixed $value - meta value.
	 *
	 * @return mixed
	 */
	public function guard_meta( $value ) {
		return get_current_user_id() ? self::restrict_query_string( $value ) : $value;
	}

	/**
	 * Restrict the post types picked in a Saved Layout written by a user.
	 *
	 * @param mixed $value - meta value.
	 *
	 * @return mixed
	 */
	public function guard_type_meta( $value ) {
		return get_current_user_id() ? self::restrict_picked_types( $value ) : $value;
	}

	/**
	 * Restrict the query of a classic block while the block renderer runs.
	 *
	 * @param mixed           $response - response so far.
	 * @param array           $handler  - route handler.
	 * @param WP_REST_Request $request  - request.
	 *
	 * @return mixed
	 */
	public function guard_block_renderer( $response, $handler, $request ) {
		$callback = $handler['callback'] ?? null;

		if ( is_array( $callback ) && $callback[0] instanceof WP_REST_Block_Renderer_Controller && 'visual-portfolio/block' === $request['name'] ) {
			if ( doing_filter( 'rest_request_after_callbacks' ) ) {
				remove_filter( 'vpf_extend_query_args', array( __CLASS__, 'restrict_args' ), PHP_INT_MAX );
			} else {
				add_filter( 'vpf_extend_query_args', array( __CLASS__, 'restrict_args' ), PHP_INT_MAX );
			}
		}

		return $response;
	}

	/**
	 * The `name=value` pairs a gallery reads back as the given vars.
	 *
	 * @param array  $vars   - query vars.
	 * @param string $prefix - name the vars are nested under.
	 *
	 * @return string[]
	 */
	private static function build_pairs( $vars, $prefix = '' ) {
		$pairs = array();

		foreach ( $vars as $key => $value ) {
			$name = self::encode( (string) $key );
			$name = '' === $prefix ? $name : $prefix . '[' . $name . ']';

			if ( is_array( $value ) ) {
				$pairs = array_merge( $pairs, self::build_pairs( $value, $name ) );
			} else {
				$pairs[] = $name . '=' . self::encode( $value );
			}
		}

		return $pairs;
	}

	/**
	 * Text that comes out of the reading of a custom query as it went in.
	 *
	 * The percent sign is an entity, because the sanitizing before the query
	 * is decoded drops every `%XX` sequence. It trims and joins spaces too, so
	 * a space is a plus sign.
	 *
	 * @param string $text - name or value of a query var.
	 *
	 * @return string
	 */
	private static function encode( $text ) {
		return preg_replace_callback(
			'/[^\w.,:\/\x80-\xff-]/',
			static function ( $found ) {
				return ' ' === $found[0] ? '+' : '&#37;' . bin2hex( $found[0] );
			},
			$text
		);
	}

	/**
	 * Statuses a query names, in order.
	 *
	 * @param array $args - `WP_Query` arguments.
	 *
	 * @return string[]
	 */
	private static function get_statuses( $args ) {
		$statuses = is_array( $args['post_status'] ?? '' ) ? $args['post_status'] : explode( ',', (string) ( $args['post_status'] ?? '' ) );

		return array_values( array_filter( array_map( 'trim', $statuses ) ) );
	}

	/**
	 * Restrict the custom queries of the galleries in a post being saved.
	 *
	 * Only a save by a user is checked: an import or a command run without one
	 * is left as it is. Content that needs no change is not serialized again.
	 *
	 * @param array $data    - slashed post data about to be saved.
	 * @param array $postarr - slashed post data given to the save.
	 *
	 * @return array
	 */
	public function guard_post_content( $data, $postarr ) {
		unset( $postarr );

		if ( ! get_current_user_id() || empty( $data['post_content'] ) || false === strpos( $data['post_content'], 'wp:visual-portfolio/' ) ) {
			return $data;
		}

		$changed = false;
		$blocks  = self::restrict_blocks( parse_blocks( wp_unslash( $data['post_content'] ) ), $changed );

		if ( $changed ) {
			$data['post_content'] = wp_slash( serialize_blocks( $blocks ) );
		}

		return $data;
	}

	/**
	 * Restrict the custom queries of Gallery Loop and classic Visual Portfolio
	 * blocks, at any depth.
	 *
	 * @param array $blocks  - parsed blocks.
	 * @param bool  $changed - set when a query was changed.
	 *
	 * @return array
	 */
	private static function restrict_blocks( $blocks, &$changed ) {
		foreach ( $blocks as $index => $block ) {
			$name = $block['blockName'] ?? '';

			if ( 'visual-portfolio/loop' === $name && is_array( $block['attrs']['postsQuery'] ?? null ) ) {
				$query = self::restrict_attributes( $block['attrs']['postsQuery'], 'customQuery', array( 'source', 'postTypesSet' ) );

				if ( $query !== $block['attrs']['postsQuery'] ) {
					$blocks[ $index ]['attrs']['postsQuery'] = $query;
					$changed                                 = true;
				}
			} elseif ( 'visual-portfolio/block' === $name ) {
				$attributes = self::restrict_attributes( $block['attrs'], 'posts_custom_query', array( 'posts_source', 'post_types_set' ) );

				if ( $attributes !== $block['attrs'] ) {
					$blocks[ $index ]['attrs'] = $attributes;
					$changed                   = true;
				}
			}

			if ( ! empty( $block['innerBlocks'] ) ) {
				$blocks[ $index ]['innerBlocks'] = self::restrict_blocks( $block['innerBlocks'], $changed );
			}
		}

		return $blocks;
	}

	/**
	 * Restrict the attributes that say which posts a gallery shows.
	 *
	 * @param array    $attributes - block attributes.
	 * @param string   $query_name - name of the custom query.
	 * @param string[] $type_names - names of the attributes post types are picked in.
	 *
	 * @return array
	 */
	private static function restrict_attributes( $attributes, $query_name, $type_names ) {
		if ( isset( $attributes[ $query_name ] ) ) {
			$attributes[ $query_name ] = self::restrict_query_string( $attributes[ $query_name ] );
		}

		foreach ( $type_names as $name ) {
			if ( isset( $attributes[ $name ] ) ) {
				$attributes[ $name ] = self::restrict_picked_types( $attributes[ $name ] );
			}
		}

		return $attributes;
	}

	/**
	 * A picked source, or a list of picked post types, without the types the
	 * current user may not show.
	 *
	 * A name of no registered type stays: it can be another source, such as
	 * `ids` or one an extension adds.
	 *
	 * @param mixed $picked - source, or list of post types.
	 *
	 * @return mixed
	 */
	private static function restrict_picked_types( $picked ) {
		if ( is_array( $picked ) ) {
			$kept = array_filter(
				$picked,
				static function ( $type ) {
					return self::NO_TYPE !== self::restrict_picked_types( $type );
				}
			);

			if ( $kept === $picked ) {
				return $picked;
			}

			return empty( $kept ) ? array( self::NO_TYPE ) : array_values( $kept );
		}

		if ( ! is_string( $picked ) ) {
			return $picked;
		}

		// As stored, and as the sanitizing of a gallery leaves it.
		foreach ( array( $picked, sanitize_text_field( wp_unslash( $picked ) ) ) as $type ) {
			$type = sanitize_key( $type );

			if ( post_type_exists( $type ) && ! self::can_show_type( $type ) ) {
				return self::NO_TYPE;
			}
		}

		return $picked;
	}

	/**
	 * Whether the current user may show posts of a type in a gallery.
	 *
	 * Anyone may show the types the editor offers and those visitors can open.
	 * Others need a user who edits other users' posts, or reads the private
	 * ones of that type.
	 *
	 * @param string $type - post type.
	 *
	 * @return bool
	 */
	private static function can_show_type( $type ) {
		if ( current_user_can( 'edit_others_posts' ) ) {
			return true;
		}

		$object = get_post_type_object( $type );

		return $object && ( $object->public || is_post_type_viewable( $object ) || current_user_can( $object->cap->read_private_posts ) );
	}

	/**
	 * Post types a query names, spelled as `WP_Query` reads them.
	 *
	 * @param array $args - `WP_Query` arguments.
	 *
	 * @return string[]
	 */
	private static function get_types( $args ) {
		return array_values( array_filter( array_map( 'sanitize_key', (array) ( $args['post_type'] ?? 'post' ) ) ) );
	}

	/**
	 * Statuses anyone may see posts of the given types in.
	 *
	 * @param string[] $types - post types.
	 * @param array    $args  - `WP_Query` arguments.
	 *
	 * @return string[]
	 */
	private static function get_allowed_statuses( $types, $args ) {
		$allowed        = array_values( get_post_stati( array( 'public' => true ) ) );
		$one_attachment = array_filter( array_intersect_key( $args, array_flip( self::ATTACHMENT_VARS ) ) );

		// Revisions have that status too.
		if ( array( 'attachment' ) === array_values( array_unique( $types ) ) || ( $one_attachment && array_intersect( $types, array( 'attachment', 'any' ) ) && ! in_array( 'revision', $types, true ) ) ) {
			$allowed[] = 'inherit';
		}

		return $allowed;
	}

	/**
	 * Whether the current user may read other users' private posts of every
	 * given post type.
	 *
	 * @param string[] $types - post types; `any` stands for every public one.
	 *
	 * @return bool
	 */
	private static function can_read_private( $types ) {
		if ( in_array( 'any', $types, true ) ) {
			$types = get_post_types( array( 'public' => true ) );
		}

		foreach ( $types as $type ) {
			$object = get_post_type_object( $type );

			if ( ! $object || ! current_user_can( $object->cap->read_private_posts ) ) {
				return false;
			}
		}

		return ! empty( $types );
	}
}
new Visual_Portfolio_Custom_Query_Guard();
