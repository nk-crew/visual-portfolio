<?php
/**
 * Items of a gallery
 *
 * @package visual-portfolio/items
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Builds the items a query found, for classic galleries and the Gallery Loop.
 */
class Visual_Portfolio_Items {
	/**
	 * Resolved loop items, keyed by loop attributes and request state.
	 *
	 * @var array
	 */
	private static $loop_items_cache = array();

	/**
	 * Whether the excerpt of an item is being rendered.
	 *
	 * @var bool
	 */
	private static $is_rendering_excerpt = false;

	/**
	 * Keys of the cached loops that were resolved inside an excerpt, where the
	 * excerpts of their items have no shortcodes.
	 *
	 * @var array
	 */
	private static $loops_in_excerpts = array();

	/**
	 * Allow taxonomies to show in Filter
	 *
	 * @param string $taxonomy taxonomy name.
	 *
	 * @return bool
	 */
	public static function allow_taxonomies_for_filter( $taxonomy ) {
		// check taxonomies from settings.
		$custom_taxonomies        = Visual_Portfolio_Settings::get_option( 'filter_taxonomies', 'vp_general' );
		$custom_taxonomies        = array_map( 'trim', explode( ',', $custom_taxonomies ) );
		$custom_taxonomies_result = false;
		if ( $custom_taxonomies && ! empty( $custom_taxonomies ) ) {
			foreach ( $custom_taxonomies as $tax ) {
				$custom_taxonomies_result = $custom_taxonomies_result || $taxonomy === $tax;
			}
		}

		return apply_filters(
			'vpf_allow_taxonomy_for_filter',
			$custom_taxonomies_result
				|| strpos( $taxonomy, 'category' ) !== false
				|| strpos( $taxonomy, 'jetpack-portfolio-type' ) !== false
				|| 'product_cat' === $taxonomy,
			$taxonomy
		);
	}

