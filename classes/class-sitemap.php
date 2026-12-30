<?php
/**
 * Supported Images in Sitemap (SEO).
 *
 * @package visual-portfolio/sitemap
 */

/**
 * Visual_Portfolio_Sitemap class
 */
class Visual_Portfolio_Sitemap {
	/**
	 * Visual_Portfolio_Sitemap constructor.
	 */
	public function __construct() {
		add_filter( 'aioseo_sitemap_posts', array( $this, 'add_images_to_aioseo_sitemap' ), 10, 1 );
		add_filter( 'rank_math/sitemap/urlimages', array( $this, 'add_images_to_sitemap' ), 10, 2 );
		add_filter( 'wpseo_sitemap_urlimages', array( $this, 'add_images_to_sitemap' ), 10, 2 );
	}

	/**
	 * Add sitemap entries for All In One SEO.
	 *
	 * @param array $entries - Sitemap entries.
	 *
	 * @return array
	 */
	public function add_images_to_aioseo_sitemap( $entries ) {
		if ( is_array( $entries ) ) {
			foreach ( $entries as &$entry ) {
				$post_permalink = $entry['loc'];
				$post_id        = url_to_postid( $post_permalink );
				$images         = isset( $entry['images'] ) ? $entry['images'] : array();

				if ( 0 === $post_id ) {
					$archive_page = Visual_Portfolio_Settings::get_option( 'portfolio_archive_page', 'vp_general' );

					if ( get_permalink( $archive_page ) === $post_permalink ) {
						$post_id = $archive_page;
					}
				}

				$block_images = $this->parse_images_from_blocks( $post_id );

				if ( ! empty( $block_images ) ) {
					foreach ( $block_images as $image ) {
						$images[] = (object) array(
							'image:loc'     => $image['src'],
							'image:caption' => $image['alt'],
							'image:title'   => $image['title'],
						);
					}
				}

				$entry['images'] = $images;
			}
		}

		return $entries;
	}

	/**
	 * Add sitemap images for Rank Math and Yoast SEO.
	 *
	 * @param array $images - Sitemap Images for current Post.
	 * @param int   $post_id - Post ID.
	 * @return array
	 */
	public function add_images_to_sitemap( $images, $post_id ) {
		$block_images = $this->parse_images_from_blocks( $post_id );
		if ( ! empty( $block_images ) ) {
			$images = array_merge( $images, $block_images );
		}

		return $images;
	}

	/**
	 * Walk the block tree after resolving the templates of synced loops.
	 *
	 * @param array $blocks - Parsed blocks.
	 * @param int[] $layout_stack - Layout IDs on the current insertion path.
	 * @param int[] $sync_stack - Layout IDs already applied on the current template path.
	 * @param int   $template_layout - Layout applied to the parent loop, if any.
	 * @return Generator
	 */
	private function walk_blocks( $blocks, $layout_stack, $sync_stack = array(), $template_layout = 0 ) {
		foreach ( $blocks as $block ) {
			// A block hidden in the editor prints nothing.
			if ( ! is_array( $block ) || false === ( $block['attrs']['metadata']['blockVisibility'] ?? null ) ) {
				continue;
			}

			$child_sync_stack = $sync_stack;
			$synced_layout    = 0;
			$is_loop          = 'visual-portfolio/loop' === $block['blockName'];

			if ( $template_layout && 'visual-portfolio/item-template' === $block['blockName'] ) {
				$child_sync_stack[] = $template_layout;
				$template_layout    = 0;
			}

			if ( $is_loop ) {
				$reference = (int) ( $block['attrs']['savedLayout']['id'] ?? 0 );
				if ( $reference && ! in_array( $reference, $layout_stack, true ) && ! in_array( $reference, $sync_stack, true ) ) {
					$block         = Visual_Portfolio_Saved_Layouts::apply_layout( $block );
					$synced_layout = $reference;
				}
			}

			yield $block;

			if ( empty( $block['innerBlocks'] ) || ! is_array( $block['innerBlocks'] ) ) {
				continue;
			}

			$children = $block['innerBlocks'];
			$attrs    = $block['attrs'] ?? array();

			// The form of a restricted gallery takes the place of its items.
			if ( $is_loop && ( $this->has_empty_image_source( $attrs ) || $this->is_gated( Visual_Portfolio_Convert_Attributes::modern_to_legacy( $attrs, true ) ) ) ) {
				$children = wp_list_filter( $children, array( 'blockName' => 'visual-portfolio/item-template' ), 'NOT' );
			}

			yield from $this->walk_blocks( $children, $layout_stack, $child_sync_stack, $synced_layout );
		}
	}

