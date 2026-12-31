<?php
if ( PHP_SAPI !== 'cli' ) exit;
define( 'ABSPATH', __DIR__ );
define( 'ScheduleKit\PLUGIN_FILE', 'schedulekit/schedulekit.php' );
function add_filter( $name, $callback ) { $GLOBALS['filters'][ $name ] = $callback; }
function plugin_basename( $file ) { return $file; }
function get_site_transient( $name ) { return $GLOBALS['offers']; }
function download_url( $url ) {
    $path = tempnam( sys_get_temp_dir(), 'sk_test_' );
    file_put_contents( $path, 'package' );
    return $path;
}
function wp_delete_file( $path ) { unlink( $path ); }
function is_wp_error( $obj ) { return $obj instanceof WP_Error; }
function __( $msg ) { return $msg; }
class WP_Error { public function __construct( public string $code ) {} }
require dirname( __DIR__ ) . '/includes/updates.php';

function release( $version ) {
    return [
        'tag_name' => 'v' . $version,
        'prerelease' => str_contains( $version, '-rc.' ),
        'assets' => [ [
            'browser_download_url' => ScheduleKit\REPOSITORY . "/releases/download/v$version/schedulekit-$version.zip",
            'digest' => 'sha256:' . hash( 'sha256', 'package' ),
        ] ],
    ];
}
function expect( $condition ) {
    if ( ! $condition ) throw new RuntimeException( 'Unexpected update result' );
}

$invalid = release( '2.0.1' );
$next = release( '1.0.0-rc.3' );
$alias = $next['assets'][0];
$alias['browser_download_url'] = ScheduleKit\REPOSITORY . '/releases/download/v1.0.0-rc.3/schedulekit.zip';
array_unshift( $next['assets'], $alias );
expect( ScheduleKit\release_update( [ $next ], '1.0.0-rc.2' )['package'] === $next['assets'][1]['browser_download_url'] );
$next['assets'][1]['browser_download_url'] = ScheduleKit\REPOSITORY . '/releases/download/v1.0.0-rc.3/schedulekit-1.0.0-rc.2.zip';
expect( ! isset( ScheduleKit\release_update( [ $next ], '1.0.0-rc.2' )['package'] ) );
$invalid['assets'][0]['browser_download_url'] = 'https://example.org/schedulekit.zip';
$releases = [ release( '1.0.0' ), release( '1.1.0-rc.3' ), $invalid, [ 'draft' => true ] + release( '2.0.2' ) ];
expect( ScheduleKit\release_update( $releases, '1.0.0-rc.2' )['version'] === '1.1.0-rc.3' );
expect( ! isset( ScheduleKit\release_update( $releases, '1.0.0' )['package'] ) );
expect( ScheduleKit\release_update( [ release( '1.0.0' ) ], '1.0.0-rc.2' )['version'] === '1.0.0' );
expect( $filters['update_plugins_github.com']( false, [], 'unrelated/plugin.php' ) === false );
$file = ScheduleKit\PLUGIN_FILE;
$offer = (object) ScheduleKit\release_update( $releases, '0.9.0' );
$offers = (object) [ 'response' => [ $file => $offer ] ];
$extra = [ 'action' => 'update', 'plugin' => $file ];
$download = $filters['upgrader_pre_download'];
expect( false === $download( false, 'other.zip', null, [] ) );
$zip = $download( false, $offer->package, null, $extra );
expect( is_file( $zip ) );
unlink( $zip );
$offer->schedulekit_sha256 = str_repeat( '0', 64 );
expect( 'schedulekit_digest' === $download( false, $offer->package, null, $extra )->code );
echo "Update checks passed\n";