	/**
	 * Build the normalized items array out of a resolved query.
	 *
	 * Pure code motion out of `get_output_config()`. Keeps every extension point
	 * of the legacy pipeline: `vpf_custom_items`, `vpf_image_item_args` and
	 * `vpf_post_item_args`.
	 *
	 * @param array           $each_item_args  Default item args template.
	 * @param array           $query_opts      Query options.
	 * @param array           $options         Portfolio options.
	 * @param object|null     $portfolio_query Query object, null for images and social sources.
	 * @param int|string|null $query_id        id of the loop the items belong to, or null for the legacy parameters.
	 *
	 * @return array
	 */
	public static function build_items( $each_item_args, $query_opts, $options, $portfolio_query = null, $query_id = null ) {
		$is_images      = 'images' === $options['content_source'];
		$is_social      = 'social-stream' === $options['content_source'];
		$img_size_popup = $each_item_args['img_size_popup'];

		// This hack exists because wp_reset_postdata() does not work in some situations.
		// Captured here rather than before the query: resolving a query never runs
		// the loop, so the global post is still the one we have to restore.
		$old_post = isset( $GLOBALS['post'] ) ? $GLOBALS['post'] : null;

		$items = array();

		/**
		 * Filter to provide custom items array for non-standard content sources.
		 * Return an array of items or false to use default processing.
		 * Each item should follow the $each_item_args structure.
		 *
		 * @param bool|array $custom_items   Custom items array or false.
		 * @param array      $each_item_args Default item args template.
		 * @param array      $query_opts     Query options.
		 * @param array      $options        Portfolio options.
		 */
		$custom_items = apply_filters( 'vpf_custom_items', false, $each_item_args, $query_opts, $options );

		if ( is_array( $custom_items ) && ! empty( $custom_items ) ) {
			// Use custom items provided by extensions.
			$items = $custom_items;
		} elseif ( ( $is_images || $is_social ) &&
			isset( $query_opts['images'] ) &&
			is_array( $query_opts['images'] ) &&
			! empty( $query_opts['images'] ) ) {

			foreach ( $query_opts['images'] as $img ) {
				// Get category taxonomies for data filter.
				$filter_values = array();
				$categories    = array();

				if ( isset( $img['categories'] ) && is_array( $img['categories'] ) ) {
					foreach ( $img['categories'] as $cat ) {
						$slug = Visual_Portfolio_Query::get_category_slug( $img, $cat );

						if ( ! in_array( $slug, $filter_values, true ) ) {
							// add in filter.
							$filter_values[] = $slug;

							// add in categories array.
							$url = Visual_Portfolio_Request::get_pagenum_link(
								array(
									'vp_filter' => rawurlencode( $slug ),
									'vp_page'   => 1,
								),
								$query_id
							);

							$categories[] = array(
								'slug'        => $slug,
								'label'       => $cat,
								'description' => '',
								'count'       => '',
								'taxonomy'    => '',
								'id'          => 0,
								'parent'      => 0,
								'url'         => $url,
							);
						}
					}
				}

				$image_id = intval( $img['id'] ?? 0 );

				// An image outside the Media Library, inserted from a URL, has its
				// address and nothing to look it up by.
				$image_url = $image_id ? '' : (string) ( $img['imgUrl'] ?? '' );

				$args = array_merge(
					$each_item_args,
					array(
						'number'         => $img['number'] ?? null,
						'uid'            => isset( $img['uid'] ) && $img['uid'] ? $img['uid'] : '',
						'url'            => isset( $img['url'] ) && $img['url'] ? $img['url'] : ( $image_id ? Visual_Portfolio_Images::wp_get_attachment_image_url( $image_id, $img_size_popup ) : $image_url ),
						'title'          => isset( $img['title'] ) && $img['title'] ? $img['title'] : '',
						'alt'            => isset( $img['alt'] ) ? $img['alt'] : '',
						'content'        => isset( $img['description'] ) && $img['description'] ? $img['description'] : '',
						'format'         => isset( $img['format'] ) && $img['format'] ? $img['format'] : 'standard',
						'published_time' => isset( $img['published_time'] ) && $img['published_time'] ? $img['published_time'] : '',
						'filter'         => implode( ',', $filter_values ),
						'image_id'       => $image_id,
						'focal_point'    => isset( $img['focalPoint'] ) && $img['focalPoint'] ? $img['focalPoint'] : '',
						'allow_popup'    => ! isset( $img['url'] ) || ! $img['url'],
						'categories'     => $categories,
						'author'         => isset( $img['author'] ) && $img['author'] ? $img['author'] : '',
						'author_url'     => isset( $img['author'] ) && isset( $img['author_url'] ) && $img['author'] && $img['author_url'] ? $img['author_url'] : '',
					)
				);

				if ( '' !== $image_url ) {
					$args['image_url']    = $image_url;
					$args['image_width']  = intval( $img['width'] ?? 0 );
					$args['image_height'] = intval( $img['height'] ?? 0 );
				}

				// Excerpt.
				if ( ! empty( $args['opts']['show_excerpt'] ) ) {
					$args['excerpt'] = self::get_item_excerpt( $args );
				}

				if ( 'video' === $args['format'] && isset( $img['video_url'] ) && $img['video_url'] ) {
					$args['video'] = $img['video_url'];
				}

				$args = apply_filters( 'vpf_image_item_args', $args, $img );

				$items[] = $args;
			}
		} elseif ( isset( $portfolio_query ) ) {
			while ( $portfolio_query->have_posts() ) {
				$portfolio_query->the_post();

				$the_post  = get_post();
				$post_type = get_post_type();

				Visual_Portfolio_Query::add_used_post( get_the_ID() );

				// Get category taxonomies for data filter.
				$filter_values  = array();
				$categories     = array();
				$all_taxonomies = get_object_taxonomies( $the_post );

				foreach ( $all_taxonomies as $cat ) {
					// allow only specific taxonomies for filter.
					if ( ! self::allow_taxonomies_for_filter( $cat ) ) {
						continue;
					}

					$category = get_the_terms( $the_post, $cat );

					if ( $category && ! in_array( $category, $filter_values, true ) ) {
						foreach ( $category as $cat_item ) {
							// add in filter.
							$filter_values[] = $cat_item->slug;

							// add in categories array.
							$unique_name  = rawurlencode( $cat_item->taxonomy . ':' ) . $cat_item->slug;
							$url          = Visual_Portfolio_Request::get_pagenum_link(
								array(
									'vp_filter' => $unique_name,
									'vp_page'   => 1,
								),
								$query_id
							);
							$categories[] = array(
								'slug'        => $cat_item->slug,
								'label'       => Visual_Portfolio_Security::encode_brackets( $cat_item->name ),
								'description' => $cat_item->description,
								'count'       => $cat_item->count,
								'taxonomy'    => $cat_item->taxonomy,
								'id'          => $cat_item->term_id,
								'parent'      => $cat_item->parent,
								'url'         => $url,
							);
						}
					}
				}

				$args = array_merge(
					$each_item_args,
					array(
						'uid'            => hash( 'crc32b', 'post-' . get_the_ID() ),
						'post_id'        => get_the_ID(),
						'post_type'      => $post_type,
						'url'            => get_permalink(),
						'title'          => get_the_title(),
						'content'        => get_the_content(),
						'format'         => get_post_format() ? get_post_format() : 'standard',
						'published_time' => get_the_date( 'Y-m-d H:i:s', $the_post ),
						// Only an edit after publishing counts, as the core Post
						// Date block counts it.
						'modified_time'  => get_the_modified_date( 'U', $the_post ) > get_the_date( 'U', $the_post ) ? get_the_modified_date( 'Y-m-d H:i:s', $the_post ) : '',
						'filter'         => implode( ',', $filter_values ),
						'image_id'       => 'attachment' === $post_type ? get_the_ID() : get_post_thumbnail_id( get_the_ID() ),
						'focal_point'    => Visual_Portfolio_Custom_Post_Meta::get_featured_image_focal_point( get_the_ID() ),
						'categories'     => $categories,
						'comments_count' => get_comments_number( get_the_ID() ),
						'comments_url'   => get_comments_link( get_the_ID() ),
						'views_count'    => Visual_Portfolio_Custom_Post_Meta::get_views_count( get_the_ID() ),
						'reading_time'   => Visual_Portfolio_Custom_Post_Meta::get_reading_time( get_the_ID() ),
					)
				);

				// Author.
				$author_id = get_the_author_meta( 'ID' );
				if ( $author_id ) {
					$args['author']        = get_the_author();
					$args['author_url']    = get_author_posts_url( $author_id );
					$args['author_avatar'] = get_avatar_url( $author_id, array( 'size' => 50 ) );
				}

				// Excerpt.
				if ( ! empty( $args['opts']['show_excerpt'] ) ) {
					$args['excerpt'] = self::get_item_excerpt( $args );
				}

				$args['allow_popup'] = isset( $args['image_id'] ) && $args['image_id'];

				// The video is part of what the password of a post hides. Until it is
				// entered, the item is a video post without a video.
				if ( 'video' === $args['format'] && ! post_password_required( $the_post ) ) {
					$video_url = Visual_Portfolio_Custom_Post_Meta::get_video_format_url( get_the_ID() );
					if ( $video_url ) {
						$args['video']       = $video_url;
						$args['allow_popup'] = true;
					}
				}

				$args = apply_filters( 'vpf_post_item_args', $args, $args['post_id'] );

				$items[] = $args;
			}

			$portfolio_query->reset_postdata();

			// Sometimes, when we use WPBakery Page Builder, without this reset output is wrong.
			wp_reset_postdata();

			// This hack exists because wp_reset_postdata() does not work in some situations.
            // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
			$GLOBALS['post'] = $old_post;
		}

		return $items;
	}