	/**
	 * Whether an images loop has no items to render through its item template.
	 *
	 * @param array $attrs - Parsed loop attributes.
	 * @return bool
	 */
	private function has_empty_image_source( $attrs ) {
		$bindings = $attrs['metadata']['bindings'] ?? array();
		if ( 'images' !== ( $attrs['queryType'] ?? '' ) || ! empty( $attrs['imagesQuery']['images'] ) || isset( $bindings['queryType'] ) || isset( $bindings['imagesQuery'] ) ) {
			return false;
		}

		if ( ! class_exists( 'Visual_Portfolio_Block_Loop' ) ) {
			return false;
		}

		$context    = Visual_Portfolio_Block_Loop::get_context_from_attributes( $attrs );
		$atts       = Visual_Portfolio_Gutenberg::transform_context_to_attributes( $context );
		$used_posts = Visual_Portfolio_Query::snapshot_used_posts();

		try {
			$result = Visual_Portfolio_Items::get_loop_items( $atts, Visual_Portfolio_Block_Loop::get_query_id( $context ) );
		} finally {
			Visual_Portfolio_Query::restore_used_posts( $used_posts );
		}

		return empty( $result['items'] );
	}

	/**
	 * Sitemap entries for the images of an `images` source.
	 *
	 * @param array $images - images of the gallery, in the stored format.
	 *
	 * @return array
	 */
	private function get_source_images( $images ) {
		$block_images = array();

		if ( ! is_array( $images ) ) {
			return $block_images;
		}

		foreach ( $images as $image ) {
			if ( ! is_array( $image ) ) {
				continue;
			}

			$image_id = (int) ( $image['id'] ?? 0 );

			// An image inserted from a URL is listed by its address alone.
			if ( ! $image_id && empty( $image['imgUrl'] ) ) {
				continue;
			}

			$image_alt = '';

			if ( isset( $image['alt'] ) && '' !== trim( (string) $image['alt'] ) ) {
				$image_alt = trim( (string) $image['alt'] );
			} elseif ( isset( $image['description'] ) && '' !== trim( (string) $image['description'] ) ) {
				$image_alt = trim( (string) $image['description'] );
			} elseif ( $image_id ) {
				$image_alt = get_post_meta( $image_id, '_wp_attachment_image_alt', true ) ?? '';
			}

			$image_title = $image['title'] ?? ( $image_id ? get_the_title( $image_id ) : '' );

			$image_url = $image['imgUrl'] ?? wp_get_attachment_image_url( $image_id, 'full' );

			// An entry with no URL reaches the SEO plugins as `image:loc => false`.
			if ( ! $image_url ) {
				continue;
			}

			$block_images[] = array(
				'src'   => $image_url,
				'alt'   => $image_alt,
				'title' => $image_title,
			);
		}

		return $block_images;
	}

	/**
	 * Sitemap entries for the featured images of a `post-based` source.
	 *
	 * @param array $options - gallery options in the legacy format.
	 *
	 * @return array
	 */
	private function get_post_images( $options ) {
		$block_images = array();

		if ( ! isset( $options['posts_source'] ) ) {
			return $block_images;
		}

		$query_opts = Visual_Portfolio_Query::get_query_params( $options, false, $options['id'] );

		$portfolio_query = new WP_Query( $query_opts );

		while ( $portfolio_query->have_posts() ) {
			$portfolio_query->the_post();

			$image_id = apply_filters( 'vpf_parse_sitemap_image_id_from_blocks', 'attachment' === get_post_type() ? get_the_ID() : get_post_thumbnail_id( get_the_ID() ), get_the_ID() );

			$image_url = wp_get_attachment_image_url( $image_id, 'full' );

			// A post with no featured image has no picture to list, and an
			// entry with no URL reaches the SEO plugins as `image:loc => false`.
			if ( ! $image_url ) {
				continue;
			}

			$image_alt = get_post_meta( $image_id, '_wp_attachment_image_alt', true );

			$block_images[] = array(
				'src'   => $image_url,
				'alt'   => $image_alt,
				'title' => get_the_title( $image_id ),
			);
		}
		$portfolio_query->reset_postdata();

		// Sometimes, when we use WPBakery Page Builder, without this reset output is wrong.
		wp_reset_postdata();

		return $block_images;
	}

	/**
	 * Whether a Gallery Loop puts pictures on the page at all.
	 *
	 * A loop composed of titles and categories shows no image, and its source
	 * has nothing to tell a sitemap about this page.
	 *
	 * @param array $block - parsed loop block.
	 *
	 * @return bool
	 */
	private function loop_renders_images( $block ) {
		$inner = empty( $block['innerBlocks'] ) || ! is_array( $block['innerBlocks'] ) ? array() : $block['innerBlocks'];

		return Visual_Portfolio_Saved_Layouts::find_block( $inner, 'visual-portfolio/item-image' )
			|| Visual_Portfolio_Saved_Layouts::find_block( $inner, 'visual-portfolio/item-cover' );
	}

