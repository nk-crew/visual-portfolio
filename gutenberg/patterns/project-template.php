<?php
/**
 * Title: Project Page
 * Slug: visual-portfolio/project-template
 * Categories: portfolio
 * Template Types: single-portfolio
 * Inserter: no
 * Viewport Width: 1340
 * Description: The title, categories and featured image of a project above its content, without the date, the author and comments.
 *
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
$vpf_header = Visual_Portfolio_Project_Pages::get_template_part( 'header' );
$vpf_footer = Visual_Portfolio_Project_Pages::get_template_part( 'footer' );
?>
<?php if ( $vpf_header ) : ?>
<!-- wp:template-part {"slug":"<?php echo esc_attr( $vpf_header ); ?>","tagName":"header"} /-->
<?php endif; ?>

<!-- wp:group {"tagName":"main","style":{"spacing":{"padding":{"top":"var:preset|spacing|60","bottom":"var:preset|spacing|60"}}},"layout":{"type":"default"}} -->
<main class="wp-block-group" style="padding-top:var(--wp--preset--spacing--60);padding-bottom:var(--wp--preset--spacing--60)"><!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group"><!-- wp:group {"align":"wide","layout":{"type":"default"}} -->
<div class="wp-block-group alignwide"><!-- wp:post-title {"level":1} /-->

<!-- wp:post-terms {"term":"portfolio_category","fontSize":"small"} /--></div>
<!-- /wp:group -->

<!-- wp:post-featured-image {"aspectRatio":"16/9","align":"wide"} /--></div>
<!-- /wp:group -->

<!-- wp:post-content {"layout":{"type":"constrained"}} /-->

<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group"><!-- wp:group {"align":"wide","style":{"spacing":{"margin":{"top":"var:preset|spacing|60"}}},"layout":{"type":"flex","flexWrap":"wrap","justifyContent":"space-between"}} -->
<div class="wp-block-group alignwide" style="margin-top:var(--wp--preset--spacing--60)"><!-- wp:post-navigation-link {"type":"previous","showTitle":true,"label":"","arrow":"arrow"} /-->

<!-- wp:post-navigation-link {"showTitle":true,"label":"","arrow":"arrow"} /--></div>
<!-- /wp:group --></div>
<!-- /wp:group --></main>
<!-- /wp:group -->

<?php if ( $vpf_footer ) : ?>
<!-- wp:template-part {"slug":"<?php echo esc_attr( $vpf_footer ); ?>","tagName":"footer"} /-->
<?php endif; ?>