	/**
	 * Default per-item args for the block pipeline.
	 *
	 * The same keys `get_output_config()` prepares, minus the skin options: in the
	 * block world an item is composed of blocks, so there is no items style to
	 * read options from. The `opts` key stays for the signature of the
	 * `vpf_image_item_args` / `vpf_post_item_args` callbacks.
	 *
	 * @param array $options portfolio options.
	 *
	 * @return array
	 */
	public static function default_item_args( $options ) {
		return array(
			'uid'               => '',
			'post_id'           => '',
			'post_type'         => '',
			'url'               => '',
			'aria_label'        => '',
			'title'             => '',
			'excerpt'           => '',
			'content'           => '',
			'comments_count'    => '',
			'comments_url'      => '',
			'author'            => '',
			'author_url'        => '',
			'author_avatar'     => '',
			'views_count'       => '',
			'reading_time'      => '',
			'format'            => '',
			'published'         => '',
			'published_time'    => '',
			'modified_time'     => '',
			'categories'        => array(),
			'filter'            => '',
			'video'             => '',
			'image_id'          => '',
			'img_size_popup'    => 'vp_xl_popup',
			'img_size_md_popup' => 'vp_md_popup',
			'img_size_sm_popup' => 'vp_sm_popup',
			'img_size'          => 'vp_xl',
			'no_image'          => Visual_Portfolio_Settings::get_option( 'no_image', 'vp_general' ),
			'focal_point'       => '',
			'allow_popup'       => false,
			'opts'              => array(),
			'vp_opts'           => $options,
		);
	}