	/**
	 * Images a Gallery Loop shows from an images source.
	 *
	 * @param array $block - parsed loop block.
	 *
	 * @return array
	 */
	private function get_loop_images( $block ) {
		if ( ! $this->loop_renders_images( $block ) ) {
			return array();
		}

		$options = Visual_Portfolio_Convert_Attributes::modern_to_legacy( $block['attrs'] ?? array(), true );

		if ( $this->is_gated( $options ) ) {
			return array();
		}

		return 'images' === ( $options['content_source'] ?? '' ) ? $this->get_source_images( $options['images'] ?? array() ) : array();
	}

	/**
	 * Whether a gallery is restricted, through options Visual Portfolio Pro adds.
	 *
	 * @param array $options - gallery options in the legacy format.
	 *
	 * @return bool
	 */
	private function is_gated( $options ) {
		return ( ! empty( $options['password_protection'] ) && '' !== (string) ( $options['password_protection_password'] ?? '' ) )
			|| ! empty( $options['age_protection'] );
	}

	/**
	 * Parse block images.
	 *
	 * @param  int $post_id - Post ID.
	 * @return array
	 */
	private function parse_images_from_blocks( $post_id ) {
		$block_images = array();

		if ( $post_id <= 0 ) {
			return apply_filters( 'vpf_parse_sitemap_images_from_blocks', $block_images, $post_id );
		}

		$post = get_post( $post_id );

		if ( ! $post || '' !== $post->post_password ) {
			return apply_filters( 'vpf_parse_sitemap_images_from_blocks', $block_images, $post_id );
		}

		$inserted     = array();
		$block_images = $this->collect_block_images( parse_blocks( $post->post_content ), $inserted );

		return apply_filters( 'vpf_parse_sitemap_images_from_blocks', $block_images, $post_id );
	}

	/**
	 * Collect images from a block tree and its inserted layouts.
	 *
	 * @param array $blocks - Parsed blocks.
	 * @param int[] $inserted - Loop counts by layout ID, advanced in place.
	 * @param int[] $layout_stack - Layout IDs on the current insertion path.
	 * @return array
	 */
	private function collect_block_images( $blocks, &$inserted, $layout_stack = array() ) {
		$block_images = array();

		foreach ( $this->walk_blocks( $blocks, $layout_stack ) as $block ) {
			$block_attrs = isset( $block['attrs'] ) && is_array( $block['attrs'] ) ? $block['attrs'] : array();

			// The Gallery Loop family. Its attributes are the modern ones, and
			// only the images sources are worth listing: a posts source shows
			// pictures that belong to the posts themselves, and those posts are
			// in the sitemap already with the very same featured images.
			if ( 'visual-portfolio/loop' === $block['blockName'] ) {
				$block_images = array_merge( $block_images, $this->get_loop_images( $block ) );

				continue;
			}

			$is_saved  = in_array( $block['blockName'], array( 'visual-portfolio/saved', 'nk/visual-portfolio' ), true );
			$layout_id = 0;

			if ( $is_saved ) {
				$layout_id = (int) Visual_Portfolio_3rd_WPML::get_layout_id( $block_attrs['id'] ?? 0 );

				// The block renders its layout by the id alone.
				$block_attrs = array( 'id' => $layout_id );
			} elseif ( 'visual-portfolio/block' === $block['blockName'] && empty( $block_attrs['block_id'] ) ) {
				$layout_id = (int) ( $block_attrs['id'] ?? 0 );
			}

			if ( $layout_id && 'publish' !== get_post_status( $layout_id ) ) {
				continue;
			}

			if ( $is_saved && $layout_id && Visual_Portfolio_Saved_Layouts::is_block_layout( $layout_id ) ) {
				if ( ! in_array( $layout_id, $layout_stack, true ) ) {
					$layout_blocks = parse_blocks( get_post( $layout_id )->post_content );
					Visual_Portfolio_Saved_Layouts::number_inserted_loops( $layout_blocks, $layout_id, $inserted );

					$layout_images = $this->collect_block_images( $layout_blocks, $inserted, array_merge( $layout_stack, array( $layout_id ) ) );
					$block_images  = array_merge( $block_images, $layout_images );
				}

				continue;
			}

			if ( $layout_stack || ( ! $is_saved && 'visual-portfolio/block' !== $block['blockName'] ) ) {
				continue;
			}

			$options = Visual_Portfolio_Query::get_options( $block_attrs );

			if ( ! is_array( $options ) ) {
				$options = array();
			}

			if ( $this->is_gated( $options ) ) {
				continue;
			}

			$content_source = $options['content_source'] ?? ( $block_attrs['content_source'] ?? '' );

			switch ( $content_source ) {
				case 'post-based':
					$block_images = array_merge( $block_images, $this->get_post_images( $options ) );
					break;
				case 'images':
					$block_images = array_merge( $block_images, $this->get_source_images( $options['images'] ?? ( $block_attrs['images'] ?? array() ) ) );
					break;
			}
		}

		return $block_images;
	}
}
new Visual_Portfolio_Sitemap();
