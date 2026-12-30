<?php
/**
 * Gallery options and the query they produce
 *
 * @package visual-portfolio/query
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// Slugify.
if ( ! class_exists( 'Cocur\Slugify\Slugify' ) ) {
	require_once visual_portfolio()->plugin_path . 'vendors/slugify/RuleProvider/RuleProviderInterface.php';
	require_once visual_portfolio()->plugin_path . 'vendors/slugify/RuleProvider/DefaultRuleProvider.php';
	require_once visual_portfolio()->plugin_path . 'vendors/slugify/SlugifyInterface.php';
	require_once visual_portfolio()->plugin_path . 'vendors/slugify/Slugify.php';
}

/**
 * Turns gallery options into query arguments, a query and a page count.
 */
class Visual_Portfolio_Query {
	/**
	 * Array with already used IDs on the page. Used for option 'Avoid Duplicates'
	 *
	 * @var array
	 */
	private static $used_posts = array();

	/**
	 * Check for main query to avoid duplication.
	 *
	 * @var bool
	 */
	private static $check_main_query = true;

	/**
	 * The post an editor preview runs for: its `id` and the `terms` it has there,
	 * saved or not. Null on a page, false in a preview with no post, such as a template.
	 *
	 * @var array|false|null
	 */
	private static $preview_post = null;

	/**
	 * Tell related galleries which post an editor preview runs for.
	 *
	 * @param array|false|null $post - see `$preview_post`.
	 */
	public static function set_preview_post( $post ) {
		self::$preview_post = $post;
	}

	/**
	 * Narrow a query to the posts that share a category with the one being viewed.
	 *
	 * Categories are the hierarchical taxonomies, `portfolio_category` for a project.
	 *
	 * @param array $query_opts - `WP_Query` arguments.
	 *
	 * @return array
	 */
	private static function relate_to_current( $query_opts ) {
		// A template has no post to relate to, so its preview keeps every post.
		if ( false === self::$preview_post ) {
			return $query_opts;
		}

		// WordPress adds sticky posts to a page of posts whatever their category.
		$query_opts['ignore_sticky_posts'] = true;

		$post_id = self::$preview_post ? self::$preview_post['id'] : ( is_singular() ? get_queried_object_id() : 0 );
		$related = array( 'relation' => 'OR' );

		foreach ( $post_id ? get_object_taxonomies( (string) get_post_type( $post_id ) ) : array() as $taxonomy ) {
			if ( ! is_taxonomy_hierarchical( $taxonomy ) ) {
				continue;
			}

			$terms = wp_get_object_terms( $post_id, $taxonomy, array( 'fields' => 'ids' ) );

			if ( isset( self::$preview_post['terms'][ $taxonomy ] ) ) {
				$terms = wp_parse_id_list( self::$preview_post['terms'][ $taxonomy ] );
			}

			if ( $terms && ! is_wp_error( $terms ) ) {
				$related[] = array(
					'taxonomy'         => $taxonomy,
					'field'            => 'term_id',
					'terms'            => $terms,
					'include_children' => false,
				);
			}
		}

		if ( 1 === count( $related ) ) {
			$query_opts['post__in'] = array( 0 );

			return $query_opts;
		}

        // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query
		$query_opts['tax_query']    = array_merge(
			array( 'relation' => 'AND' ),
			isset( $query_opts['tax_query'] ) ? array( $query_opts['tax_query'] ) : array(),
			array( $related )
		);
		$query_opts['post__not_in'] = array_merge( (array) ( $query_opts['post__not_in'] ?? array() ), array( $post_id ) );
		return $query_opts;
	}

	/**
	 * Get all available options of post.
	 *
	 * @param array $atts options for portfolio list to print.
	 * @return array
	 */
	public static function get_options( $atts = array() ) {
		$id       = isset( $atts['id'] ) ? $atts['id'] : false;
		$block_id = isset( $atts['block_id'] ) ? $atts['block_id'] : false;

		// An attribute of a block can hold a value of any type.
		if ( ( ! $id && ! $block_id ) || ! is_scalar( $id ) || ! is_scalar( $block_id ) ) {
			return false;
		}

		$result = array();

		$registered = Visual_Portfolio_Controls::get_registered_array();

		// Get default or saved layout options.
		foreach ( $registered as $item ) {
			if ( isset( $atts[ $item['name'] ] ) ) {
				$result[ $item['name'] ] = $atts[ $item['name'] ];
			} else {
				$result[ $item['name'] ] = Visual_Portfolio_Controls::get_registered_value( $item['name'], $block_id ? false : $id );
			}
		}

		// Options a loop block carries that no legacy control registers. The
		// loop above keeps registered controls only, so these would never
		// reach the query. A name a control does register is already resolved
		// above and is left alone.
		foreach ( array_keys( Visual_Portfolio_Security::get_loop_only_options() ) as $name ) {
			if ( isset( $atts[ $name ] ) && ! array_key_exists( $name, $result ) ) {
				$result[ $name ] = $atts[ $name ];
			}
		}

		if ( ! isset( $result['id'] ) ) {
			$result['id'] = $block_id ? $block_id : $id;
		}

		// filter.
		$result = Visual_Portfolio_Security::sanitize_attributes( apply_filters( 'vpf_get_options', $result, $atts ) );

		return $result;
	}