	/**
	 * Build the memoization key for `get_loop_items()`.
	 *
	 * The request state that narrows the query is part of the identity - without
	 * it a filtered loop would be served the unfiltered items of an earlier call.
	 * Which parameters count as that state depends on the loop, so the id is
	 * part of the identity too: two loops read two different pages out of one
	 * request.
	 *
	 * @param array           $atts options for the loop.
	 * @param int|string|null $query_id id of the loop, or null for the legacy parameters.
	 *
	 * @return string|bool md5 hash, or false when the attributes are not serializable.
	 */
	private static function get_loop_items_cache_key( $atts, $query_id = null ) {
		$query_id = Visual_Portfolio_Request::sanitize_query_id( $query_id );
		$state    = array( 'query_id' => $query_id );

		// Read where the pipeline reads it. `$_REQUEST` also carries the body of
		// a POST - the REST preview is one - so the key would vary while the
		// items it names do not, and with some `request_order` settings it would
		// vary with cookies as well.
		foreach ( Visual_Portfolio_Request::LOOP_QUERY_VARS as $role ) {
			$name = Visual_Portfolio_Request::get_query_var_name( $role, $query_id );

            // phpcs:ignore WordPress.Security.NonceVerification
			$state[ $name ] = isset( $_GET[ $name ] ) ? sanitize_text_field( wp_unslash( $_GET[ $name ] ) ) : null;
		}

		// The random seed is one per request, whichever loop asks for it, and
		// `get_random_seed()` reads it out of `$_REQUEST`.
        // phpcs:ignore WordPress.Security.NonceVerification
		$state['vpf_random_seed'] = isset( $_REQUEST['vpf_random_seed'] ) ? sanitize_text_field( wp_unslash( $_REQUEST['vpf_random_seed'] ) ) : null;

		$identity = wp_json_encode( array( $atts, $state ) );

		// Without a reliable identity, two different loops would share one entry,
		// which is worse than resolving the query twice.
		return false === $identity ? false : md5( $identity );
	}

	/**
	 * Get items for a native Gallery Loop block.
	 *
	 * The single data entry point of the loop block family: same query engine,
	 * same pagination, filtering and sorting, same extension points as the
	 * legacy gallery - without any of its markup concerns.
	 *
	 * @param array           $atts options for the loop.
	 * @param int|string|null $query_id id of the loop, or null for the legacy parameters.
	 *
	 * @return array|bool
	 */
	public static function get_loop_items( $atts, $query_id = null ) {
		return self::get_loop_items_with_options( $atts, $query_id, null );
	}

	/**
	 * Get a page count for head links without changing the render state.
	 *
	 * @internal
	 *
	 * @param array    $atts               loop attributes in the legacy format.
	 * @param int|null $query_id           id of the loop, or null for the legacy parameters.
	 * @param bool     $is_inserted_layout whether the loop comes from an inserted Saved Layout.
	 * @return int|null Page count, or null if it depends on rendering.
	 */
	public static function get_head_max_pages( $atts, $query_id, $is_inserted_layout ) {
		$cache_key = self::get_loop_items_cache_key( $atts, $query_id );

		if ( false !== $cache_key && isset( self::$loop_items_cache[ $cache_key ]['max_pages'] ) ) {
			return max( 1, (int) self::$loop_items_cache[ $cache_key ]['max_pages'] );
		}

		if ( $is_inserted_layout ) {
			$prefix = Visual_Portfolio_Request::get_query_var_name( '', $query_id );

			// Extensions can register the inserted loop's filters during block rendering.
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended
			foreach ( array_keys( $_GET ) as $name ) {
				if ( 0 === strpos( $name, $prefix ) && ! in_array( substr( $name, strlen( $prefix ) ), Visual_Portfolio_Request::LOOP_QUERY_VARS, true ) ) {
					return null;
				}
			}
		}

		$used_posts = Visual_Portfolio_Query::snapshot_used_posts();
		$cache      = self::$loop_items_cache;

		try {
			$options = self::get_loop_options( $atts );

			if ( ! $options || ( 'post-based' === $options['content_source'] && $options['posts_avoid_duplicate_posts'] ) ) {
				return null;
			}

			// Extensions can change max_pages when they filter the resolved items.
			if ( has_filter( 'vpf_loop_items' ) ) {
				$result = self::get_loop_items_with_options( $atts, $query_id, $options );

				return isset( $result['max_pages'] ) ? max( 1, (int) $result['max_pages'] ) : null;
			}

			do_action( 'vpf_before_loop_items', $options );
			$query = Visual_Portfolio_Query::resolve_query( $options, $query_id );
			do_action( 'vpf_after_loop_items', $options );

			return max( 1, (int) $query['found_pages'] );
		} finally {
			self::$loop_items_cache = $cache;
			Visual_Portfolio_Query::restore_used_posts( $used_posts );
		}
	}

