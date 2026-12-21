<?php
/**
 * Title: Tiles Mosaic
 * Slug: visual-portfolio/gallery-tiles-mosaic
 * Categories: gallery
 * Block Types: visual-portfolio/loop
 * Viewport Width: 960
 * Description: A mosaic of tiles of different sizes, cropped to the shape the pattern gives them.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<!-- wp:visual-portfolio/loop {"align":"wide","block_id":"vppattilesmosaic","queryType":"images","baseQuery":{"perPage":10}} -->
<div class="vp-block-loop alignwide">
	<!-- wp:visual-portfolio/item-template {"layoutType":"tiles","layoutTiles":"3|1,1|2,0.5|1,1|1,2|1,1|"} -->
		<!-- wp:visual-portfolio/item-image {"clickAction":"popup"} /-->
	<!-- /wp:visual-portfolio/item-template -->
	<!-- wp:visual-portfolio/loop-no-results -->
		<!-- wp:paragraph <?php echo serialize_block_attributes( array( 'metadata' => array( 'name' => __( 'No results text', 'visual-portfolio' ) ) ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
		<p><?php esc_html_e( 'No items were found matching your selection.', 'visual-portfolio' ); ?></p>
		<!-- /wp:paragraph -->
	<!-- /wp:visual-portfolio/loop-no-results -->
</div>
<!-- /wp:visual-portfolio/loop -->
