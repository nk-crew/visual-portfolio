<?php
/**
 * What a visitor asked a gallery for, and links to its other states
 *
 * @package visual-portfolio/request
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Reads the page, filter, sort and search of a gallery out of the request.
 */
class Visual_Portfolio_Request {
	/**
	 * Random number for random order.
	 *
	 * @var int|false
	 */
	private static $rand_seed_session = false;

	/**
	 * Roles of the query string parameters the loop pipeline reads.
	 *
	 * The names themselves depend on the loop, see `get_query_var_name()`.
	 *
	 * @var array
	 */
	const LOOP_QUERY_VARS = array( 'page', 'filter', 'sort', 'search' );

	/**
	 * Longest visitor search a loop reads, in characters. The rest is cut off.
	 *
	 * @var int
	 */
	const LOOP_SEARCH_MAX_LENGTH = 100;

	/**
	 * Query string name of a loop state parameter.
	 *
	 * A loop with a `queryId` owns its parameters - `vp-3-page` moves that loop
	 * and nothing else, which is what lets two galleries live on one page. A
	 * caller without an id gets the legacy global names: the legacy renderer
	 * goes through these very helpers, and its URLs are public.
	 *
	 * @param string          $name     - `page`, `filter`, `sort` or `search`.
	 * @param int|string|null $query_id - id of the loop, or null for the legacy names.
	 *
	 * @return string
	 */
	public static function get_query_var_name( $name, $query_id = null ) {
		$query_id = self::sanitize_query_id( $query_id );

		return null === $query_id ? 'vp_' . $name : 'vp-' . $query_id . '-' . $name;
	}

	/**
	 * Normalize a loop query id.
	 *
	 * The id ends up inside a query string name, so anything that is not a
	 * positive integer is refused rather than escaped - a loop that cannot name
	 * its parameters reads the legacy ones instead of an unusable name.
	 *
	 * @param int|string|null $query_id - id of the loop.
	 *
	 * @return int|null
	 */
	public static function sanitize_query_id( $query_id ) {
		if ( null === $query_id || is_bool( $query_id ) || is_array( $query_id ) || ! is_numeric( $query_id ) ) {
			return null;
		}

		$query_id = (int) $query_id;

		return $query_id > 0 ? $query_id : null;
	}

	/**
	 * Whether a Gallery Loop can be searched by its visitors.
	 *
	 * The free plugin reads the term and hands it over, and an extension that
	 * applies it to the query says so through `vpf_loop_search`. Without one the
	 * term changes nothing. Social and taxonomy sources have no text to match. A
	 * loop without a query id would read `vp_search`, the parameter of the
	 * classic search element, which every gallery on the page shares.
	 *
	 * @param array           $options  - options of the loop, in the legacy format.
	 * @param int|string|null $query_id - id of the loop.
	 *
	 * @return bool
	 */
	public static function supports_loop_search( $options, $query_id ) {
		// `content_source` names a source the way `queryType` does, but for posts.
		if ( null === self::sanitize_query_id( $query_id ) || ! self::loop_source_supports( $options['content_source'] ?? '', 'search' ) ) {
			return false;
		}

		/**
		 * Filters whether an extension applies the visitor search of a Gallery
		 * Loop to its query.
		 *
		 * The term reaches `vpf_extend_options_before_query_args` and
		 * `vpf_extend_query_args` as `$options['loop_search']`.
		 *
		 * @param bool  $handled - whether the search is applied.
		 * @param array $options - options of the loop, in the legacy format.
		 */
		return (bool) apply_filters( 'vpf_loop_search', false, $options );
	}

	/**
	 * Which controls of a Gallery Loop each content source leaves out.
	 *
	 * A source missing from the map, or a control missing from its entry,
	 * supports the control. The editor reads the same map to say why a control
	 * shows nothing on the page.
	 *
	 * @return array `queryType` => array( control => bool ).
	 */
	public static function get_loop_source_supports() {
		/**
		 * Filters the controls of a Gallery Loop each content source leaves out.
		 *
		 * The controls are `sort`, `filter` and `search`. A source that starts
		 * to support one sets it to true.
		 *
		 * @param array $supports - `queryType` => array( control => bool ).
		 */
		return (array) apply_filters(
			'vpf_loop_source_supports',
			array(
				'taxonomies'    => array(
					'sort'   => false,
					'filter' => false,
					'search' => false,
				),
				'social-stream' => array(
					'filter' => false,
					'search' => false,
				),
			)
		);
	}

	/**
	 * Whether a content source of a Gallery Loop supports one of its controls.
	 *
	 * @param string $query_type - `queryType` of the loop.
	 * @param string $control    - `sort`, `filter` or `search`.
	 *
	 * @return bool
	 */
	public static function loop_source_supports( $query_type, $control ) {
		$supports = self::get_loop_source_supports();

		return false !== ( $supports[ $query_type ][ $control ] ?? true );
	}