	/**
	 * Resolve loop items using the options already checked by the item template.
	 *
	 * @internal
	 *
	 * @param array           $atts raw loop attributes used for the cache key.
	 * @param int|string|null $query_id id of the loop, or null for the legacy parameters.
	 * @param array|null      $options result of get_options() for these attributes, or null to resolve it.
	 * @return array|bool
	 */
	public static function get_loop_items_with_options( $atts, $query_id, $options ) {
		if ( ! is_array( $atts ) ) {
			return false;
		}

		$cache_key = self::get_loop_items_cache_key( $atts, $query_id );

		// Several blocks of one loop ask for the same items in a single request.
		if ( false !== $cache_key && isset( self::$loop_items_cache[ $cache_key ] ) ) {
			// `build_items()` records the posts it renders, and behind the memo
			// it does not run again. A caller that resolved the loop only to
			// measure it puts that record back, so the render that follows has
			// to re-establish it or a later gallery sees nothing to avoid.
			Visual_Portfolio_Query::record_used_posts( self::$loop_items_cache[ $cache_key ] );

			if ( ! self::$is_rendering_excerpt && isset( self::$loops_in_excerpts[ $cache_key ] ) ) {
				unset( self::$loops_in_excerpts[ $cache_key ] );

				foreach ( self::$loop_items_cache[ $cache_key ]['items'] as $k => $item ) {
					if ( empty( $item['post_id'] ) ) {
						continue;
					}

					self::$loop_items_cache[ $cache_key ]['items'][ $k ]['excerpt'] = self::get_item_excerpt( array_merge( $item, array( 'excerpt' => '' ) ) );
				}
			}

			return self::$loop_items_cache[ $cache_key ];
		}

		$options = self::get_loop_options( $atts, $options );

		if ( ! $options ) {
			return false;
		}

		/**
		 * Fires before the loop items are resolved.
		 *
		 * Per-render preparation, such as resetting cached social streams.
		 *
		 * @param array $options portfolio options.
		 */
		do_action( 'vpf_before_loop_items', $options );

		$query = Visual_Portfolio_Query::resolve_query( $options, $query_id );
		$items = self::build_items( self::default_item_args( $options ), $query['query_opts'], $options, $query['portfolio_query'], $query_id );

		/**
		 * Fires after the loop items are resolved.
		 *
		 * @param array $options portfolio options.
		 */
		do_action( 'vpf_after_loop_items', $options );

		// The legacy pipeline only fills the excerpt behind the `show_excerpt` skin
		// option, and skins do not exist here - every item gets one.
		$position = ( $query['start_page'] - 1 ) * max( 0, $query['per_page'] );
		foreach ( $items as $k => $item ) {
			++$position;
			$items[ $k ]['number']  = $item['number'] ?? $position;
			$items[ $k ]['excerpt'] = self::get_item_excerpt( $item );
		}

		/**
		 * Filters the resolved loop items.
		 *
		 * @param array $result  items, max_pages, found_items, per_page, start_page and options.
		 * @param array $options portfolio options.
		 */
		// The count the query really found, not the one floored to the page that
		// was asked for: a loop uses this to decide whether a requested page
		// exists, and answering `9` to `?vp-1-page=9` would make every page past
		// the end look like a page of the series.
		$result = apply_filters(
			'vpf_loop_items',
			array(
				'items'       => $items,
				'max_pages'   => max( 1, (int) $query['found_pages'] ),
				'found_items' => $query['found_items'],
				'per_page'    => $query['per_page'],
				'start_page'  => $query['start_page'],
				'options'     => $options,
			),
			$options
		);

		if ( false !== $cache_key ) {
			self::$loop_items_cache[ $cache_key ] = $result;

			if ( self::$is_rendering_excerpt ) {
				self::$loops_in_excerpts[ $cache_key ] = true;
			}
		}

		return $result;
	}

