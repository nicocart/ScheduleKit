<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

const REPOSITORY = 'https://github.com/nicocart/ScheduleKit';

function release_update( array $releases, string $installed ): array {
    $best = [ 'version' => $installed, 'url' => REPOSITORY . '/releases' ];
    foreach ( $releases as $release ) {
        $tag = $release['tag_name'] ?? '';
        if ( ! empty( $release['draft'] ) || ! preg_match( '/^v(\d+\.\d+\.\d+(-rc\.\d+)?)$/D', $tag, $parts ) ) {
            continue;
        }
        if ( ( ! empty( $release['prerelease'] ) || isset( $parts[2] ) ) && ! str_contains( $installed, '-rc.' ) ) {
            continue;
        }
        if ( ! version_compare( $parts[1], $best['version'], '>' ) ) {
            continue;
        }
        $package = REPOSITORY . "/releases/download/$tag/schedulekit-{$parts[1]}.zip";
        foreach ( $release['assets'] ?? [] as $asset ) {
            if ( ( $asset['browser_download_url'] ?? '' ) === $package
                && preg_match( '/^sha256:([a-f0-9]{64})$/D', $asset['digest'] ?? '', $match ) ) {
                $best = [
                    'version' => $parts[1],
                    'url' => REPOSITORY . "/releases/tag/$tag",
                    'package' => $package,
                    'schedulekit_sha256' => $match[1],
                ];
                break;
            }
        }
    }
    return $best + [ 'slug' => 'schedulekit' ];
}

add_filter( 'update_plugins_github.com', function ( $update, $plugin, $file ) {
    if ( $file !== plugin_basename( PLUGIN_FILE ) || $plugin['UpdateURI'] !== REPOSITORY ) {
        return $update;
    }
    $endpoint = 'https://api.github.com/repos/nicocart/ScheduleKit/releases';
    if ( ! str_contains( $plugin['Version'], '-rc.' ) ) {
        $endpoint .= '/latest';
    }
    $response = wp_safe_remote_get( $endpoint, [
        'timeout' => 8,
        'headers' => [ 'Accept' => 'application/vnd.github+json' ],
    ] );
    if ( 200 !== wp_remote_retrieve_response_code( $response ) ) {
        return $update;
    }
    $data = json_decode( wp_remote_retrieve_body( $response ), true );
    if ( ! is_array( $data ) ) {
        return $update;
    }
    return release_update( isset( $data['tag_name'] ) ? [ $data ] : $data, $plugin['Version'] );
}, 10, 3 );

add_filter( 'plugins_api', function ( $result, $action, $args ) {
    if ( 'plugin_information' !== $action || 'schedulekit' !== ( $args->slug ?? '' ) ) {
        return $result;
    }
    $file = plugin_basename( PLUGIN_FILE );
    $offer = get_site_transient( 'update_plugins' )->response[ $file ] ?? null;
    $url = $offer->url ?? REPOSITORY . '/releases';
    return (object) [
        'name' => 'ScheduleKit', 'slug' => 'schedulekit', 'external' => true,
        'author' => get_file_data( PLUGIN_FILE, [ 'author' => 'Author' ] )['author'],
        'version' => $offer->new_version ?? version(), 'homepage' => REPOSITORY,
        'download_link' => $offer->package ?? '',
        'sections' => [
            'description' => __( '視覺化綁定網站版位，依網站時區自動切換活動素材。', 'schedulekit' ),
            'changelog' => '<a href="' . esc_url( $url ) . '" target="_blank" rel="noopener">' . esc_html__( '在 GitHub 查看版本說明', 'schedulekit' ) . '</a>',
        ],
    ];
}, 10, 3 );

add_filter( 'upgrader_pre_download', function ( $reply, $package, $upgrader, $extra ) {
    $file = plugin_basename( PLUGIN_FILE );
    if ( false !== $reply || ( $extra['plugin'] ?? '' ) !== $file || ( $extra['action'] ?? '' ) !== 'update' ) {
        return $reply;
    }
    $update = get_site_transient( 'update_plugins' )->response[ $file ] ?? null;
    if ( empty( $update->schedulekit_sha256 ) || $update->package !== $package ) {
        return new \WP_Error( 'schedulekit_metadata', __( '請重新檢查 ScheduleKit 更新。', 'schedulekit' ) );
    }
    $zip = download_url( $package );
    if ( is_wp_error( $zip ) ) {
        return $zip;
    }
    if ( hash_file( 'sha256', $zip ) !== $update->schedulekit_sha256 ) {
        wp_delete_file( $zip );
        return new \WP_Error( 'schedulekit_digest', __( 'ScheduleKit 更新檔驗證失敗，已取消安裝。', 'schedulekit' ) );
    }
    return $zip;
}, 10, 4 );