	/**
	 * The term a visitor searches a Gallery Loop for.
	 *
	 * ?vp-3-search=forest for the loop with query id 3.
	 *
	 * @param array           $options  - options of the loop, in the legacy format.
	 * @param int|string|null $query_id - id of the loop.
	 *
	 * @return string Empty when there is none, or nothing applies it.
	 */
	public static function get_current_search( $options, $query_id ) {
		if ( ! self::supports_loop_search( $options, $query_id ) ) {
			return '';
		}

		$name = self::get_query_var_name( 'search', $query_id );

        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( ! isset( $_GET[ $name ] ) ) {
			return '';
		}

        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		return trim( mb_substr( sanitize_text_field( wp_unslash( $_GET[ $name ] ) ), 0, self::LOOP_SEARCH_MAX_LENGTH ) );
	}

	/**
	 * Check if portfolio showed in preview mode.
	 */
	public static function is_preview() {
		$frame = false;
		// The address of the preview page, see `Visual_Portfolio_Preview::get_preview_url()`.
		if (
			isset( $_GET['vp_preview'] ) &&
			isset( $_POST['vp_preview_nonce'] ) &&
			wp_verify_nonce( sanitize_key( $_POST['vp_preview_nonce'] ), 'vp-ajax-nonce' ) &&
			Visual_Portfolio_Security::current_user_can_edit_content()
		) {
            // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized, WordPress.Security.ValidatedSanitizedInput.MissingUnslash
			$frame = isset( $_POST['vp_preview_frame'] ) ? Visual_Portfolio_Security::sanitize_boolean( $_POST['vp_preview_frame'] ) : false;
			$id    = isset( $_POST['vp_preview_frame_id'] ) ? sanitize_text_field( wp_unslash( $_POST['vp_preview_frame_id'] ) ) : false;

			// Elementor preview.
			if ( ! $frame && ! $id && isset( $_REQUEST['vp_preview_type'] ) && 'elementor' === $_REQUEST['vp_preview_type'] ) {
                // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized, WordPress.Security.ValidatedSanitizedInput.MissingUnslash
				$frame = isset( $_REQUEST['vp_preview_frame'] ) ? Visual_Portfolio_Security::sanitize_boolean( $_REQUEST['vp_preview_frame'] ) : false;
			}
		}

		return $frame;
	}

	/**
	 * Random seed of the current session.
	 *
	 * "rand" orderby does not work with pages, so the order comes from a seed. The
	 * loop control blocks add it to their links, which keeps a randomly ordered
	 * loop stable across pages without JavaScript.
	 * Thanks to https://gist.github.com/hlashbrooke/6298714 .
	 *
	 * @return int
	 */
	public static function get_random_seed() {
		// already prepared.
		if ( self::$rand_seed_session ) {
			return self::$rand_seed_session;
		}

		// Reset vpf_random_seed on load of initial archive page.
		if ( self::get_current_page_number() === 1 ) {
			if ( isset( self::$rand_seed_session ) ) {
				self::$rand_seed_session = false;
			}
		}

		// Get vpf_random_seed from request variable if it exists.
        // phpcs:ignore WordPress.Security.NonceVerification
		if ( isset( $_REQUEST['vpf_random_seed'] ) && is_numeric( $_REQUEST['vpf_random_seed'] ) ) {
            // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized, WordPress.Security.ValidatedSanitizedInput.MissingUnslash, WordPress.Security.NonceVerification
			self::$rand_seed_session = Visual_Portfolio_Security::sanitize_number( $_REQUEST['vpf_random_seed'] );
		}

		// Set new vpf_random_seed if none exists.
		if ( ! self::$rand_seed_session ) {
			self::$rand_seed_session = wp_rand();
		}

		return self::$rand_seed_session;
	}

	/**
	 * Get current page number
	 * ?vp_page=2 , or ?vp-3-page=2 for a loop that carries a query id.
	 *
	 * @param int|string|null $query_id - id of the loop asking, or null for the legacy parameter.
	 *
	 * @return int
	 */
	public static function get_current_page_number( $query_id = null ) {
		$name = self::get_query_var_name( 'page', $query_id );

        // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized, WordPress.Security.ValidatedSanitizedInput.MissingUnslash, WordPress.Security.NonceVerification
		return max( 1, isset( $_GET[ $name ] ) ? Visual_Portfolio_Security::sanitize_number( $_GET[ $name ] ) : 1 );
	}