	/**
	 * Resolve the query options shared by the Gallery Loop and its head links.
	 *
	 * @param array      $atts    raw loop attributes.
	 * @param array|null $options prepared options, or null to resolve them.
	 * @return array|false
	 */
	private static function get_loop_options( $atts, $options = null ) {
		$options = $options ?? Visual_Portfolio_Query::get_options( $atts );

		// No source is the same answer as no options: there is nothing to resolve,
		// and every branch from here reads it.
		if ( empty( $options['content_source'] ) ) {
			return false;
		}

		// Loop galleries are always paged: without it `get_query_params()` does not
		// resolve `paged` and the images branch slices from a negative offset.
		if ( empty( $options['pagination'] ) ) {
			$options['pagination'] = 'paged';
		}

		// Tells the query filters a loop from a classic gallery, whose options
		// are otherwise the same.
		$options['is_loop'] = true;

		return $options;
	}

	/**
	 * Get post terms.
	 *
	 * @param WP_Query $portfolio_query - The WordPress Portfolio Query class.
	 * @param boolean  $active_item - Actime filter item.
	 * @return array
	 */
	public static function get_posts_terms( $portfolio_query, $active_item ) {
		/**
		 * TODO: make caching using set_transient function. Info here - https://wordpress.stackexchange.com/a/145960
		 */
		$term_ids        = array();
		$term_taxonomies = array();
		$terms           = array();
		$there_is_active = false;
		$term_counts     = array(); // Track actual counts from query results.

		// This hack exists because wp_reset_postdata() does not work in some situations.
		$old_post = isset( $GLOBALS['post'] ) ? $GLOBALS['post'] : null;

		while ( $portfolio_query->have_posts() ) {
			$portfolio_query->the_post();
			$current_post_id = get_the_ID();
			$all_taxonomies  = get_object_taxonomies( get_post() );

			foreach ( $all_taxonomies as $cat ) {
				// allow only specific taxonomies for filter.
				if ( ! self::allow_taxonomies_for_filter( $cat ) ) {
					continue;
				}

				// Retrieve terms.
				$category = get_the_terms( get_post(), $cat );
				if ( ! $category ) {
					continue;
				}

				// Prepare each terms array.
				foreach ( $category as $cat_item ) {
					if ( ! in_array( $cat_item->term_id, $term_ids, true ) ) {
						$term_ids[] = $cat_item->term_id;
					}
					if ( ! in_array( $cat_item->taxonomy, $term_taxonomies, true ) ) {
						$term_taxonomies[] = $cat_item->taxonomy;
					}
					// Count posts for this term based on actual query results.
					// Use post ID to avoid double-counting the same post for the same term.
					if ( ! isset( $term_counts[ $cat_item->term_id ] ) ) {
						$term_counts[ $cat_item->term_id ] = array();
					}
					if ( ! in_array( $current_post_id, $term_counts[ $cat_item->term_id ], true ) ) {
						$term_counts[ $cat_item->term_id ][] = $current_post_id;
					}
				}
			}
		}

		$portfolio_query->reset_postdata();

		// Sometimes, when we use WPBakery Page Builder, without this reset output is wrong.
		wp_reset_postdata();

		// stupid hack as wp_reset_postdata() function is not working in some situations...
        // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
		$GLOBALS['post'] = $old_post;

		// Get all available terms and then pick only needed by ID
		// we need this to support reordering plugins.
		$all_terms = get_terms(
			array(
				'taxonomy'   => $term_taxonomies,
				'hide_empty' => true,
			)
		);

		if ( isset( $all_terms ) && is_array( $all_terms ) ) {
			foreach ( $all_terms as $term ) {
				if ( in_array( $term->term_id, $term_ids, true ) ) {
					$unique_name = rawurlencode( $term->taxonomy . ':' ) . $term->slug;

					$url = Visual_Portfolio_Request::get_pagenum_link(
						array(
							'vp_filter' => $unique_name,
							'vp_page'   => 1,
						)
					);

					$is_active = rawurldecode( $unique_name ) === $active_item;

					$terms[ $unique_name ] = array(
						'filter'      => $term->slug,
						'label'       => Visual_Portfolio_Security::encode_brackets( $term->name ),
						'description' => $term->description,
						'count'       => isset( $term_counts[ $term->term_id ] ) ? count( $term_counts[ $term->term_id ] ) : 0,
						'taxonomy'    => $term->taxonomy,
						'id'          => $term->term_id,
						'parent'      => $term->parent,
						'active'      => $is_active,
						'url'         => $url,
						'class'       => 'vp-filter__item' . ( $is_active ? ' vp-filter__item-active' : '' ),
					);

					if ( $is_active ) {
						$there_is_active = true;
					}
				}
			}
		}

		return array(
			'terms'           => $terms,
			'there_is_active' => $there_is_active,
		);
	}

