<?php
/**
 * Preview template.
 *
 * @var $args
 * @package visual-portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// A block theme prints the alignment, gaps and colors of blocks in the head only,
// so a Gallery Loop is rendered before it, as WordPress renders its templates.
$visual_portfolio_gallery_loop = ! empty( $args['options']['id'] ) && Visual_Portfolio_Saved_Layouts::is_block_layout( (int) $args['options']['id'] )
	? Visual_Portfolio_Get::get( $args['options'] )
	: null;

?><!DOCTYPE html>
<html <?php language_attributes(); ?> style="margin-top: 0 !important;">
	<head>
		<meta name="viewport" content="width=device-width">

		<?php wp_head(); ?>
	</head>

	<body <?php body_class( 'vp-preview-body' ); ?>>
		<?php do_action( 'vpf_before_preview_output' ); ?>

		<div class="entry-content">
			<div id="vp_preview" class="<?php echo esc_attr( $args['class_name'] ); ?>">
				<?php
                    // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
					echo $visual_portfolio_gallery_loop ?? Visual_Portfolio_Get::get( $args['options'] );
				?>
			</div>
		</div>

		<?php do_action( 'vpf_after_preview_output' ); ?>

		<?php wp_footer(); ?>
	</body>
</html>