	/**
	 * Resolve the query for the given options.
	 *
	 * Pure code motion out of `get_output_config()`, so the native Gallery Loop
	 * blocks resolve their query through exactly the same path as the legacy
	 * gallery - including the `vpf_custom_query_result` extension point.
	 *
	 * @param array           $options portfolio options.
	 * @param int|string|null $query_id id of the loop the query belongs to, or null for the legacy parameters.
	 *
	 * @return array {
	 *     @type array       $query_opts      Query options.
	 *     @type object|null $portfolio_query Query object, null for images and social sources.
	 *     @type int         $max_pages       Total pages count, one for an empty gallery.
	 *     @type int         $found_pages     Pages the query really found.
	 *     @type int|null    $found_items     Items the query matched on all pages, null where the source does not say.
	 *     @type int         $per_page        Items per page, zero or less for all of them.
	 *     @type int         $start_page      Currently requested page.
	 *     @type string|bool $next_page_url   URL of the next page, false when there is none.
	 * }
	 */
	public static function resolve_query( $options, $query_id = null ) {
		$start_page = Visual_Portfolio_Request::get_current_page_number( $query_id );
		$is_images  = 'images' === $options['content_source'];
		$is_social  = 'social-stream' === $options['content_source'];

		// Get query params.
		$query_opts = self::get_query_params( $options, false, $options['id'], $query_id );

		/**
		 * Filter to provide a custom query result object for non-standard content sources.
		 * Return a query-like object with have_posts(), the_post(), reset_postdata() methods
		 * and max_num_pages property, or false to use default WP_Query.
		 *
		 * @param bool|object $custom_query Custom query object or false.
		 * @param array       $query_opts   Query options.
		 * @param array       $options      Portfolio options.
		 */
		$custom_query = apply_filters( 'vpf_custom_query_result', false, $query_opts, $options );

		$portfolio_query = null;

		// What the query really found. A request naming a page past the end must
		// not be answered with that page: a loop asks this to decide whether the
		// page exists at all, and the head links and the numbered pagination are
		// built from the answer.
		$found_pages = 0;

		// How many items the query matched over all its pages, or null where
		// the source does not say.
		$found_items = null;
		$per_page    = (int) ( $query_opts['posts_per_page'] ?? ( $options['items_count'] ?? 0 ) );

		if ( $is_images || $is_social ) {
			if ( isset( $query_opts['max_num_pages'] ) ) {
				$found_pages = (int) $query_opts['max_num_pages'];
			}

			if ( isset( $query_opts['found_posts'] ) ) {
				$found_items = (int) $query_opts['found_posts'];
			}
		} elseif ( $custom_query ) {
			// Use custom query object provided by extensions.
			$portfolio_query = $custom_query;
			$found_pages     = (int) $portfolio_query->max_num_pages;

			if ( isset( $portfolio_query->found_posts ) ) {
				$found_items = (int) $portfolio_query->found_posts;
			}
		} elseif ( ! empty( $options['is_loop'] ) && 'taxonomies' === $options['content_source'] ) {
			// No extension answers for the source, and the query below would
			// list Portfolio posts in its place. A loop shows its No Results.
			$found_items = 0;
		} else {
			// get Post List.
			$portfolio_query = new WP_Query( $query_opts );

			$found_pages = (int) $portfolio_query->max_num_pages;
			$found_items = (int) $portfolio_query->found_posts;

			// `max_num_pages` counts every post the query matched, and an
			// offset is not part of that count, so a gallery that skips the
			// first few would advertise pages past the end of its own results.
			//
			// Only the offset the gallery itself applied may be subtracted.
			// `posts_offset` is stored for every post-based gallery but reaches
			// `WP_Query` for a post-type source alone, shifted by a page for
			// every page shown; a custom query or a `vpf_extend_query_args`
			// callback can put an unrelated offset there, and subtracting the
			// stored one would cost the gallery pages its results really have.
			$per_page     = isset( $query_opts['posts_per_page'] ) ? (int) $query_opts['posts_per_page'] : 0;
			$paged        = isset( $query_opts['paged'] ) ? (int) $query_opts['paged'] : 0;
			$posts_offset = max( 0, (int) ( $options['posts_offset'] ?? 0 ) );
			$own_offset   = $posts_offset + ( $paged - 1 ) * $per_page;
			$offset       = isset( $query_opts['offset'] ) && (int) $query_opts['offset'] === $own_offset ? $posts_offset : 0;

			if ( $offset && $per_page > 0 ) {
				$reachable   = (int) ceil( max( 0, (int) $portfolio_query->found_posts - $offset ) / $per_page );
				$found_pages = min( $found_pages, $reachable );
				$found_items = max( 0, $found_items - $offset );
			}
		}

		// A ceiling the gallery is not allowed to pass, whatever the query found.
		// Zero lifts it, the way the core Query block reads the same setting.
		$max_pages_limit = isset( $options['max_pages'] ) ? max( 0, (int) $options['max_pages'] ) : 0;

		if ( $max_pages_limit ) {
			$found_pages = min( $found_pages, $max_pages_limit );

			if ( null !== $found_items && $per_page > 0 ) {
				$found_items = min( $found_items, $max_pages_limit * $per_page );
			}
		}

		$next_page_url = $found_pages > $start_page ? Visual_Portfolio_Request::get_pagenum_link(
			array(
				'vp_page' => $start_page + 1,
			),
			$query_id
		) : false;

		return array(
			'query_opts'      => $query_opts,
			'portfolio_query' => $portfolio_query,
			'max_pages'       => max( 1, $found_pages ),
			'found_pages'     => $found_pages,
			'found_items'     => $found_items,
			'per_page'        => $per_page,
			'start_page'      => $start_page,
			'next_page_url'   => $next_page_url,
		);
	}

