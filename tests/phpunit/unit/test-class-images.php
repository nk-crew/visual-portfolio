<?php
/**
 * Tests for ClassImages
 *
 * @package Visual Portfolio
 */

/**
 * Sample test case.
 */
class ClassImages extends WP_UnitTestCase {
    /**
     * Different sizes for base64 placeholder.
     */
    public function test_get_image_placeholder() {
        // False if no width or height provided.
        $this->assertFalse( Visual_Portfolio_Images::get_image_placeholder( 0, 0 ) );
        $this->assertFalse( Visual_Portfolio_Images::get_image_placeholder( 20, 0 ) );
        $this->assertFalse( Visual_Portfolio_Images::get_image_placeholder( 0, 20 ) );

        // Expected svg like this but in base64:
        // <svg width="100" height="200" viewBox="0 0 100 200" fill="none" xmlns="http://www.w3.org/2000/svg"></svg>.
        $this->assertEquals( 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDEwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PC9zdmc+', Visual_Portfolio_Images::get_image_placeholder( 100, 200 ) );
    }

    /**
     * Simple lazy loading.
     */
    public function test_lazy_loading() {
        // Enable lazy load in settings.
        Visual_Portfolio_Images::$allow_vp_lazyload = true;
        Visual_Portfolio_Images::$allow_wp_lazyload = true;

        $placeholder  = Visual_Portfolio_Images::get_image_placeholder( 10, 10 );
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10">';
        $lazy_string  = '<img src="' . $placeholder . '" alt="Test Image" width="10" height="10" data-src="image.jpg" data-sizes="auto" loading="eager" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

        // With tags.
        $this->assertEquals(
            '<p>Hello</p>
                <div>' . $this->get_noscript_image( $image_string ) . $lazy_string . '</div>
                <p>test image</p>',
            Visual_Portfolio_Images::add_image_placeholders(
                '<p>Hello</p>
                <div>' . $image_string . '</div>
                <p>test image</p>'
            )
        );
    }

    /**
     * Lazy loading with standard lazy attribute.
     */
    public function test_lazy_loading_standard_lazy_attribute() {
        // Enable lazy load in settings.
        Visual_Portfolio_Images::$allow_vp_lazyload = true;
        Visual_Portfolio_Images::$allow_wp_lazyload = true;

        $placeholder  = Visual_Portfolio_Images::get_image_placeholder( 10, 10 );
        $image_string = '<img loading="lazy" src="image.jpg" alt="Test Image" width="10" height="10">';
        $lazy_string  = '<img loading="eager" src="' . $placeholder . '" alt="Test Image" width="10" height="10" data-src="image.jpg" data-sizes="auto" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );
    }

    /**
     * Lazy loading with srcset and sizes attributes.
     */
    public function test_lazy_loading_srcset_sizes_attributes() {
        // Enable lazy load in settings.
        Visual_Portfolio_Images::$allow_vp_lazyload = true;
        Visual_Portfolio_Images::$allow_wp_lazyload = true;

        $placeholder  = Visual_Portfolio_Images::get_image_placeholder( 10, 10 );
        $image_string = '<img loading="lazy" src="image.jpg" srcset="image.jpg 2x" sizes="100vw" alt="Test Image" width="10" height="10">';
        $lazy_string  = '<img loading="eager" src="image.jpg" srcset="' . $placeholder . '" alt="Test Image" width="10" height="10" data-src="image.jpg" data-srcset="image.jpg 2x" data-sizes="auto" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

		// When srcset exists, but it is empty.
        $image_string = '<img loading="lazy" src="image.jpg" srcset alt="Test Image" width="10" height="10">';
        $lazy_string  = '<img loading="eager" src="' . $placeholder . '" srcset alt="Test Image" width="10" height="10" data-src="image.jpg" data-sizes="auto" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );
    }

    /**
     * Settings to disable/enable lazy loading.
     */
    public function test_lazy_loading_settings() {
        // Disable lazy loading.
        Visual_Portfolio_Images::$allow_vp_lazyload = false;
        Visual_Portfolio_Images::$allow_wp_lazyload = false;

        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

        // Enabled lazy loading in the visual portfolio blocks only.
        Visual_Portfolio_Images::$allow_vp_lazyload = true;

        // Images in content.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

        // Visual Portfolio image.
        $placeholder  = Visual_Portfolio_Images::get_image_placeholder( 150, 150 );

        // Added Real Image to WordPress.
        $image_url = dirname( dirname( __FILE__ ) ) . '/fixtures/image.png';
        $attach_id = $this->wp_insert_attachment( $image_url );

        // Image is added to WordPress.
        $this->assertTrue( is_int( $attach_id ) );

        $image_string = '<img width="150" height="150" src="' . esc_url( wp_get_attachment_image_url( $attach_id ) ) . '" class="wp-image-' . esc_attr( $attach_id ) . '" alt="" decoding="async" loading="lazy" />';
        $lazy_string  = '<img width="150" height="150" src="' . $placeholder . '" class="wp-image-' . $attach_id  . ' vp-lazyload" alt="" decoding="async" loading="eager" data-src="' . esc_url( wp_get_attachment_image_url( $attach_id ) ) . '" data-sizes="auto">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::get_attachment_image( $attach_id )
        );
    }