	/**
	 * Get images terms.
	 *
	 * @param array   $query_opts - Query array params.
	 * @param boolean $active_item - Active filter item.
	 * @return array
	 */
	public static function get_images_terms( $query_opts, $active_item ) {
		$terms           = array();
		$there_is_active = false;

		// Counts are keyed by the slug, not by the label: the filter query matches
		// on the slug, so several labels that slugify to one term ("Cats", "cats")
		// return the images of all of them and have to be counted as one term.
		// An image that carries two such labels is still one image, the same way
		// `get_posts_terms()` counts a post once per term.
		$categories_count = array();

		foreach ( $query_opts['images'] as $img ) {
			if ( ! isset( $img['categories'] ) || ! is_array( $img['categories'] ) ) {
				continue;
			}

			$counted_slugs = array();

			foreach ( $img['categories'] as $cat ) {
				$slug = Visual_Portfolio_Query::get_category_slug( $img, $cat );

				if ( isset( $counted_slugs[ $slug ] ) ) {
					continue;
				}

				$counted_slugs[ $slug ]    = true;
				$categories_count[ $slug ] = ( isset( $categories_count[ $slug ] ) ? $categories_count[ $slug ] : 0 ) + 1;
			}
		}

		foreach ( $query_opts['images'] as $img ) {
			if ( isset( $img['categories'] ) && is_array( $img['categories'] ) ) {
				foreach ( $img['categories'] as $cat ) {
					$slug = Visual_Portfolio_Query::get_category_slug( $img, $cat );
					$url  = Visual_Portfolio_Request::get_pagenum_link(
						array(
							'vp_filter' => rawurlencode( $slug ),
							'vp_page'   => 1,
						)
					);

					$is_active = Visual_Portfolio_Query::category_matches( $img, $cat, $active_item );

					// add in terms array.
					$terms[ $slug ] = array(
						'filter'      => $slug,
						'label'       => $cat,
						'description' => '',
						'count'       => isset( $categories_count[ $slug ] ) && $categories_count[ $slug ] ? $categories_count[ $slug ] : '',
						'taxonomy'    => 'category',
						'id'          => 0,
						'parent'      => 0,
						'active'      => $is_active,
						'url'         => $url,
						'class'       => 'vp-filter__item' . ( $is_active ? ' vp-filter__item-active' : '' ),
					);

					if ( $is_active ) {
						$there_is_active = true;
					}
				}
			}
		}

		return array(
			'terms'           => $terms,
			'there_is_active' => $there_is_active,
		);
	}