	/**
	 * Calculate how many pages the given query produces.
	 *
	 * The active filter is taken from the request by `get_query_params()`, so
	 * the result already accounts for `?vp_filter` - or for the filter of the
	 * given loop.
	 *
	 * @param array           $options - block options in the legacy format.
	 * @param int|string|null $query_id - id of the loop asking, or null for the legacy parameters.
	 *
	 * @return int
	 */
	public static function calculate_max_pages( $options, $query_id = null ) {
		$options = Visual_Portfolio_Security::validate_calculate_max_pages_params( $options );

		$content_source = $options['content_source'] ?? '';

		// `get_query_params()` expects a populated set of options, and there is
		// nothing to count without a source anyway.
		if ( ! $content_source ) {
			return 1;
		}

		$items_count = (int) ( $options['items_count'] ?? 0 );

		// A count of `0` divides by zero further down. A negative count means
		// "all items" and is handled by `get_query_params()`.
		if ( 0 === $items_count ) {
			$items_count = 6;
		}

		$options['items_count'] = $items_count;
		$options['is_loop']     = true;

		$query_opts = self::get_query_params( $options, false, false, $query_id );

		if ( isset( $query_opts['max_num_pages'] ) ) {
			return max( 1, (int) $query_opts['max_num_pages'] );
		}

		// Branch order mirrors `resolve_query()` on purpose: the count and the
		// items have to agree about which query answers for this source.
		if ( 'images' === $content_source || 'social-stream' === $content_source ) {
			$images_count = count( $query_opts['images'] ?? array() );

			return max( 1, (int) ceil( $images_count / $items_count ) );
		}

		/**
		 * Sources that answer with their own query object resolve through this
		 * filter in `resolve_query()`, so the page count has to ask it too -
		 * otherwise such a loop reports a single page to the pagination blocks
		 * and visitors never get past page one.
		 *
		 * @see Visual_Portfolio_Query::resolve_query() for the filter contract.
		 */
		$custom_query = apply_filters( 'vpf_custom_query_result', false, $query_opts, $options );

		if ( $custom_query ) {
			return isset( $custom_query->max_num_pages ) ? max( 1, (int) $custom_query->max_num_pages ) : 1;
		}

		// Nothing answered for the source, see `resolve_query()`.
		if ( 'taxonomies' === $content_source ) {
			return 1;
		}

		// Everything left over is a `WP_Query`, which is what `resolve_query()`
		// does with it too. A source that widens the query through
		// `vpf_extend_query_args` rather than replacing the object used to fall
		// past here and report one page while rendering several.
		$query     = new WP_Query( $query_opts );
		$max_pages = $query->max_num_pages ? $query->max_num_pages : ceil( $query->found_posts / $items_count );

		return max( 1, (int) $max_pages );
	}

	/**
	 * Sort associative array by custom field.
	 *
	 * @param array  $data - Sortable array.
	 * @param string $field - Array field by which sorting will take place.
	 * @param string $order - Sorting order (asc and desc).
	 * @return array
	 */
	public static function sort_array_by_field( $data, $field, $order = 'desc' ) {
		if ( ! is_array( $data ) ) {
			return array();
		}
		$array_with_empty_fields     = array();
		$array_with_not_empty_fields = array();

		/**
		 * We add a service key to the properties of array elements to sort fields of equal value by keys.
		 * This is only necessary when sorting in descending order.
		 */
		if ( 'desc' === $order ) {
			foreach ( $data as $key => &$element ) {
				$element['__VP_SORT_ID__'] = $key;
			}
		}

		/**
		 * In some cases,
		 * The function may sort elements with the same values ​​differently in php 7 and php 8.
		 * This is due to the following change in how the usort function works.
		 * If two members compare as equal, they retain their original order.
		 * Prior to PHP 8.0.0, their relative order in the sorted array was undefined.
		 */
		usort(
			$data,
			function ( $a, $b ) use ( $field, $order ) {
				// Primary comparison by field values.
				if ( isset( $a[ $field ] ) && isset( $b[ $field ] ) ) {
					$comparsion = 'asc' === $order ? strcmp( $a[ $field ], $b[ $field ] ) : strcmp( $b[ $field ], $a[ $field ] );

					if ( 0 !== $comparsion ) {
						return $comparsion;
					}
				}

				// Secondary comparison by keys when values are equal.
				if ( 'desc' === $order ) {
					return strcmp( $b['__VP_SORT_ID__'], $a['__VP_SORT_ID__'] );
				}

				return 0;
			}
		);

		// Clearing the array of service keys.
		if ( 'desc' === $order ) {
			foreach ( $data as $key => &$element ) {
				unset( $element['__VP_SORT_ID__'] );
			}
		}

		foreach ( $data as $item ) {
			if ( empty( $item[ $field ] ) ) {
				$array_with_empty_fields[] = $item;
			} else {
				$array_with_not_empty_fields[] = $item;
			}
		}

		$data = array_merge( $array_with_not_empty_fields, $array_with_empty_fields );

		return $data;
	}

	/**
	 * Fill images with the data stored on their attachment posts.
	 *
	 * @param array $images images list.
	 * @param array $options portfolio options.
	 *
	 * @return array
	 */
	private static function prepare_images_data( $images, $options ) {
		if ( empty( $images ) ) {
			return $images;
		}

		$title_source       = $options['images_titles_source'] ?? 'custom';
		$description_source = $options['images_descriptions_source'] ?? 'custom';
		$order_by           = $options['images_order_by'] ?? 'default';

		// Attachment meta is read below only for these sources and orders,
		// so the rest of the galleries don't pay for the meta cache.
		$with_meta = 'none' !== $title_source ||
			'none' !== $description_source ||
			in_array( $order_by, array( 'image_title', 'image_caption', 'image_alt', 'image_description' ), true );

		// An image inserted from a URL has no attachment to read.
		$images_ids = array_filter( array_map( 'intval', array_column( $images, 'id' ) ) );

		// An empty `post__in` would find every attachment of the site.
		if ( empty( $images_ids ) ) {
			return $images;
		}

		// Find all used attachments.
		$all_attachments = get_posts(
			array(
				'post_type'              => 'attachment',
				'posts_per_page'         => -1,
				'paged'                  => -1,
				'post__in'               => $images_ids,
				'update_post_meta_cache' => $with_meta,
				'update_post_term_cache' => false,
			)
		);

		$all_attachments = array_column( $all_attachments, null, 'ID' );

		// prepare titles and descriptions.
		foreach ( $images as $k => $img ) {
			$attachment = $all_attachments[ (int) ( $img['id'] ?? 0 ) ] ?? false;

			// Nothing to take the data from once the attachment is deleted.
			if ( ! $attachment ) {
				continue;
			}

			$has_custom_alt = array_key_exists( 'alt', $img );
			$item_alt       = $has_custom_alt ? (string) $img['alt'] : '';
			$img_meta       = array(
				'title'       => '',
				'description' => '',
				'caption'     => '',
				'alt'         => '',
				'none'        => '',
			);

			// get image meta if needed.
			if ( $with_meta ) {
				$img_meta['title']       = $attachment->post_title;
				$img_meta['description'] = $attachment->post_content;
				$img_meta['caption']     = wp_get_attachment_caption( $attachment->ID );
				$img_meta['alt']         = get_post_meta( $attachment->ID, '_wp_attachment_image_alt', true );
			}

			if ( $has_custom_alt && '' !== trim( $item_alt ) ) {
				$img_meta['alt'] = $item_alt;
			}

			// title.
			if ( 'custom' !== $title_source ) {
				$images[ $k ]['title'] = $img_meta[ $title_source ] ?? '';
			}

			// image title.
			$images[ $k ]['image_title'] = $img_meta['title'];

			// description.
			if ( 'custom' !== $description_source ) {
				$images[ $k ]['description'] = $img_meta[ $description_source ] ?? '';
			}

			// image description.
			$images[ $k ]['image_description'] = $img_meta['description'];

			// image caption.
			$images[ $k ]['image_caption'] = $img_meta['caption'];

			// image alt.
			$images[ $k ]['image_alt'] = $img_meta['alt'];

			// add published date.
			$images[ $k ]['published_time'] = get_the_date( 'Y-m-d H:i:s', $attachment );
		}

		return $images;
	}