    /**
     * Every line of Lazy Loading Excludes skips its images, as the settings textarea saves them.
     */
    public function test_lazy_loading_excludes_every_line() {
        update_option(
            'vp_images',
            array(
                'lazy_loading'          => 'full',
                'lazy_loading_excludes' => "first-logo.png\r\nsecond-logo.png",
            )
        );
        Visual_Portfolio_Images::init_lazyload();

        foreach ( array( 'first-logo.png', 'second-logo.png' ) as $file ) {
            $image_string = '<img src="' . $file . '" alt="" width="10" height="10">';
            $this->assertSame( $image_string, Visual_Portfolio_Images::add_image_placeholders( $image_string ), $file );
        }

        $image_string = '<img src="other.png" alt="" width="10" height="10">';
        $this->assertStringContainsString( 'vp-lazyload', Visual_Portfolio_Images::add_image_placeholders( $image_string ) );

        remove_filter( 'vpf_lazyload_skip_image_with_attributes', 'Visual_Portfolio_Images::add_lazyload_exclusions' );
        Visual_Portfolio_Images::$lazyload_user_exclusions = array();
        delete_option( 'vp_images' );
    }

    /**
     * Skip lazy loading attributes.
     */
    public function test_lazy_loading_skip_attribute() {
        // Enable lazy load in settings.
        Visual_Portfolio_Images::$allow_wp_lazyload = true;
        Visual_Portfolio_Images::$allow_vp_lazyload = true;

        // Skip `data-no-lazy` attribute.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" data-no-lazy="true">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

        // Skip `data-no-lazy` written without a value, which is how most plugins mark an image.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" data-no-lazy>';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'A valueless skip marker must still skip the image'
        );

        // Skip `vp-lazyload` class name. Means - already lazy loaded.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" class="vp-lazyload">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

        // Skip `no-lazy` class name.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" class="no-lazy">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

        // Skip Contact Form 7 captcha image URL.
        $image_string = '<img src="https://example.com/wp-content/wpcf7_captcha/image.jpg" width="10" height="10">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );

