<?php
/**
 * Title: Story and Gallery
 * Slug: visual-portfolio/project-story
 * Categories: portfolio
 * Block Types: core/post-content
 * Post Types: portfolio
 * Viewport Width: 1340
 * Description: An introduction with the project details beside it, then a gallery in two columns.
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
<div class="wp-block-columns alignwide" style="margin-top:var(--wp--preset--spacing--50);margin-bottom:var(--wp--preset--spacing--50)"><!-- wp:column {"width":"66.66%"} -->
<div class="wp-block-column" style="flex-basis:66.66%"><!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_intro ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p class="has-large-font-size"></p>
<!-- /wp:paragraph -->
<!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_story ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:column -->
<!-- wp:column {"width":"33.33%"} -->
<div class="wp-block-column" style="flex-basis:33.33%"><!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_facts ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p class="has-small-font-size"></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:column -->
</div>
<!-- /wp:columns -->
<!-- wp:visual-portfolio/loop {"align":"wide","block_id":"vppatprojectstory","queryType":"images","baseQuery":{"perPage":6},"startLayout":"visual-portfolio/project-story"} -->
<div class="vp-block-loop alignwide"><!-- wp:visual-portfolio/item-template {"layoutType":"grid","layoutColumnsMode":"manual","layoutColumnCount":2} -->
<!-- wp:visual-portfolio/item-image {"aspectRatio":"3/2","clickAction":"popup"} /-->
<!-- /wp:visual-portfolio/item-template --></div>
<!-- /wp:visual-portfolio/loop -->
<?php require __DIR__ . '/project-related.php'; ?>