	/**
	 * Get query params array.
	 *
	 * @param array           $options portfolio options.
	 * @param bool            $for_filter prevent retrieving GET variable if used for filter.
	 * @param int|false       $layout_id portfolio layout id.
	 * @param int|string|null $query_id id of the loop the query belongs to, or null for the legacy parameters.
	 *
	 * @return array
	 */
	public static function get_query_params( $options, $for_filter = false, $layout_id = false, $query_id = null ) {
		// Handed over rather than applied, see `supports_loop_search()`. A filter
		// list asks for it too: its terms follow the searched items.
		$search = Visual_Portfolio_Request::get_current_search( $options, $query_id );

		if ( '' !== $search ) {
			$options['loop_search'] = $search;
		}

		// Read from the parameter of the gallery that asks, `vp_sort` for a
		// classic one and `vp-{id}-sort` for a loop. Handed over for the
		// sources that sort in their own query.
		$active_sort = Visual_Portfolio_Request::get_current_sort( $query_id );

		if ( '' !== $active_sort ) {
			$options['active_sort'] = $active_sort;
		}

		$options['loop_query_id'] = Visual_Portfolio_Request::sanitize_query_id( $query_id );

		// Taken before the filter below, which may leave out images: a category
		// keeps one slug however the gallery is narrowed.
		if ( 'images' === $options['content_source'] && isset( $options['images'] ) && is_array( $options['images'] ) ) {
			$category_slugs = self::get_category_slugs( $options['images'] );

			foreach ( $options['images'] as $k => $img ) {
				if ( isset( $img['categories'] ) && is_array( $img['categories'] ) ) {
					$options['images'][ $k ]['category_slugs'] = array_intersect_key( $category_slugs, array_flip( $img['categories'] ) );
				}
			}
		}

		$options    = apply_filters( 'vpf_extend_options_before_query_args', $options, $layout_id );
		$query_opts = array();
		$is_images  = 'images' === $options['content_source'];

		// The state this query is narrowed by. A filter list asks for the
		// unnarrowed query, so it never reads the active filter.
		$active_filter = $for_filter ? false : Visual_Portfolio_Request::get_filter_active_item( $query_opts, $query_id );

		$paged = 0;
		if ( isset( $options['pagination'] ) && $options['pagination'] ) {
			$paged = Visual_Portfolio_Request::get_current_page_number( $query_id );
		}
		$count = isset( $options['items_count'] ) ? intval( $options['items_count'] ) : 6;

		if ( $is_images ) {
			$query_opts['images'] = array();

			if ( ! isset( $options['images'] ) || ! is_array( $options['images'] ) ) {
				$options['images'] = array();
			}

			// Keep the source position even when filtering or sorting repeated photos.
			$position = 0;
			foreach ( $options['images'] as $k => $img ) {
				// A stored entry that is not an array cannot be a picture.
				if ( ! is_array( $img ) ) {
					unset( $options['images'][ $k ] );
					continue;
				}

				$options['images'][ $k ]['number'] = ++$position;
				$options['images'][ $k ]['uid']    = hash( 'crc32b', 'image-' . $k . ( $img['id'] ?? '' ) );
			}

			if ( $count < 0 ) {
				$count = 99999;
			} elseif ( 0 === $count ) {
				$count = 6;
			}

			// Load certain taxonomies.
			$images = array();

			if ( false !== $active_filter ) {
				$category = $active_filter;

				foreach ( $options['images'] as $img ) {
					if ( isset( $img['categories'] ) && is_array( $img['categories'] ) ) {
						foreach ( $img['categories'] as $cat ) {
							if ( self::category_matches( $img, $cat, $category ) ) {
								$images[] = $img;
								break;
							}
						}
					}
				}
			} else {
				// The pages below are filled by the place of an image.
				$images = array_values( $options['images'] );
			}

			// order.
			$custom_order           = false;
			$custom_order_direction = $options['images_order_direction'];

			if ( isset( $options['images_order_by'] ) ) {
				$custom_order = $options['images_order_by'];
			}

			// custom sorting.
			switch ( $active_sort ) {
				case 'title':
				case 'date':
					$custom_order           = $active_sort;
					$custom_order_direction = 'asc';
					break;
				case 'title_desc':
					$custom_order           = 'title';
					$custom_order_direction = 'desc';
					break;
				case 'date_desc':
					$custom_order           = 'date';
					$custom_order_direction = 'desc';
					break;
			}

			// Sorting reads the image data from the attachment posts, so the whole
			// gallery has to be loaded before the page can be picked. Manual and
			// random orders, and the ones sorting by the values stored in the block,
			// are known upfront — those load the current page only, after the slicing.
			$order_from_attachments = $custom_order &&
				! in_array( $custom_order, array( 'default', 'rand' ), true ) &&
				! ( 'title' === $custom_order && 'custom' === ( $options['images_titles_source'] ?? 'custom' ) ) &&
				! ( 'description' === $custom_order && 'custom' === ( $options['images_descriptions_source'] ?? 'custom' ) );

			if ( $order_from_attachments ) {
				$images = self::prepare_images_data( $images, $options );
			}

			if ( $custom_order && ! empty( $images ) ) {
				switch ( $custom_order ) {
					case 'date':
					case 'title':
					case 'description':
					case 'image_title':
					case 'image_caption':
					case 'image_alt':
					case 'image_description':
						if ( 'date' === $custom_order ) {
							$custom_order = 'published_time';
						}

						/**
						 * We've reworked this code to work correctly with empty sortable values.
						 * Now images with filled values ​​will be sorted first.
						 * And empty images will be inserted later at the very end of the array.
						 */
						$images = self::sort_array_by_field( $images, $custom_order, $custom_order_direction );
						break;
					case 'rand':
						// We don't need to randomize order for filter,
						// because filter list will be always changed once AJAX loaded.
						if ( ! $for_filter ) {
                            // phpcs:ignore WordPress.WP.AlternativeFunctions.rand_seeding_mt_srand
							mt_srand( Visual_Portfolio_Request::get_random_seed() );
							for ( $i = count( $images ) - 1; $i > 0; $i-- ) {
                                // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.rand_mt_rand
								$j            = @mt_rand( 0, $i );
								$tmp          = $images[ $i ];
								$images[ $i ] = $images[ $j ];
								$images[ $j ] = $tmp;
							}
						}

						break;
				}

				if (
					'desc' === $custom_order_direction &&
					(
						'rand' === $custom_order ||
						'default' === $custom_order
					)
				) {
					$images = array_reverse( $images );
				}
			}

			// pages count.
			if ( ! empty( $images ) ) {
				$query_opts['max_num_pages'] = ceil( count( $images ) / $count );
			} else {
				$query_opts['max_num_pages'] = 0;
			}

			// Named as `WP_Query` names it, for the count a loop shows.
			$query_opts['found_posts'] = count( $images );

			$start_from_item = ( $paged - 1 ) * $count;
			$end_on_item     = $start_from_item + $count;

			if ( $for_filter ) {
				$start_from_item = 0;
				$end_on_item     = 99999;
			}

			// get images for current page only.
			foreach ( (array) $images as $k => $img ) {
				$i = $k + 1;
				if ( $i > $start_from_item && $i <= $end_on_item ) {
					$query_opts['images'][] = $img;
				}
			}

			// The filter list is built from the categories stored in the block, so
			// it never reads the attachment data — and `$for_filter` keeps every
			// image in the slice, which would load the whole gallery for nothing.
			if ( ! $order_from_attachments && ! $for_filter ) {
				$query_opts['images'] = self::prepare_images_data( $query_opts['images'], $options );
			}
		} else {
			$query_opts = array(
				'posts_per_page' => $count,
				'paged'          => $paged,
				'orderby'        => 'post_date',
				'order'          => 'DESC',
				'post_type'      => 'portfolio',
			);

			// Get all available categories for filter.
			if ( $for_filter ) {
				$query_opts['posts_per_page'] = -1;
				$query_opts['paged']          = -1;
			}

			// Post based.
			if ( 'post-based' === $options['content_source'] ) {
				// Exclude IDs.
				if ( ! empty( $options['posts_excluded_ids'] ) ) {
					$query_opts['post__not_in'] = $options['posts_excluded_ids'];
				}

				// Order By.
				switch ( $options['posts_order_by'] ) {
					case 'title':
						$query_opts['orderby'] = 'title';
						break;

					case 'id':
						$query_opts['orderby'] = 'ID';
						break;

					case 'post__in':
						$query_opts['orderby'] = 'post__in';
						break;

					case 'menu_order':
						// We should order by `menu_order` and as fallback order by `post_date`.
						$query_opts['orderby'] = array(
							'menu_order' => $options['posts_order_direction'],
							'post_date'  => 'desc',
						);
						break;

					case 'comment_count':
						$query_opts['orderby'] = 'comment_count';
						break;

					case 'modified':
						$query_opts['orderby'] = 'modified';
						break;

					case 'rand':
						// Update ORDER BY clause to use vpf_random_seed.
						$query_opts['orderby'] = 'RAND(' . Visual_Portfolio_Request::get_random_seed() . ')';
						break;

					default:
						$query_opts['orderby'] = 'post_date';
						break;
				}

				// Order.
				$query_opts['order'] = $options['posts_order_direction'];

				if ( 'ids' === $options['posts_source'] ) { // IDs.
					$query_opts['post_type']    = 'any';
					$query_opts['post__not_in'] = array();

					// A selection of nothing shows nothing: `WP_Query` reads an
					// empty `post__in` as no limit, which listed the whole site.
					$query_opts['post__in'] = ! empty( $options['posts_ids'] ) ? $options['posts_ids'] : array( 0 );

					// Ignore sticky posts by default for manual selection.
					$query_opts['ignore_sticky_posts'] = true;
				} elseif ( 'custom_query' === $options['posts_source'] ) { // Custom Query.
					$query_opts['post_type'] = 'any';

					$tmp_arr = array();
					parse_str( html_entity_decode( $options['posts_custom_query'] ), $tmp_arr );
					$query_opts = array_merge( $query_opts, $tmp_arr );
				} elseif ( 'current_query' === $options['posts_source'] ) {
					global $wp_query;

					if ( $wp_query && isset( $wp_query->query_vars ) && is_array( $wp_query->query_vars ) ) {
						$query_vars = $wp_query->query_vars;

						// Unset `offset` because if is set, $wp_query overrides/ignores the paged parameter and breaks pagination.
						if ( isset( $query_vars['offset'] ) ) {
							unset( $query_vars['offset'] );
						}

						// Add post type.
						if ( empty( $query_vars['post_type'] ) && is_singular() ) {
							$query_vars['post_type'] = get_post_type( get_the_ID() );
						}

						// Add pagination paged value.
						if ( $query_opts['paged'] && ( ! isset( $query_vars['paged'] ) || ! $query_vars['paged'] ) ) {
							$query_vars['paged'] = $query_opts['paged'];
						}

						$query_opts = $query_vars;
					}
				} else {
					$query_opts['post_type'] = $options['posts_source'];

					// Post Types Set.
					if ( 'post_types_set' === $options['posts_source'] ) {
						$query_opts['post_type'] = (array) $options['post_types_set'];
					}

					// Taxonomies.
					if ( ! empty( $options['posts_taxonomies'] ) && ! isset( $query_opts['tax_query'] ) ) {
						$type_taxonomies = get_object_taxonomies( is_array( $query_opts['post_type'] ) ? $query_opts['post_type'] : array( $query_opts['post_type'] ) );

                        // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query
						$query_opts['tax_query'] = array(
							// We save strings like 'or', 'and'
							// but to use it we need these strings in uppercase.
							'relation' => strtoupper( $options['posts_taxonomies_relation'] ),
						);

						// We need this empty array, because when taxonomy selected,
						// and posts don't have this taxonomy, we will see all available posts.
						// Related topic: https://wordpress.org/support/topic/exclude-certain-category-from-filter/.
						if ( 'OR' === $query_opts['tax_query']['relation'] ) {
							$query_opts['tax_query'][] = array();
						}

						foreach ( $options['posts_taxonomies'] as $taxonomy ) {
							// The selected term alone, not every term of the post
							// type's taxonomies, which a site with thousands of
							// tags pays for on every render.
							$term          = get_term( (int) $taxonomy );
							$taxonomy_name = $term instanceof WP_Term && ( empty( $type_taxonomies ) || in_array( $term->taxonomy, $type_taxonomies, true ) ) ? $term->taxonomy : null;

							if ( $taxonomy_name ) {
								$query_opts['tax_query'][] = array(
									'taxonomy' => $taxonomy_name,
									'field'    => 'id',
									'terms'    => $taxonomy,
								);
							}
						}
					}

					// Offset.
					if ( isset( $options['posts_offset'] ) && $options['posts_offset'] ) {
						$query_opts['offset'] = $options['posts_offset'] + ( $paged - 1 ) * $count;
					}

					// Excluded terms and formats, joined to the taxonomies above
					// by AND, the way the core Query block joins them.
					$narrow_tax_query = array();

					if ( ! empty( $options['posts_excluded_taxonomies'] ) ) {
						$excluded = array();

						foreach ( (array) $options['posts_excluded_taxonomies'] as $term_id ) {
							$term = get_term( (int) $term_id );

							if ( $term instanceof WP_Term ) {
								$excluded[ $term->taxonomy ][] = $term->term_id;
							}
						}

						foreach ( $excluded as $taxonomy_name => $term_ids ) {
							$narrow_tax_query[] = array(
								'taxonomy' => $taxonomy_name,
								'field'    => 'term_id',
								'terms'    => $term_ids,
								'operator' => 'NOT IN',
							);
						}
					}

					// Only where a queried post type has formats: a set that lost
					// them keeps the saved choice without narrowing to nothing.
					$queried_types = 'post_types_set' === $options['posts_source'] ? (array) ( $options['post_types_set'] ?? array() ) : array( $options['posts_source'] );
					$has_formats   = false;

					foreach ( $queried_types as $format_type ) {
						$has_formats = $has_formats || post_type_supports( $format_type, 'post-formats' );
					}

					if ( $has_formats && ! empty( $options['posts_formats'] ) ) {
						$formats       = array_intersect( (array) $options['posts_formats'], get_post_format_slugs() );
						$formats_query = array( 'relation' => 'OR' );

						// `standard` is stored as no format at all.
						if ( in_array( 'standard', $formats, true ) ) {
							$formats_query[] = array(
								'taxonomy' => 'post_format',
								'operator' => 'NOT EXISTS',
							);
						}

						$formats = array_diff( $formats, array( 'standard' ) );

						if ( ! empty( $formats ) ) {
							$formats_query[] = array(
								'taxonomy' => 'post_format',
								'field'    => 'slug',
								'terms'    => array_values(
									array_map(
										function ( $format ) {
											return 'post-format-' . $format;
										},
										$formats
									)
								),
							);
						}

						if ( 1 < count( $formats_query ) ) {
							$narrow_tax_query[] = $formats_query;
						}
					}

					if ( ! empty( $narrow_tax_query ) ) {
                        // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query
						$query_opts['tax_query'] = array_merge(
							array( 'relation' => 'AND' ),
							isset( $query_opts['tax_query'] ) ? array( $query_opts['tax_query'] ) : array(),
							$narrow_tax_query
						);
					}

					// WordPress pins only posts, so a source without them has
					// no sticky choice. Include, the default, is no key.
					if ( in_array( 'post', $queried_types, true ) && ! empty( $options['posts_sticky'] ) ) {
						$sticky = array_map( 'absint', (array) get_option( 'sticky_posts' ) );

						switch ( $options['posts_sticky'] ) {
							case 'ignore':
								$query_opts['ignore_sticky_posts'] = true;
								break;

							case 'exclude':
								$query_opts['post__not_in'] = array_merge( (array) ( $query_opts['post__not_in'] ?? array() ), $sticky );
								break;

							case 'only':
								// An empty `post__in` finds every post.
								$query_opts['post__in']            = empty( $sticky ) ? array( 0 ) : $sticky;
								$query_opts['ignore_sticky_posts'] = true;
								break;
						}
					}

					if ( ! empty( $options['posts_related_to_current'] ) ) {
						$query_opts = self::relate_to_current( $query_opts );
					}
				}

				// Every posts source, as Pro applied it before the setting came
				// here: a classic gallery may narrow a manual selection or a
				// custom query by author. The loop offers it where core does.
				if ( ! empty( $options['posts_authors'] ) ) {
					$query_opts['author__in'] = array_map( 'intval', (array) $options['posts_authors'] );
				}

				// Narrow the query the way the Filters panel asks.
				if ( ! empty( $options['posts_keyword'] ) ) {
					$query_opts['s'] = (string) $options['posts_keyword'];
				}

				// The post being viewed has no business appearing in a gallery
				// on its own page. Unlike "avoid duplicates", which is about
				// several galleries sharing a page, this is about one post
				// listing itself.
				if ( ! $for_filter && ! empty( $options['posts_exclude_current'] ) && is_singular() ) {
					$current                    = get_queried_object_id();
					$not_current                = (array) ( isset( $query_opts['post__not_in'] ) ? $query_opts['post__not_in'] : array() );
					$query_opts['post__not_in'] = array_merge( $not_current, array( $current ) );
				}

				// Avoid duplicates.
				// We should prevent this when using filter, since all current posts will be excluded
				// from the filter query and we may not see all filter buttons.
				if ( ! $for_filter && $options['posts_avoid_duplicate_posts'] ) {
					$used = self::get_all_used_posts();

					// The page's own list is what puts the post being viewed on
					// that list, and on a single post it is the only thing on
					// it. A loop offers "Exclude the current post" as its own
					// switch, so this one never does that job for it - and the
					// post comes back off here rather than by skipping the
					// list, which would only hold while nothing else had read
					// it first. A legacy gallery has no such switch and keeps
					// the behaviour it always had.
					if (
						array_key_exists( 'posts_exclude_current', $options ) &&
						empty( $options['posts_exclude_current'] ) &&
						is_singular()
					) {
						$used = array_diff( $used, array( get_queried_object_id() ) );
					}

					$not_id                     = (array) ( isset( $query_opts['post__not_in'] ) ? $query_opts['post__not_in'] : array() );
					$query_opts['post__not_in'] = array_merge( $not_id, $used );
				}

				// WordPress reads `post__not_in` only without a `post__in`, so a
				// list of posts, a manual selection or the sticky posts, drops
				// the excluded ones itself. A list left empty stays empty rather
				// than finding every post. An empty `post__in`, which the main
				// query hands a current query, lists nothing to narrow.
				if ( ! empty( $query_opts['post__in'] ) ) {
					$query_opts['post__in'] = array_values( array_diff( (array) $query_opts['post__in'], (array) ( $query_opts['post__not_in'] ?? array() ) ) );

					if ( empty( $query_opts['post__in'] ) ) {
						$query_opts['post__in'] = array( 0 );
					}
				}
			}

			// Custom sorting.
			$custom_order           = false;
			$custom_order_direction = false;

			switch ( $active_sort ) {
				case 'title':
				case 'date':
					$custom_order           = 'post_' . $active_sort;
					$custom_order_direction = 'asc';
					break;
				case 'title_desc':
					$custom_order           = 'post_title';
					$custom_order_direction = 'desc';
					break;
				case 'date_desc':
					$custom_order           = 'post_date';
					$custom_order_direction = 'desc';
					break;
			}

			if ( $custom_order && $custom_order_direction ) {
				$query_opts['orderby'] = $custom_order;
				$query_opts['order']   = $custom_order_direction;
			}

			// Asked again now that `$query_opts` is filled: the `current_query`
			// branch replaces it with the main query's vars and `custom_query`
			// merges the author's own query string into it, and both are how a
			// mapped archive passes its `vp_filter` in - there is no request
			// parameter to read it from.
			$active_filter = $for_filter ? false : Visual_Portfolio_Request::get_filter_active_item( $query_opts, $query_id );

			// Load certain taxonomies using custom filter.
			if ( false !== $active_filter ) {
				$taxonomies = explode( ':', $active_filter );

				if ( $taxonomies && isset( $taxonomies[0] ) && isset( $taxonomies[1] ) ) {
					// The address names the taxonomy. One that is not public finds
					// nothing, the same as one that does not exist.
					if ( ! is_taxonomy_viewable( $taxonomies[0] ) && ! Visual_Portfolio_Items::allow_taxonomies_for_filter( $taxonomies[0] ) ) {
						$taxonomies[0] = '';
					}

                    // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query
					$query_opts['tax_query'] = array(
						'relation' => 'AND',
						array(
							'taxonomy' => $taxonomies[0],
							'field'    => 'slug',
							'terms'    => $taxonomies[1],
						),
						isset( $query_opts['tax_query'] ) ? $query_opts['tax_query'] : '',
					);
				}
			}
		}

		$query_opts = apply_filters( 'vpf_extend_query_args', $query_opts, $options, $layout_id );

		// LIMIT can return tied posts on both pages. Keep the final sort chosen
		// by the archive, visitor or filter, including menu order's date fallback.
		if ( 'post-based' === $options['content_source'] ) {
			$orderby = $query_opts['orderby'] ?? '';
			if ( '' === $orderby && empty( $query_opts['s'] ) ) {
				$orderby = 'date';
			}

			$keys     = is_array( $orderby ) ? array_keys( $orderby ) : wp_parse_list( $orderby );
			$sortable = array(
				'date',
				'post_date',
				'modified',
				'post_modified',
				'title',
				'post_title',
				'menu_order',
				'comment_count',
				'meta_value',
				'meta_value_num',
			);
			if ( $keys && ! array_diff( $keys, $sortable ) ) {
				if ( is_array( $orderby ) ) {
					$query_opts['orderby']['ID'] = reset( $orderby );
				} else {
					$query_opts['orderby'] = $orderby . ' ID';
				}
			}
		}

		return $query_opts;
	}

