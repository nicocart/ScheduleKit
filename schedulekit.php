<?php
/**
 * Plugin Name: ScheduleKit
 * Plugin URI: https://github.com/nicocart/ScheduleKit
 * Update URI: https://github.com/nicocart/ScheduleKit
 * Description: 視覺化綁定網站版位，依網站時區自動切換活動素材。
 * Version: 1.3.0
 * Author: 竹子wp
 * Requires at least: 6.3
 * Requires PHP: 8.0
 * Text Domain: schedulekit
 * Domain Path: /languages
 */

namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

const PLUGIN_FILE = __FILE__;
const SLOT = 'sk_slot';
const CAMPAIGN = 'sk_campaign';
const CAP = 'manage_options';
const ROUTE = 'schedulekit/v1/live';

require_once __DIR__ . '/includes/schedule.php';
require_once __DIR__ . '/includes/first-paint.php';
require_once __DIR__ . '/includes/updates.php';
if ( is_admin() ) {
    require_once __DIR__ . '/includes/admin.php';
}

add_action( 'init', function () {
    load_plugin_textdomain( 'schedulekit', false, dirname( plugin_basename( __FILE__ ) ) . '/languages' );
    foreach ( [ SLOT, CAMPAIGN ] as $type ) {
        register_post_type( $type, [
            'public' => false,
            'show_ui' => false,
            'can_export' => false,
            'supports' => [ 'title' ],
            'capabilities' => array_fill_keys(
                [ 'edit_post', 'read_post', 'delete_post', 'edit_posts', 'create_posts', 'delete_posts', 'publish_posts' ],
                CAP
            ),
        ] );
    }
} );

function version(): string {
    static $version;
    return $version ??= get_file_data( __FILE__, [ 'version' => 'Version' ] )['version'];
}

function engine() {
    wp_enqueue_script( 'schedulekit-engine', plugins_url( 'assets/engine.js', __FILE__ ), [], version() );
}

add_action( 'wp_enqueue_scripts', function () {
    if ( isset( $_GET['elementor-preview'] ) ) return;
    engine();
    $config = 'window.scheduleKitEndpoint=' . wp_json_encode( rest_url( ROUTE ), JSON_HEX_TAG ) . ';';
    $targets = prepare_images();
    if ( $targets ) {
        $config .= 'window.scheduleKitTargets=' . wp_json_encode( $targets, JSON_HEX_TAG ) . ';';
        $config .= file_get_contents( __DIR__ . '/assets/first-paint.js' );
        wp_script_add_data( 'schedulekit-engine', 'strategy', 'defer' );
    }
    wp_add_inline_script( 'schedulekit-engine', $config, 'before' );
}, 1 );

// Keep the bootstrap synchronous even when FlyingPress delays classic scripts.
function script_attributes( $attrs ) {
    if ( in_array( $attrs['id'] ?? '', [ 'schedulekit-engine-js', 'schedulekit-engine-js-before' ], true ) ) {
        $attrs['type'] = 'application/javascript';
        $attrs['data-cfasync'] = 'false';
        $attrs['data-sk-version'] = version();
    }
    return $attrs;
}
add_filter( 'wp_inline_script_attributes', __NAMESPACE__ . '\script_attributes' );
add_filter( 'wp_script_attributes', __NAMESPACE__ . '\script_attributes' );

add_action( 'rest_api_init', function () {
    register_rest_route( 'schedulekit/v1', '/live', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => function () {
            $result = snapshot( get_option( 'schedulekit_schedule', [] ), microtime( true ) );
            return new \WP_REST_Response( $result, 200, [
                'Cache-Control' => 'private, no-store, max-age=0, must-revalidate',
                'CDN-Cache-Control' => 'no-store',
            ] );
        },
    ] );
} );
