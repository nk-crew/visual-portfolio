<?php
/**
 * Title: Text Beside Images
 * Slug: visual-portfolio/project-beside
 * Categories: portfolio
 * Block Types: core/post-content
 * Post Types: portfolio
 * Viewport Width: 1340
 * Description: The text on the left, large images on the right.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$vpf_intro = array(
	'placeholder' => __( 'What is this project, and who was it for?', 'visual-portfolio' ),
	'fontSize'    => 'large',
);

$vpf_story = array(
	'placeholder' => __( 'Tell how the work went', 'visual-portfolio' ),
);

$vpf_facts = array(
	'placeholder' => __( 'Client, year, your role', 'visual-portfolio' ),
	'fontSize'    => 'small',
);
?>
<!-- wp:columns {"align":"wide","style":{"spacing":{"margin":{"top":"var:preset|spacing|50","bottom":"var:preset|spacing|50"}}}} -->
<div class="wp-block-columns alignwide" style="margin-top:var(--wp--preset--spacing--50);margin-bottom:var(--wp--preset--spacing--50)"><!-- wp:column {"width":"33.33%"} -->
<div class="wp-block-column" style="flex-basis:33.33%"><!-- wp:group {"style":{"position":{"type":"sticky","top":"0px"},"spacing":{"padding":{"top":"var:preset|spacing|40"}}},"layout":{"type":"default"}} -->
<div class="wp-block-group" style="padding-top:var(--wp--preset--spacing--40)"><!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_intro ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p class="has-large-font-size"></p>
<!-- /wp:paragraph -->
<!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_story ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p></p>
<!-- /wp:paragraph -->
<!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_facts ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p class="has-small-font-size"></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:group -->
</div>
<!-- /wp:column -->
<!-- wp:column {"width":"66.66%"} -->
<div class="wp-block-column" style="flex-basis:66.66%"><!-- wp:visual-portfolio/loop {"block_id":"vppatprojectbeside","queryType":"images","baseQuery":{"perPage":3},"startLayout":"visual-portfolio/project-beside"} -->
<div class="vp-block-loop"><!-- wp:visual-portfolio/item-template {"layoutType":"grid","layoutColumnsMode":"manual","layoutColumnCount":1} -->
<!-- wp:visual-portfolio/item-image {"clickAction":"popup"} /-->
<!-- /wp:visual-portfolio/item-template --></div>
<!-- /wp:visual-portfolio/loop -->
</div>
<!-- /wp:column -->
</div>
<!-- /wp:columns -->
<?php require __DIR__ . '/project-related.php'; ?>