	/**
	 * Create slug from user input string.
	 *
	 * @param string $str - user string.
	 * @param string $delimiter - words delimiter.
	 *
	 * @return string
	 */
	public static function create_slug( $str, $delimiter = '_' ) {
		$slug = $str;

		if ( class_exists( 'Cocur\Slugify\Slugify' ) ) {
			$slugify = new Cocur\Slugify\Slugify();
			$slug    = $slugify->slugify( $str, $delimiter );

			// Sometimes Slugify can't add slug to string with unicode.
			// We will return the standard string.
			if ( ! $slug ) {
				$slug = $str;
			}
		}

		return $slug;
	}

	/**
	 * Slugs of the categories of a gallery's images.
	 *
	 * `create_slug()` drops the letters it cannot write in Latin next to letters it can, so
	 * "Food 欧洲" and "Food 亚洲" are both `food`. Names that meet in one gallery this way keep
	 * those letters. Any other name keeps its slug, which shared links and saved filters hold.
	 *
	 * @param array $images - all images of the gallery.
	 *
	 * @return array By category name: its slug, and the shared one an old link may hold for it.
	 */
	private static function get_category_slugs( $images ) {
		$slugs = array();
		$names = array();

		foreach ( $images as $img ) {
			if ( ! isset( $img['categories'] ) || ! is_array( $img['categories'] ) ) {
				continue;
			}

			foreach ( $img['categories'] as $cat ) {
				if ( ! isset( $slugs[ $cat ] ) ) {
					$slugs[ $cat ]                = array( self::create_slug( $cat ) );
					$names[ $slugs[ $cat ][0] ][] = $cat;
				}
			}
		}

		if ( ! class_exists( 'Cocur\Slugify\Slugify' ) ) {
			return $slugs;
		}

		$slugify = new Cocur\Slugify\Slugify(
			array(
				// An accent typed apart from its Latin letter goes, as it does in `create_slug()`.
				'regexp'    => '/(?:[^\p{L}\p{M}\p{N}]|(?<=[a-z])\p{M})+/u',
				'separator' => '_',
			)
		);

		foreach ( $names as $shared_slug => $cats ) {
			$full_slugs = array_map( array( $slugify, 'slugify' ), $cats );

			if ( count( array_unique( $full_slugs ) ) < 2 ) {
				continue;
			}

			foreach ( $cats as $i => $cat ) {
				$slugs[ $cat ] = array( $full_slugs[ $i ] );

				if ( ! in_array( (string) $shared_slug, $full_slugs, true ) ) {
					$slugs[ $cat ][] = (string) $shared_slug;
				}
			}
		}

		return $slugs;
	}

