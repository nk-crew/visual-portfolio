<?php
/**
 * Template Name: Blank shortcode canvas
 *
 * @package Gutenberg
 */

?><!doctype html>
<html <?php language_attributes(); ?>>
<head><?php wp_head(); ?></head>
<body>
<?php wp_body_open(); ?>
<?php echo do_shortcode( get_post_field( 'post_content', get_queried_object_id() ) ); ?>
<?php wp_footer(); ?>
</body>
</html>
