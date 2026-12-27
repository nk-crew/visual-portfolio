<?php
/**
 * Title: Photo Series
 * Slug: visual-portfolio/project-photo-series
 * Categories: portfolio
 * Block Types: core/post-content
 * Post Types: portfolio
 * Viewport Width: 1340
 * Description: One line of text and a wide wall of photos that keep their proportions.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$vpf_intro = array(
	'placeholder' => __( 'One line about the series', 'visual-portfolio' ),
	'fontSize'    => 'large',
);
?>
<!-- wp:columns {"align":"wide","style":{"spacing":{"margin":{"top":"var:preset|spacing|50","bottom":"var:preset|spacing|50"}}}} -->
<div class="wp-block-columns alignwide" style="margin-top:var(--wp--preset--spacing--50);margin-bottom:var(--wp--preset--spacing--50)"><!-- wp:column {"width":"66.66%"} -->
<div class="wp-block-column" style="flex-basis:66.66%"><!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_intro ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p class="has-large-font-size"></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:column -->
<!-- wp:column {"width":"33.33%"} -->
<div class="wp-block-column" style="flex-basis:33.33%"></div>
<!-- /wp:column -->
</div>
<!-- /wp:columns -->
<!-- wp:visual-portfolio/loop {"align":"wide","block_id":"vppatprojectseries","queryType":"images","baseQuery":{"perPage":8},"startLayout":"visual-portfolio/project-photo-series"} -->
<div class="vp-block-loop alignwide"><!-- wp:visual-portfolio/item-template {"layoutType":"justified","justifiedRowHeight":320} -->
<!-- wp:visual-portfolio/item-image {"clickAction":"popup"} /-->
<!-- /wp:visual-portfolio/item-template --></div>
<!-- /wp:visual-portfolio/loop -->
<?php require __DIR__ . '/project-related.php'; ?>