	/**
	 * Slug of a category of an image.
	 *
	 * @param array  $img - image of a gallery.
	 * @param string $cat - category name.
	 *
	 * @return string
	 */
	public static function get_category_slug( $img, $cat ) {
		return $img['category_slugs'][ $cat ][0] ?? self::create_slug( $cat );
	}

	/**
	 * Whether a filter value stands for a category of an image. An old link to a slug that
	 * several names shared stands for all of them.
	 *
	 * @param array       $img    - image of a gallery.
	 * @param string      $cat    - category name.
	 * @param string|bool $filter - filter value, false for none.
	 *
	 * @return bool
	 */
	public static function category_matches( $img, $cat, $filter ) {
		return in_array( $filter, $img['category_slugs'][ $cat ] ?? array( self::create_slug( $cat ) ), true );
	}

	/**
	 * Put the posts of a resolved loop on the used list.
	 *
	 * @param array $result - what `get_loop_items()` returns.
	 *
	 * @return void
	 */
	public static function record_used_posts( $result ) {
		if ( empty( $result['items'] ) || ! is_array( $result['items'] ) ) {
			return;
		}

		foreach ( $result['items'] as $item ) {
			$post_id = empty( $item['post_id'] ) ? 0 : (int) $item['post_id'];

			if ( $post_id && ! in_array( $post_id, self::$used_posts, true ) ) {
				self::$used_posts[] = $post_id;
			}
		}
	}

