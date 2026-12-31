<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/input.php';
require_once __DIR__ . '/views.php';

function admin_link( string $page, array $args = [] ): string {
    return add_query_arg( [ 'page' => $page ] + $args, admin_url( 'admin.php' ) );
}

add_action( 'admin_menu', function () {
    $title = __( '活動排程', 'schedulekit' );
    add_menu_page( $title, $title, CAP, 'schedulekit', __NAMESPACE__ . '\screen', 'dashicons-calendar-alt', 58 );
    foreach ( pages() as $slug => $name ) {
        add_submenu_page( 'schedulekit', $name, $name, CAP, $slug, __NAMESPACE__ . '\screen' );
    }
} );

add_action( 'admin_enqueue_scripts', function ( $hook ) {
    if ( ! str_contains( $hook, 'schedulekit' ) || ! current_user_can( CAP ) ) {
        return;
    }
    $base = plugin_dir_url( __DIR__ ) . 'assets/';
    wp_enqueue_style( 'schedulekit', $base . 'admin.css', [], version() );
    if ( isset( $_GET['edit'] ) || 'schedulekit-preview' === ( $_GET['page'] ?? '' ) ) {
        if ( isset( $_GET['edit'] ) ) {
            wp_enqueue_media();
        }
        engine();
        wp_enqueue_script( 'schedulekit-admin', $base . 'admin.js', [ 'schedulekit-engine' ], version(), true );
        wp_localize_script( 'schedulekit-admin', 'skLabels', [
            'ok' => __( '正常', 'schedulekit' ), 'missing' => __( '找不到元素', 'schedulekit' ),
            'multiple' => __( '多重匹配', 'schedulekit' ), 'changed' => __( '類型或內容結構已變更', 'schedulekit' ),
            'rebind' => __( '舊版選取器無法辨識原本的 Elementor 元件，已停止替換。請重新點選正確元件並儲存版位。', 'schedulekit' ),
            'invalid' => __( '選取器無效', 'schedulekit' ), 'failed' => __( '圖片載入失敗', 'schedulekit' ),
            'weak' => __( '此定位依賴結構或動態屬性，改版後請重新檢查。', 'schedulekit' ),
            'select' => __( '選取圖片', 'schedulekit' ), 'matches' => __( '匹配數量', 'schedulekit' ),
            'size' => __( '與版位尺寸不同，請確認裁切效果。', 'schedulekit' ),
            'page' => __( '請確認為可嵌入的本站前台頁面，且與後台同源。', 'schedulekit' ),
            'pick' => __( '點選模式', 'schedulekit' ), 'interact' => __( '正常互動', 'schedulekit' ),
            'none' => __( '原始內容或指定預設素材', 'schedulekit' ),
            'error' => __( '預覽讀取失敗，請重新整理。', 'schedulekit' ),
            'overlap' => __( '排程重疊，請確認優先順序', 'schedulekit' ),
        ] );
    }
} );

function authorize() {
    if ( ! current_user_can( CAP ) ) {
        wp_die( esc_html__( '沒有權限。', 'schedulekit' ), '', [ 'response' => 403 ] );
    }
    check_admin_referer( 'schedulekit_write' );
}

function persist( string $type, int $id, array $record ): int {
    $post = wp_insert_post( wp_slash( [
        'ID' => $id, 'post_title' => $record['name'], 'post_type' => $type, 'post_status' => 'private',
    ] ), true );
    check( ! is_wp_error( $post ), __( '儲存失敗。', 'schedulekit' ) );
    update_post_meta( $post, '_sk_data', wp_slash( $record ) );
    check( get_post_meta( $post, '_sk_data', true ) === $record, __( '未能儲存設定。', 'schedulekit' ) );
    return $post;
}

add_action( 'admin_post_schedulekit_save', function () {
    authorize();
    $data = wp_unslash( $_POST );
    try {
        $type = choice( $data['type'], [ SLOT, CAMPAIGN ] );
        $id = absint( $data['id'] );
        $op = $data['op'];
        $slots = records( SLOT );
        $campaigns = records( CAMPAIGN );
        $record = ( SLOT === $type ? $slots : $campaigns )[ $id ] ?? null;
        check( ! $id || $record, __( '找不到指定的資料。', 'schedulekit' ) );
        if ( in_array( $op, [ 'live', 'draft', 'paused' ], true ) ) {
            $record = read_record( $data, $slots, $id ) + [ 'state' => $op ];
        } else {
            check( $record, __( '找不到指定的資料。', 'schedulekit' ) );
            if ( 'delete' === $op ) {
                if ( SLOT === $type ) {
                    foreach ( $campaigns as $campaign ) {
                        check( ! isset( $campaign['assets'][ $id ] ), __( '請先移除此版位的關聯活動。', 'schedulekit' ) );
                    }
                }
                check( wp_delete_post( $id, true ), __( '刪除失敗。', 'schedulekit' ) );
                $record = null;
            } elseif ( 'toggle' === $op ) {
                $record['state'] = 'live' === $record['state'] ? 'paused' : 'live';
            } elseif ( 'copy' === $op && CAMPAIGN === $type ) {
                $id = 0;
                $record['state'] = 'draft';
                $record['name'] .= __( '（副本）', 'schedulekit' );
            } elseif ( 'start' === $op && CAMPAIGN === $type && $record['end'] > time() ) {
                $record['start'] = time();
                $record['state'] = 'live';
            } elseif ( 'end' === $op && CAMPAIGN === $type && $record['start'] < time() ) {
                $record['end'] = time();
            } else {
                throw new \InvalidArgumentException( __( '操作無效。', 'schedulekit' ) );
            }
        }
        if ( $record ) {
            persist( $type, $id, $record );
        }
        rebuild();
        wp_safe_redirect( admin_link( SLOT === $type ? 'schedulekit-slots' : 'schedulekit-campaigns', [ 'saved' => 1 ] ) );
        exit;
    } catch ( \InvalidArgumentException $e ) {
        wp_die( esc_html( $e->getMessage() ), '', [ 'response' => 400, 'back_link' => true ] );
    }
} );

add_action( 'wp_ajax_schedulekit_preview', function () {
    authorize();
    $data = wp_unslash( $_POST );
    try {
        $slots = records( SLOT );
        $campaigns = records( CAMPAIGN );
        $id = absint( $data['id'] );
        if ( isset( $data['assets'] ) || isset( $data['name'] ) ) {
            $id = $id ?: PHP_INT_MAX;
            $campaigns[ $id ] = read_record( [ 'type' => CAMPAIGN ] + $data, $slots, $id );
        }
        if ( $id ) {
            check( isset( $campaigns[ $id ] ), __( '找不到活動。', 'schedulekit' ) );
            $campaigns[ $id ]['state'] = 'live';
        }
        $time = timestamp( $data['at'] );
        $result = snapshot( compile_schedule( $slots, $campaigns ), $time, true );
        wp_send_json_success( $result );
    } catch ( \InvalidArgumentException $e ) {
        wp_send_json_error( $e->getMessage() );
    }
} );
