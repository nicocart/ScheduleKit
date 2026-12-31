<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

// Keep cached HTML independent of campaign dates and unpublished artwork.
function image_targets( array $slots ): array {
    $targets = [];
    foreach ( $slots as $slot ) {
        // Shared menus may be inserted after load. Never hide their selectors globally.
        if ( 'instances' === $slot['scope'] || 'live' !== $slot['state'] || ! in_array( 'image', $slot['fields'], true ) ) {
            continue;
        }
        // Only simple, stable selectors can be used safely before the DOM is available.
        if ( ! preg_match( '/^(?:#[a-z_][\w-]*|\.elementor-element-[a-z0-9]+(?: img)?|\[data-(?:slot|schedulekit|banner|testid)="[\w-]+"\])$/iD', $slot['selector'] ) ) {
            continue;
        }
        $targets[] = [
            'selector' => $slot['selector'], 'device' => $slot['device'], 'kind' => $slot['kind'],
            'scope' => $slot['scope'], 'urls' => $slot['urls'], 'tag' => $slot['tag'],
            'original' => $slot['original']['image'],
        ];
    }
    return $targets;
}

function matches_request( array $target ): bool {
    if ( 'site' === $target['scope'] ) return true;
    if ( in_array( $target['scope'], [ 'page', 'post', 'product' ], true ) ) {
        return is_singular( $target['scope'] );
    }
    $path = untrailingslashit( wp_parse_url( wp_unslash( $_SERVER['REQUEST_URI'] ), PHP_URL_PATH ) );
    foreach ( $target['urls'] as $url ) {
        $base = untrailingslashit( wp_parse_url( $url, PHP_URL_PATH ) ?? '' );
        if ( 'path' === $target['scope'] ) return str_starts_with( $path . '/', $base . '/' );
        if ( $path !== $base ) continue;
        parse_str( wp_parse_url( $url, PHP_URL_QUERY ) ?? '', $query );
        foreach ( array_merge( array_keys( $query ), [ 'page_id', 'p', 'post_type', 'product', 's', 'cat', 'category_name', 'product_cat', 'cms_block', 'elementor_library' ] ) as $key ) {
            if ( ( $query[ $key ] ?? null ) !== ( $_GET[ $key ] ?? null ) ) continue 2;
        }
        return true;
    }
    return false;
}

function elementor_images( array $elements, array $selectors ): array {
    $images = [];
    foreach ( $elements as $element ) {
        $settings = $element['settings'] ?? [];
        $anchor = '.elementor-element-' . $element['id'];
        if ( isset( $selectors[ $anchor ] ) || isset( $selectors[ $anchor . ' img' ] )
            || isset( $selectors[ '#' . ( $settings['_element_id'] ?? '' ) ] ) ) {
            foreach ( [ 'background_image', 'background_image_tablet', 'background_image_mobile', 'image' ] as $key ) {
                if ( ! empty( $settings[ $key ]['url'] ) ) $images[] = $settings[ $key ]['url'];
            }
        }
        if ( ! empty( $element['elements'] ) ) {
            $images = array_merge( $images, elementor_images( $element['elements'], $selectors ) );
        }
    }
    return $images;
}

function remove_image_preloads( string $html, array $images ): string {
    $tags = new \WP_HTML_Tag_Processor( $html );
    while ( $tags->next_tag() ) {
        if ( 'BODY' === $tags->get_tag() ) break;
        if ( 'LINK' === $tags->get_tag() && 'preload' === $tags->get_attribute( 'rel' )
            && 'image' === $tags->get_attribute( 'as' )
            && in_array( $tags->get_attribute( 'href' ), $images, true ) ) {
            $tags->remove_attribute( 'rel' );
            $tags->remove_attribute( 'fetchpriority' );
        }
    }
    return $tags->get_updated_html();
}

function prepare_images(): array {
    $targets = get_option( 'schedulekit_image_targets', false );
    if ( false === $targets ) {
        $targets = image_targets( records( SLOT ) );
        update_option( 'schedulekit_image_targets', $targets, true );
    }
    $targets = array_filter( $targets, __NAMESPACE__ . '\matches_request' );
    if ( ! $targets ) return [];

    $images = array_column( $targets, 'original' );
    if ( is_singular() && defined( 'ELEMENTOR_VERSION' ) ) {
        $data = json_decode( get_post_meta( get_queried_object_id(), '_elementor_data', true ), true );
        if ( is_array( $data ) ) {
            $images = array_merge( $images, elementor_images( $data, array_column( $targets, null, 'selector' ) ) );
        }
    }
    $images = array_filter( $images );
    add_filter( 'wp_preload_resources', static function ( $resources ) use ( $images ) {
        return array_filter( $resources, static fn( $r ) => 'image' !== ( $r['as'] ?? '' ) || ! in_array( $r['href'] ?? '', $images, true ) );
    } );
    add_filter( 'flying_press_optimization:after', static fn( $html ) => remove_image_preloads( $html, $images ) );

    return array_values( array_map( static fn( $t ) => [ $t['selector'], $t['device'], $t['kind'], $t['tag'] ], $targets ) );
}