	/**
	 * The posts resolved so far, to be put back after a lookup.
	 *
	 * Resolving a loop records its posts, and "avoid duplicates" reads that
	 * record - so anything that resolves a loop out of document order, such as
	 * a `wp_head` lookup, changes what the loops after it are allowed to show.
	 *
	 * @return array
	 */
	public static function snapshot_used_posts() {
		return array(
			'used_posts'       => self::$used_posts,
			'check_main_query' => self::$check_main_query,
		);
	}

	/**
	 * Put a snapshot of the resolved posts back.
	 *
	 * @param array $snapshot - what `snapshot_used_posts()` returned.
	 *
	 * @return void
	 */
	public static function restore_used_posts( $snapshot ) {
		self::$used_posts = (array) ( $snapshot['used_posts'] ?? array() );

		// The main query is folded in once per request. Without putting the
		// latch back, a caller that only measured a loop would spend it, and
		// every gallery further down the page - the legacy one included -
		// would stop excluding what the page itself already listed.
		self::$check_main_query = (bool) ( $snapshot['check_main_query'] ?? true );
	}

	/**
	 * Get all used posts.
	 *
	 * @return array
	 */
	public static function get_all_used_posts() {
		// add post IDs from main query.
		if ( self::$check_main_query && ! Visual_Portfolio_Request::is_preview() ) {
			self::$check_main_query = false;

			global $wp_query;

			if ( isset( $wp_query ) && isset( $wp_query->posts ) ) {
				foreach ( $wp_query->posts as $post ) {
					self::$used_posts[] = $post->ID;
				}
			}
		}

		return self::$used_posts;
	}

	/**
	 * Put a rendered post on the used list.
	 *
	 * @param int $post_id - id of the post.
	 *
	 * @return void
	 */
	public static function add_used_post( $post_id ) {
		self::$used_posts[] = $post_id;
	}
}
