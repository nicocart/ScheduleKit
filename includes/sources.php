<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

const SHARED_TYPES = [ 'cms_block', 'elementor_library' ];
const TERM_TYPES = [ 'category', 'product_cat' ];

function source_types( bool $slot ): array {
    $types = [
        'home' => __( '首頁', 'schedulekit' ),
        'page' => __( '頁面', 'schedulekit' ),
        'post' => __( '文章', 'schedulekit' ),
        'category' => __( '文章分類', 'schedulekit' ),
    ];
    if ( $slot && post_type_exists( 'cms_block' ) ) $types['cms_block'] = __( 'HTML Blocks（共用區塊）', 'schedulekit' );
    if ( post_type_exists( 'product' ) ) $types['product'] = __( '商品', 'schedulekit' );
    if ( taxonomy_exists( 'product_cat' ) ) $types['product_cat'] = __( '商品分類', 'schedulekit' );
    if ( $slot && post_type_exists( 'elementor_library' ) ) $types['elementor_library'] = __( 'Elementor 範本', 'schedulekit' );
    $types['custom'] = __( '自訂網址', 'schedulekit' );
    return $types;
}

// Resolve the saved identity again on edit and submit, never trust a URL from a search result.
function source_item( string $type, int $id ): ?array {
    if ( 'home' === $type ) return [ 'id' => 0, 'title' => __( '首頁', 'schedulekit' ), 'url' => home_url( '/' ) ];
    if ( ! $id || 'custom' === $type ) return null;
    if ( in_array( $type, TERM_TYPES, true ) ) {
        $term = get_term( $id, $type );
        if ( ! $term || is_wp_error( $term ) ) return null;
        $title = $term->name;
        $url = get_term_link( $term );
    } else {
        $post = get_post( $id );
        if ( ! $post || $post->post_type !== $type || 'publish' !== $post->post_status || $post->post_password !== '' ) return null;
        $title = $post->post_title;
        $url = get_permalink( $post );
    }
    if ( ! $url || is_wp_error( $url ) ) return null;
    return [ 'id' => $id, 'title' => $title ?: __( '無標題', 'schedulekit' ), 'url' => $url ];
}

function search_sources( string $type, string $query ): array {
    $ids = [];
    $number = ltrim( $query, '#' );
    if ( ctype_digit( $number ) ) $ids[] = (int) $number;
    if ( in_array( $type, TERM_TYPES, true ) ) {
        $terms = get_terms( [
            'taxonomy' => $type, 'hide_empty' => false, 'search' => $query, 'number' => 15,
        ] );
        if ( is_wp_error( $terms ) ) throw new \InvalidArgumentException( $terms->get_error_message() );
        $ids = array_merge( $ids, wp_list_pluck( $terms, 'term_id' ) );
    } else {
        if ( str_contains( $query, '-' ) ) {
            $by_slug = get_page_by_path( $query, OBJECT, [ $type ] );
            if ( $by_slug ) $ids[] = $by_slug->ID;
        }
        $posts = get_posts( [
            'post_type' => $type, 'post_status' => 'publish', 'has_password' => false,
            's' => $query, 'search_columns' => [ 'post_title' ], 'numberposts' => 15,
            'orderby' => $query === '' ? 'modified' : 'title', 'order' => $query === '' ? 'DESC' : 'ASC',
            'update_post_meta_cache' => false, 'update_post_term_cache' => false,
        ] );
        $ids = array_merge( $ids, wp_list_pluck( $posts, 'ID' ) );
    }
    $results = [];
    foreach ( array_unique( $ids ) as $id ) {
        $item = source_item( $type, $id );
        if ( $item ) $results[] = $item;
        if ( count( $results ) === 15 ) break;
    }
    return $results;
}

add_action( 'wp_ajax_schedulekit_search', function () {
    authorize();
    $type = sanitize_key( $_POST['source_type'] ?? '' );
    $slot = SLOT === ( $_POST['type'] ?? '' );
    if ( ! isset( source_types( $slot )[ $type ] ) || in_array( $type, [ 'home', 'custom' ], true ) ) {
        wp_send_json_error( __( '無效的來源類型。', 'schedulekit' ), 400 );
    }
    try {
        wp_send_json_success( search_sources( $type, sanitize_text_field( wp_unslash( $_POST['q'] ?? '' ) ) ) );
    } catch ( \InvalidArgumentException $e ) {
        wp_send_json_error( $e->getMessage(), 400 );
    }
} );

function read_source( array $data, bool $slot ): array {
    $type = choice( $data['source_type'] ?? 'custom', array_keys( source_types( $slot ) ) );
    $id = absint( $data['source_id'] ?? 0 );
    if ( 'custom' === $type || ( ! $slot && ! $id && 'home' !== $type ) ) {
        return [ null, url( $data[ $slot ? 'target' : 'link' ], $slot ) ];
    }
    $item = source_item( $type, $id );
    check( $item, __( '請重新搜尋並選取有效的內容。', 'schedulekit' ) );
    return [ [ 'type' => $type, 'id' => $item['id'] ], url( $item['url'], true ) ];
}
