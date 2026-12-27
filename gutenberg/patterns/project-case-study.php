<?php
/**
 * Title: Case Study
 * Slug: visual-portfolio/project-case-study
 * Categories: portfolio
 * Block Types: core/post-content
 * Post Types: portfolio
 * Viewport Width: 1340
 * Description: The brief, the approach and the result, with images between them.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$vpf_facts = array(
	'placeholder' => __( 'Client, year, your role', 'visual-portfolio' ),
	'fontSize'    => 'small',
);

$vpf_intro = array(
	'placeholder' => __( 'What is this project, and who was it for?', 'visual-portfolio' ),
	'fontSize'    => 'large',
);

$vpf_story = array(
	'placeholder' => __( 'Tell how the work went', 'visual-portfolio' ),
);

$vpf_result = array(
	'placeholder' => __( 'What changed for the client?', 'visual-portfolio' ),
);
?>
<!-- wp:columns {"align":"wide","style":{"spacing":{"margin":{"top":"var:preset|spacing|50","bottom":"var:preset|spacing|50"}}}} -->
<div class="wp-block-columns alignwide" style="margin-top:var(--wp--preset--spacing--50);margin-bottom:var(--wp--preset--spacing--50)"><!-- wp:column {"width":"33.33%"} -->
<div class="wp-block-column" style="flex-basis:33.33%"><!-- wp:heading {"fontSize":"large"} -->
<h2 class="wp-block-heading has-large-font-size"><?php esc_html_e( 'The brief', 'visual-portfolio' ); ?></h2>
<!-- /wp:heading -->
<!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_facts ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p class="has-small-font-size"></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:column -->
<!-- wp:column {"width":"66.66%"} -->
<div class="wp-block-column" style="flex-basis:66.66%"><!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_intro ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p class="has-large-font-size"></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:column -->
</div>
<!-- /wp:columns -->
<!-- wp:visual-portfolio/loop {"align":"wide","block_id":"vppatprojectcasecover","queryType":"images","baseQuery":{"perPage":1},"startLayout":"visual-portfolio/project-case-study"} -->
<div class="vp-block-loop alignwide"><!-- wp:visual-portfolio/item-template {"layoutType":"grid","layoutColumnsMode":"manual","layoutColumnCount":1} -->
<!-- wp:visual-portfolio/item-image {"aspectRatio":"16/9","clickAction":"popup"} /-->
<!-- /wp:visual-portfolio/item-template --></div>
<!-- /wp:visual-portfolio/loop -->
<!-- wp:columns {"align":"wide","style":{"spacing":{"margin":{"top":"var:preset|spacing|50","bottom":"var:preset|spacing|50"}}}} -->
<div class="wp-block-columns alignwide" style="margin-top:var(--wp--preset--spacing--50);margin-bottom:var(--wp--preset--spacing--50)"><!-- wp:column {"width":"33.33%"} -->
<div class="wp-block-column" style="flex-basis:33.33%"><!-- wp:heading {"fontSize":"large"} -->
<h2 class="wp-block-heading has-large-font-size"><?php esc_html_e( 'The approach', 'visual-portfolio' ); ?></h2>
<!-- /wp:heading -->
</div>
<!-- /wp:column -->
<!-- wp:column {"width":"66.66%"} -->
<div class="wp-block-column" style="flex-basis:66.66%"><!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_story ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:column -->
</div>
<!-- /wp:columns -->
<!-- wp:visual-portfolio/loop {"align":"wide","block_id":"vppatprojectcase","queryType":"images","baseQuery":{"perPage":4},"startLayout":"visual-portfolio/project-case-study"} -->
<div class="vp-block-loop alignwide"><!-- wp:visual-portfolio/item-template {"layoutType":"grid","layoutColumnsMode":"manual","layoutColumnCount":2} -->
<!-- wp:visual-portfolio/item-image {"aspectRatio":"4/3","clickAction":"popup"} /-->
<!-- /wp:visual-portfolio/item-template --></div>
<!-- /wp:visual-portfolio/loop -->
<!-- wp:columns {"align":"wide","style":{"spacing":{"margin":{"top":"var:preset|spacing|50","bottom":"var:preset|spacing|50"}}}} -->
<div class="wp-block-columns alignwide" style="margin-top:var(--wp--preset--spacing--50);margin-bottom:var(--wp--preset--spacing--50)"><!-- wp:column {"width":"33.33%"} -->
<div class="wp-block-column" style="flex-basis:33.33%"><!-- wp:heading {"fontSize":"large"} -->
<h2 class="wp-block-heading has-large-font-size"><?php esc_html_e( 'The result', 'visual-portfolio' ); ?></h2>
<!-- /wp:heading -->
</div>
<!-- /wp:column -->
<!-- wp:column {"width":"66.66%"} -->
<div class="wp-block-column" style="flex-basis:66.66%"><!-- wp:paragraph <?php echo serialize_block_attributes( $vpf_result ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Block comment JSON, encoded by core. ?> -->
<p></p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:column -->
</div>
<!-- /wp:columns -->
<?php require __DIR__ . '/project-related.php'; ?>
