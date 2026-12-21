<?php
/**
 * Title: Carousel Coverflow
 * Slug: visual-portfolio/gallery-carousel-coverflow
 * Categories: gallery
 * Block Types: visual-portfolio/loop
 * Viewport Width: 960
 * Description: A carousel that turns its slides in perspective and lays them over one another, the way a cover flow does.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<!-- wp:visual-portfolio/loop {"align":"wide","block_id":"vppatcarouselcoverflow","queryType":"images","baseQuery":{"perPage":10}} -->
<div class="vp-block-loop alignwide">
	<!-- wp:visual-portfolio/item-template {"layoutType":"carousel","layoutColumnsMode":"manual","layoutColumnCount":3,"carouselEffect":"coverflow","carouselEdgeFade":true} -->
		<!-- wp:visual-portfolio/item-image {"aspectRatio":"4/3","clickAction":"popup"} /-->
		<!-- wp:visual-portfolio/item-title /-->
	<!-- /wp:visual-portfolio/item-template -->
	<!-- wp:visual-portfolio/loop-no-results -->
		<!-- wp:paragraph <?php echo serialize_block_attributes( array( 'metadata' => array( 'name' => __( 'No results text', 'visual-portfolio' ) ) ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
		<p><?php esc_html_e( 'No items were found matching your selection.', 'visual-portfolio' ); ?></p>
		<!-- /wp:paragraph -->
	<!-- /wp:visual-portfolio/loop-no-results -->
	<!-- wp:visual-portfolio/loop-carousel-nav {"layout":{"type":"flex","justifyContent":"center"}} -->
		<!-- wp:visual-portfolio/loop-carousel-previous /-->
		<!-- wp:visual-portfolio/loop-carousel-indicator {"indicator":"progress"} /-->
		<!-- wp:visual-portfolio/loop-carousel-next /-->
	<!-- /wp:visual-portfolio/loop-carousel-nav -->
</div>
<!-- /wp:visual-portfolio/loop -->
