<?php
/**
 * Title: Related Projects
 * Slug: visual-portfolio/project-related
 * Categories: portfolio
 * Post Types: portfolio, wp_template
 * Viewport Width: 1340
 * Description: Up to three projects that share a category with the one being viewed. Hidden while there are none.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<!-- wp:visual-portfolio/loop {"align":"wide","block_id":"vppatprojectrelated","queryType":"posts","postsQuery":{"source":"portfolio","relatedToCurrent":true},"baseQuery":{"perPage":3},"templateLock":"contentOnly","style":{"spacing":{"margin":{"top":"var:preset|spacing|70"}}}} -->
<div class="vp-block-loop alignwide" style="margin-top:var(--wp--preset--spacing--70)"><!-- wp:heading {"fontSize":"large"} -->
<h2 class="wp-block-heading has-large-font-size"><?php esc_html_e( 'Related projects', 'visual-portfolio' ); ?></h2>
<!-- /wp:heading -->

<!-- wp:visual-portfolio/item-template {"layoutType":"grid","layoutColumnsMode":"manual","layoutColumnCount":3,"style":{"spacing":{"blockGap":{"top":"2.5rem"}}}} -->
<!-- wp:visual-portfolio/item-image {"aspectRatio":"4/3","clickAction":"url"} /-->

<!-- wp:visual-portfolio/item-title {"clickAction":"url"} /-->

<!-- wp:post-terms {"term":"portfolio_category"} /-->
<!-- /wp:visual-portfolio/item-template --></div>
<!-- /wp:visual-portfolio/loop -->