	/**
	 * Get filter active item.
	 *
	 * @param array           $query_opts - Query array params.
	 * @param int|string|null $query_id - id of the loop asking, or null for the legacy parameter.
	 *
	 * @return boolean|string
	 */
	public static function get_filter_active_item( $query_opts, $query_id = null ) {
		// Get active item.
		$active_item = false;
		$name        = self::get_query_var_name( 'filter', $query_id );

        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( ( isset( $_GET[ $name ] ) || isset( $query_opts['vp_filter'] ) ) ) {
            // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$active_item = sanitize_text_field( wp_unslash( $_GET[ $name ] ?? $query_opts['vp_filter'] ) );
		}

		// An empty value is what a filter dropdown submits for "All" without
		// JavaScript, and an image gallery would look for items in no category.
		return '' === $active_item ? false : $active_item;
	}

	/**
	 * Get current sort slug
	 * ?vp_sort=date_desc , or ?vp-3-sort=date_desc for a loop that carries a query id.
	 *
	 * @param int|string|null $query_id - id of the loop asking, or null for the legacy parameter.
	 *
	 * @return string
	 */
	public static function get_current_sort( $query_id = null ) {
		$name = self::get_query_var_name( 'sort', $query_id );

        // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized, WordPress.Security.NonceVerification
		return isset( $_GET[ $name ] ) ? sanitize_text_field( wp_unslash( $_GET[ $name ] ) ) : '';
	}

	/**
	 * The URL of the request being served.
	 *
	 * Read off `REQUEST_URI` rather than rebuilt, because a site may be running
	 * on permalinks nothing else reproduces - `/index.php/%postname%` among them.
	 * Only where the server said nothing is it built back from the parsed request.
	 *
	 * @return string Unescaped URL.
	 */
	public static function get_current_url() {
		if ( isset( $_SERVER['HTTP_HOST'], $_SERVER['REQUEST_URI'] ) ) {
			return esc_url_raw( wp_unslash( ( is_ssl() ? 'https' : 'http' ) . '://' . $_SERVER['HTTP_HOST'] . $_SERVER['REQUEST_URI'] ) );
		}

		global $wp;

		$current_url = trailingslashit( home_url( $wp->request ) );

        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( ! empty( $_GET ) ) {
            // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$current_url = add_query_arg( array_map( 'sanitize_text_field', wp_unslash( $_GET ) ), $current_url );
		}

		return $current_url;
	}

	/**
	 * Return current page url with paged support.
	 *
	 * Arguments are always named after the legacy parameters (`vp_page`,
	 * `vp_filter`, `vp_sort`, `vp_search`). With a query id they are written under the names
	 * of that loop instead, so every caller builds a link the same way and only
	 * the loop decides which parameters it owns. Parameters of other loops are
	 * part of the current URL and survive untouched.
	 *
	 * @param array           $query_arg - custom query arg.
	 * @param int|string|null $query_id - id of the loop the link belongs to, or null for the legacy parameters.
	 *
	 * @return string
	 */
	public static function get_pagenum_link( $query_arg = array(), $query_id = null ) {
		$current_url = self::get_current_url();

		$names = array(
			'vp_filter' => self::get_query_var_name( 'filter', $query_id ),
			'vp_sort'   => self::get_query_var_name( 'sort', $query_id ),
			'vp_search' => self::get_query_var_name( 'search', $query_id ),
			'vp_page'   => self::get_query_var_name( 'page', $query_id ),
		);

		if ( 'vp_page' !== $names['vp_page'] ) {
			$renamed = array();

			foreach ( $query_arg as $key => $value ) {
				$renamed[ $names[ $key ] ?? $key ] = $value;
			}

			$query_arg = $renamed;
		}

		// An empty filter, sort or search, and the first page, are the default
		// state - they are dropped from the URL rather than written into it.
		foreach ( array( 'vp_filter', 'vp_sort', 'vp_search' ) as $legacy_name ) {
			$name = $names[ $legacy_name ];

			if ( isset( $query_arg[ $name ] ) && ! $query_arg[ $name ] ) {
				unset( $query_arg[ $name ] );
				$current_url = remove_query_arg( $name, $current_url );
			}
		}

		if ( isset( $query_arg[ $names['vp_page'] ] ) && 1 === $query_arg[ $names['vp_page'] ] ) {
			unset( $query_arg[ $names['vp_page'] ] );
			$current_url = remove_query_arg( $names['vp_page'], $current_url );
		}

		// Add custom query args.
		$current_url = add_query_arg( $query_arg, $current_url );

		/**
		 * Filters a link built by the gallery controls.
		 *
		 * @param string          $current_url resulting URL, unescaped.
		 * @param array           $query_arg   query arguments added to it, under the names of the loop.
		 * @param int|string|null $query_id    id of the loop the link belongs to, null for the legacy parameters.
		 */
		$current_url = apply_filters( 'vpf_get_pagenum_link', $current_url, $query_arg, $query_id );

		return $current_url;
	}
}