        // Skip when inside <noscript> tag.
        $image_string = '<noscript><img src="image.jpg" width="10" height="10"></noscript>';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            )
        );
    }

    /**
     * Skip lazy loading with attribute-value pairs.
     */
    public function test_lazy_loading_skip_attribute_with_value() {
        // Enable lazy load in settings.
        Visual_Portfolio_Images::$allow_wp_lazyload = true;
        Visual_Portfolio_Images::$allow_vp_lazyload = true;

        // Skip `fetchpriority="high"` attribute-value pair.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" fetchpriority="high">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'Images with fetchpriority="high" should be skipped from lazy loading'
        );

        // Do NOT skip `fetchpriority="low"` - different value should be lazy loaded.
        $placeholder  = Visual_Portfolio_Images::get_image_placeholder( 10, 10 );
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" fetchpriority="low">';
        $lazy_string  = '<img src="' . $placeholder . '" alt="Test Image" width="10" height="10" fetchpriority="low" data-src="image.jpg" data-sizes="auto" loading="eager" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'Images with fetchpriority="low" should be lazy loaded'
        );

        // Do NOT skip `fetchpriority="auto"` - different value should be lazy loaded.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" fetchpriority="auto">';
        $lazy_string  = '<img src="' . $placeholder . '" alt="Test Image" width="10" height="10" fetchpriority="auto" data-src="image.jpg" data-sizes="auto" loading="eager" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'Images with fetchpriority="auto" should be lazy loaded'
        );

        // Verify backward compatibility - attribute name only (data-no-lazy) still works.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" data-no-lazy="anything">';
        $this->assertEquals(
            $image_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'Images with data-no-lazy attribute (any value) should be skipped'
        );
    }

    /**
     * Empty attribute values have to survive the rewrite.
     *
     * `alt=""` is how a decorative image is marked. Printing it back as a bare `alt` is still
     * valid HTML, but SEO crawlers look for the string `alt=` and report such images as having
     * no alt text at all.
     */
    public function test_lazy_loading_keeps_empty_attribute_values() {
        // Enable lazy load in settings.
        Visual_Portfolio_Images::$allow_vp_lazyload = true;
        Visual_Portfolio_Images::$allow_wp_lazyload = true;

        $placeholder = Visual_Portfolio_Images::get_image_placeholder( 10, 10 );

        // An empty value stays an empty value.
        $image_string = '<img src="image.jpg" alt="" width="10" height="10">';
        $lazy_string  = '<img src="' . $placeholder . '" alt="" width="10" height="10" data-src="image.jpg" data-sizes="auto" loading="eager" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'alt="" must not come back as a bare alt'
        );

        // An attribute written without a value stays without one.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" data-custom>';
        $lazy_string  = '<img src="' . $placeholder . '" alt="Test Image" width="10" height="10" data-custom data-src="image.jpg" data-sizes="auto" loading="eager" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'A valueless attribute must not gain an empty value'
        );

        // A valueless `sizes` is still dropped, the same as one that carries a value.
        $image_string = '<img src="image.jpg" alt="Test Image" width="10" height="10" sizes>';
        $lazy_string  = '<img src="' . $placeholder . '" alt="Test Image" width="10" height="10" data-src="image.jpg" data-sizes="auto" loading="eager" class="vp-lazyload">';

        $this->assertEquals(
            $this->get_noscript_image( $image_string ) . $lazy_string,
            Visual_Portfolio_Images::add_image_placeholders(
                $image_string
            ),
            'A valueless sizes attribute must still be dropped'
        );
    }

    /**
     * Prepare noscript image string.
     *
     * @param string $image_string - image string.
     */
    public function get_noscript_image( $image_string ) {
        // Skip 3rd-party lazy loading from noscript img tag.
        $image_string = str_replace( ' src="', ' data-skip-lazy src="', $image_string );

        return '<noscript>' . $image_string . '</noscript>';
    }

    /**
     * The largest lightbox size registered at upload against the 1544x500 fixture,
     * uploaded with the "big image" threshold below its width.
     *
     * @return array
     */
    public function lightbox_size_provider() {
        return array(
            'upload fits in the size'     => array( 1920, 9999, 1544, 500 ),
            // As a 1920x10000 screenshot against the default 1920x9999 size.
            'upload 1px over, a rounding' => array( 1543, 9999, 1544, 500 ),
            // The lightbox gets a size of its own, made from the original.
            'upload larger than the size' => array( 1200, 9999, 1000, 324 ),
        );
    }

    /**
     * WordPress keeps an upload the largest lightbox size shows whole at its own
     * size, so the lightbox, falling back to the full size, does not open a
     * smaller "-scaled" copy.
     *
     * @dataProvider lightbox_size_provider
     *
     * @param int $width           - lightbox size width.
     * @param int $height          - lightbox size height.
     * @param int $expected_width  - width of the full size.
     * @param int $expected_height - height of the full size.
     */
    public function test_upload_the_lightbox_shows_whole_keeps_its_size( $width, $height, $expected_width, $expected_height ) {
        // Earlier than the plugin, as a site that lowers the threshold does.
        add_filter(
            'big_image_size_threshold',
            function () {
                return 1000;
            },
            9
        );
        add_image_size( 'vp_xl_popup', $width, $height );

        $attachment_id = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );

        Visual_Portfolio_Images::add_image_sizes();

        $this->assertSame( array( $expected_width, $expected_height ), array_slice( wp_get_attachment_image_src( $attachment_id, 'full' ), 1, 2 ) );
    }

    /**
     * A caller asking for the site-wide threshold, with no image, gets it unchanged.
     */
    public function test_threshold_without_an_image_is_unchanged() {
        $this->assertSame( 2560, apply_filters( 'big_image_size_threshold', 2560, array( 0, 0 ), '', 0 ) );
        $this->assertSame( 2560, apply_filters( 'big_image_size_threshold', 2560, array() ) );
    }

    /**
     * Regenerating an upload scaled before keeps it scaled, so the attached
     * "-scaled" file and the metadata still describe the same image.
     */
    public function test_regenerating_a_scaled_upload_keeps_it_scaled() {
        $threshold = function () {
            return 1000;
        };

        add_filter( 'big_image_size_threshold', $threshold, 11 );
        $attachment_id = self::factory()->attachment->create_upload_object( dirname( __DIR__ ) . '/fixtures/image.png' );
        remove_filter( 'big_image_size_threshold', $threshold, 11 );
        add_filter( 'big_image_size_threshold', $threshold, 9 );

        wp_update_attachment_metadata( $attachment_id, wp_generate_attachment_metadata( $attachment_id, wp_get_original_image_path( $attachment_id ) ) );

        $full = wp_get_attachment_image_src( $attachment_id, 'full' );

        $this->assertSame( array( 1000, 324 ), array( $full[1], $full[2] ) );
    }

    /**
     * Added Image to WordPress.
     *
     * @param string $image_url - Absolutely path to Image.
     * @return bool|int
     */
    public function wp_insert_attachment( $image_url ) {
        $upload_dir = wp_upload_dir();

        $image_data = file_get_contents( $image_url );

        $filename = basename( $image_url );

        if ( wp_mkdir_p( $upload_dir['path'] ) ) {
        $file = $upload_dir['path'] . '/' . $filename;
        }
        else {
        $file = $upload_dir['basedir'] . '/' . $filename;
        }

        file_put_contents( $file, $image_data );

        $wp_filetype = wp_check_filetype( $filename, null );

        $attachment = array(
        'post_mime_type' => $wp_filetype['type'],
        'post_title' => sanitize_file_name( $filename ),
        'post_content' => '',
        'post_status' => 'inherit'
        );

        $attach_id = wp_insert_attachment( $attachment, $file );

        if ( ! is_wp_error( $attach_id ) ) {
            require_once( ABSPATH . 'wp-admin/includes/image.php' );

            $attach_data = wp_generate_attachment_metadata( $attach_id, $file );

            wp_update_attachment_metadata( $attach_id, $attach_data );
        }

        return is_wp_error( $attach_id ) ? false : $attach_id;
    }
}