	/**
	 * Get item kind label for aria-label generation.
	 *
	 * @param array $args - item args.
	 *
	 * @return string
	 */
	private static function get_item_kind_label( $args ) {
		$format        = $args['format'] ?? '';
		$format_labels = array(
			'video'   => esc_html__( 'video', 'visual-portfolio' ),
			'audio'   => esc_html__( 'audio', 'visual-portfolio' ),
			'gallery' => esc_html__( 'gallery', 'visual-portfolio' ),
		);

		if ( isset( $format_labels[ $format ] ) ) {
			return $format_labels[ $format ];
		}

		$post_type = $args['post_type'] ?? '';

		if ( '' === $post_type && ! empty( $args['post_id'] ) ) {
			$post_type = get_post_type( intval( $args['post_id'] ) );
		}

		if ( $post_type ) {
			$post_type_labels = array(
				'post'    => esc_html__( 'Post', 'visual-portfolio' ),
				'page'    => esc_html__( 'Page', 'visual-portfolio' ),
				'product' => esc_html__( 'Product', 'visual-portfolio' ),
				'shop'    => esc_html__( 'Shop', 'visual-portfolio' ),
				'project' => esc_html__( 'Project', 'visual-portfolio' ),
				'work'    => esc_html__( 'Work', 'visual-portfolio' ),
			);

			if ( isset( $post_type_labels[ $post_type ] ) ) {
				return $post_type_labels[ $post_type ];
			}

			$post_type_fallback = ucwords( str_replace( array( '-', '_' ), ' ', $post_type ) );
			$post_type_fallback = wp_strip_all_tags( $post_type_fallback );

			if ( '' !== trim( $post_type_fallback ) ) {
				return $post_type_fallback;
			}
		}

		$content_source        = $args['vp_opts']['content_source'] ?? '';
		$content_source_labels = array(
			'images'        => esc_html__( 'image', 'visual-portfolio' ),
			'social-stream' => esc_html__( 'social post', 'visual-portfolio' ),
		);

		if ( isset( $content_source_labels[ $content_source ] ) ) {
			return $content_source_labels[ $content_source ];
		}

		return esc_html__( 'item', 'visual-portfolio' );
	}

	/**
	 * Get item aria-label.
	 *
	 * @param array $args - item args.
	 *
	 * @return string
	 */
	public static function get_item_aria_label( $args ) {
		$aria_label = wp_strip_all_tags( $args['aria_label'] ?? '' );

		if ( '' === trim( $aria_label ) ) {
			$aria_label = wp_strip_all_tags( $args['title'] ?? '' );
		}

		if ( '' !== trim( $aria_label ) ) {
			return $aria_label;
		}

		// translators: %s - item type label such as image, post type name, video, etc.
		$aria_label = sprintf( esc_html__( 'Open %s', 'visual-portfolio' ), self::get_item_kind_label( $args ) );

		/**
		 * Filters the generated aria-label for each item link.
		 *
		 * @param string $aria_label generated aria-label.
		 * @param array  $args       item args.
		 */
		return apply_filters( 'vpf_item_aria_label', $aria_label, $args );
	}

	/**
	 * Text without the comments that blocks are stored in. They hold the
	 * settings of a block, and a page shows only what the block renders.
	 *
	 * @param mixed $content Content of a post, or markup made from it.
	 * @return string
	 */
	public static function remove_block_comments( $content ) {
		return (string) preg_replace( '/<!--\s+\/?wp:.*?-->/s', '', (string) $content );
	}

	/**
	 * Build trimmed item excerpt for grid meta and lightbox sources.
	 * Independent of the Display Excerpt items-style toggle.
	 *
	 * @param array $args Item args.
	 * @return string
	 */
	public static function get_item_excerpt( $args ) {
		$words_count = isset( $args['opts']['excerpt_words_count'] ) ? (int) $args['opts']['excerpt_words_count'] : 15;

		if ( $words_count < 1 ) {
			$words_count = 15;
		}

		// Reuse already computed grid excerpt when present.
		if ( ! empty( $args['excerpt'] ) ) {
			return $args['excerpt'];
		}

		$post_id = isset( $args['post_id'] ) ? (int) $args['post_id'] : 0;

		if ( $post_id ) {
			// A post can hold the gallery that lists it. Shortcodes run in the
			// excerpts of a page, and are left out of the excerpts inside those,
			// also when a theme runs them in `get_the_excerpt()`.
			$is_nested = self::$is_rendering_excerpt;

			if ( $is_nested ) {
				add_filter( 'pre_do_shortcode_tag', '__return_empty_string', PHP_INT_MAX );
			}

			self::$is_rendering_excerpt = true;

			try {
				$raw = has_excerpt( $post_id ) ? get_the_excerpt( $post_id ) : ( $args['content'] ?? '' );

				return $raw ? wp_trim_words( do_shortcode( $raw ), $words_count, '...' ) : '';
			} finally {
				if ( $is_nested ) {
					remove_filter( 'pre_do_shortcode_tag', '__return_empty_string', PHP_INT_MAX );
				} else {
					self::$is_rendering_excerpt = false;
				}
			}
		}

		if ( ! empty( $args['content'] ) ) {
			return wp_trim_words( $args['content'], $words_count, '...' );
		}

		return '';
	}
}
