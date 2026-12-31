<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

function check( $condition, string $message ) {
    if ( ! $condition ) {
        throw new \InvalidArgumentException( $message );
    }
}

function choice( string $value, array $keys ): string {
    check( in_array( $value, $keys, true ), __( '選項無效。', 'schedulekit' ) );
    return $value;
}

function url( string $value, bool $local = false ): string {
    $value = trim( $value );
    if ( '' === $value && ! $local ) {
        return '';
    }
    $reason = __( '連結須為有效的 HTTP、HTTPS 網址或以 / 開頭的本站路徑。', 'schedulekit' );
    check( ! preg_match( '/[\x00-\x20\\\\]/', $value ) && ! str_starts_with( $value, '//' ), $reason );
    if ( str_starts_with( $value, '/' ) ) {
        $value = wp_parse_url( home_url(), PHP_URL_SCHEME ) . '://' . wp_parse_url( home_url(), PHP_URL_HOST )
            . ( wp_parse_url( home_url(), PHP_URL_PORT ) ? ':' . wp_parse_url( home_url(), PHP_URL_PORT ) : '' ) . $value;
    }
    $parsed = wp_parse_url( $value );
    check( isset( $parsed['host'], $parsed['scheme'] ) && ! isset( $parsed['user'] )
        && in_array( $parsed['scheme'], [ 'https', 'http' ], true ), $reason );
    if ( $local ) {
        $home = wp_parse_url( home_url() );
        foreach ( [ 'scheme', 'host', 'port' ] as $key ) {
            check( ( $parsed[ $key ] ?? null ) === ( $home[ $key ] ?? null ), __( '請使用本站前台網址。', 'schedulekit' ) );
        }
        check( ! preg_match( '~/(wp-admin|wp-login\.php)(/|$)~i', rawurldecode( $parsed['path'] ?? '' ) ), $reason );
    }
    return esc_url_raw( $value, [ 'http', 'https' ] );
}

function read_asset( array $data, array $fields ): array {
    $asset = [];
    foreach ( $fields as $key ) {
        $value = trim( $data[ $key ] ?? '' );
        if ( '' === $value ) {
            continue;
        }
        switch ( $key ) {
            case 'image':
                $value = absint( $value );
                check( wp_attachment_is_image( $value ) && wp_get_attachment_image_url( $value, 'full' )
                    && current_user_can( 'read_post', $value ), __( '請從媒體庫選取可用的圖片。', 'schedulekit' ) );
                break;
            case 'link':
                $value = url( $value );
                break;
            case 'visibility':
                choice( $value, [ 'hide', 'show' ] );
                break;
            case 'position':
                choice( $value, [ 'center', 'top', 'bottom', 'left', 'right' ] );
                break;
            default:
                $value = sanitize_text_field( $value );
        }
        $asset[ $key ] = $value;
    }
    if ( in_array( 'link', $fields, true ) && ! empty( $data['blank'] ) ) {
        $asset['blank'] = true;
    }
    return $asset;
}

function read_slot( array $data, array $slots, int $id ): array {
    $kind = choice( $data['kind'], [ 'image', 'background', 'element' ] );
    $allowed = [ 'text', 'link', 'visibility' ];
    if ( 'element' !== $kind ) {
        $allowed[] = 'image';
        $allowed[] = 'image' === $kind ? 'alt' : 'position';
    }
    $fields = array_values( array_intersect( $allowed, $data['fields'] ?? [] ) );
    $selector = trim( $data['selector'] );
    $tag = sanitize_key( $data['tag'] );
    check( $fields && $tag && $selector && strlen( $selector ) <= 1024 && ! preg_match( '/[{};<\x00-\x1f]/', $selector )
        && '1' === $data['verified'], __( '請先在選取器中驗證唯一元素並勾選允許替換的內容。', 'schedulekit' ) );
    $device = choice( $data['device'], [ 'all', 'desktop', 'tablet', 'mobile' ] );
    [ $source, $target ] = read_source( $data, true );
    $scope = choice( $data['scope'], array_keys( scopes() ) );
    check( 'instances' !== $scope || in_array( $source['type'] ?? '', SHARED_TYPES, true ), __( '請選擇共用區塊或範本。', 'schedulekit' ) );
    $urls = [ $target ];
    if ( 'multi' === $scope ) {
        foreach ( preg_split( '/\R/', trim( $data['more'] ), -1, PREG_SPLIT_NO_EMPTY ) as $value ) {
            $urls[] = url( $value, true );
        }
    }
    foreach ( $slots as $key => $other ) {
        if ( $key === $id || $other['selector'] !== $selector ) {
            continue;
        }
        $same_device = $device === $other['device'] || 'all' === $device || 'all' === $other['device'];
        if ( 'instances' === $scope && 'instances' === $other['scope'] && $source['id'] !== $other['source']['id'] ) continue;
        $same_page = 'site' === $scope || 'site' === $other['scope'] || array_intersect( $urls, $other['urls'] )
            || ( 'instances' === $scope && 'instances' === $other['scope'] )
            || ( $scope === $other['scope'] && in_array( $scope, [ 'product', 'post', 'page' ], true ) );
        check( ! $same_device || ! $same_page, sprintf( __( '已綁定於「%s」。', 'schedulekit' ), $other['name'] ) );
    }
    $original = [
        'image' => esc_url_raw( $data['original_image'], [ 'http', 'https' ] ),
        'link' => esc_url_raw( $data['original_link'], [ 'http', 'https' ] ),
        'text' => sanitize_text_field( $data['original_text'] ),
        'width' => absint( $data['width'] ), 'height' => absint( $data['height'] ),
    ];
    return compact( 'kind', 'fields', 'selector', 'tag', 'device', 'scope', 'urls', 'original', 'source' );
}

function read_campaign( array $data, array $slots ): array {
    $start = timestamp( $data['start'] );
    $end = timestamp( $data['end'] );
    check( $end > $start, __( '結束時間須晚於開始時間。', 'schedulekit' ) );
    [ $source, $link ] = read_source( $data, false );
    $assets = [];
    foreach ( $data['assets'] ?? [] as $id => $raw ) {
        if ( empty( $raw['use'] ) ) {
            continue;
        }
        check( isset( $slots[ $id ] ), __( '版位已刪除，請重新載入。', 'schedulekit' ) );
        $fields = $slots[ $id ]['fields'];
        $asset = read_asset( $raw, $fields );
        check( material( $asset, $slots[ $id ], $link ), sprintf( __( '請填寫「%s」的活動素材或連結。', 'schedulekit' ), $slots[ $id ]['name'] ) );
        $assets[ $id ] = $asset;
    }
    check( $assets, __( '請至少選取一個版位。', 'schedulekit' ) );
    return compact( 'start', 'end', 'link', 'assets', 'source' ) + [
        'priority' => (int) $data['priority'],
        'notes' => sanitize_textarea_field( $data['notes'] ),
    ];
}

function read_record( array $data, array $slots, int $id ): array {
    $name = sanitize_text_field( $data['name'] );
    check( '' !== $name, __( '請填寫名稱。', 'schedulekit' ) );
    return [ 'name' => $name ] + ( SLOT === $data['type'] ? read_slot( $data, $slots, $id ) : read_campaign( $data, $slots ) );
}
