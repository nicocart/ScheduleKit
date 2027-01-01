<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/input.php';
require_once __DIR__ . '/sources.php';
require_once __DIR__ . '/views.php';

function admin_link( string $page, array $args = [] ): string {
    return add_query_arg( [ 'page' => $page ] + $args, admin_url( 'admin.php' ) );
}

function refresh_pages( array $urls ) {
    if ( ! is_callable( [ \FlyingPress\Purge::class, 'purge_urls' ] ) ) return;
    $pages = [];
    foreach ( array_unique( $urls ) as $url ) {
        $path = urldecode( wp_parse_url( $url, PHP_URL_PATH ) ?? '/' );
        // FlyingPress builds a filesystem glob from the decoded URL path.
        if ( wp_parse_url( $url, PHP_URL_HOST ) === wp_parse_url( home_url(), PHP_URL_HOST )
            && ! in_array( '..', explode( '/', $path ), true ) && false === strpbrk( $path, "\0*?[]\\" ) ) {
            $pages[] = $url;
        }
    }
    if ( $pages ) \FlyingPress\Purge::purge_urls( $pages );
}

add_action( 'admin_init', function () {
    if ( ! current_user_can( CAP ) || wp_doing_ajax() || get_option( 'schedulekit_installed_version' ) === version() ) return;
    $slots = records( SLOT );
    update_option( 'schedulekit_image_targets', image_targets( $slots ), true );
    refresh_pages( array_merge( ...array_column( $slots, 'urls' ) ) );
    update_option( 'schedulekit_installed_version', version(), false );
} );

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
        if ( isset( $_GET['edit'] ) && 'schedulekit-campaigns' === $_GET['page'] ) {
            wp_enqueue_media();
        }
        engine();
        if ( 'schedulekit-slots' !== $_GET['page'] ) {
            wp_enqueue_script( 'schedulekit-guest', $base . 'guest.js', [], version(), true );
            wp_enqueue_script( 'schedulekit-controls', $base . 'preview-controls.js', [], version(), true );
        }
        if ( isset( $_GET['edit'] ) ) {
            wp_enqueue_script( 'schedulekit-sources', $base . 'sources.js', [], version(), true );
            wp_localize_script( 'schedulekit-sources', 'skSources', [
                'loading' => __( '搜尋中…', 'schedulekit' ),
                'empty' => __( '找不到符合的內容，請換個關鍵字。', 'schedulekit' ),
                'error' => __( '搜尋失敗，請重新搜尋或改用自訂網址。', 'schedulekit' ),
                'choose' => __( '請從結果選取內容。', 'schedulekit' ),
                'shared' => SHARED_TYPES,
                'home' => home_url( '/' ),
            ] );
        }
        wp_enqueue_script( 'schedulekit-admin', $base . 'admin.js', [ 'schedulekit-engine' ], version(), true );
        wp_localize_script( 'schedulekit-admin', 'skLabels', [
            'ok' => __( '正常', 'schedulekit' ), 'missing' => __( '找不到元素', 'schedulekit' ),
            'multiple' => __( '多重匹配', 'schedulekit' ), 'changed' => __( '類型或內容結構已變更', 'schedulekit' ),
            'rebind' => __( '舊版選取器無法辨識原本的 Elementor 元件，已停止替換。請重新點選正確元件並儲存版位。', 'schedulekit' ),
            'outside' => __( '請選取指定區塊內的元素。若沒有 Elementor 區塊標記，請改用自訂網址綁定。', 'schedulekit' ),
            'loading' => __( '正在載入頁面，請稍候…', 'schedulekit' ),
            'marquee' => __( '跑馬燈 · 已選取 1 則訊息，兩份循環內容會同步更新', 'schedulekit' ),
            'marqueeAmbiguous' => __( '跑馬燈包含多則訊息或副本不一致，請確認內容後重新選取。', 'schedulekit' ),
            'invalid' => __( '選取器無效', 'schedulekit' ), 'failed' => __( '圖片載入失敗', 'schedulekit' ),
            'weak' => __( '此定位依賴結構或動態屬性，改版後請重新檢查。', 'schedulekit' ),
            'select' => __( '選取圖片', 'schedulekit' ), 'matches' => __( '匹配數量', 'schedulekit' ),
            'size' => __( '與版位尺寸不同，請確認裁切效果。', 'schedulekit' ),
            'page' => __( '請確認為可嵌入的本站前台頁面，且與後台同源。', 'schedulekit' ),
            'guestError' => __( '無法取得訪客頁面。請填入本站可公開瀏覽的完整網址，並確認沒有重新導向。', 'schedulekit' ),
            'guestLogin' => __( '頁面含有登入資訊，已停止預覽。請檢查網站快取。', 'schedulekit' ),
            'guestMissing' => __( '未找到版位，請改用實際顯示此內容的公開頁面。', 'schedulekit' ),
            'guestLink' => __( '預覽連結（不會跳轉）', 'schedulekit' ),
            'locate' => __( '定位版位', 'schedulekit' ),
            'notVisible' => __( '目前裝置看不到此版位，請切換裝置或預覽頁面。', 'schedulekit' ),
            'submenu' => __( '展開或收合子選單', 'schedulekit' ),
            'menuError' => __( '部分選單內容未能載入，請重新預覽。', 'schedulekit' ),
            'previous' => __( '上一張', 'schedulekit' ),
            'next' => __( '下一張', 'schedulekit' ),
            'pick' => __( '點選模式', 'schedulekit' ), 'interact' => __( '正常互動', 'schedulekit' ),
            'none' => __( '顯示原始頁面內容', 'schedulekit' ),
            'error' => __( '預覽讀取失敗，請重新整理。', 'schedulekit' ),
            'overlap' => __( '排程重疊，請確認優先順序', 'schedulekit' ),
            'emptyImage' => __( '請選擇活動圖片，或取消勾選這個版位。', 'schedulekit' ),
            'emptyAsset' => __( '請填寫要更換的內容或連結，或取消勾選這個版位。', 'schedulekit' ),
            'emptyRows' => __( '請勾選至少一個活動版位。', 'schedulekit' ),
            'saveError' => __( '未能確認儲存結果，請先查看活動列表。', 'schedulekit' ),
            'changeImage' => __( '更換圖片', 'schedulekit' ),
            'chooseImage' => __( '＋ 選擇圖片', 'schedulekit' ),
            'slotLink' => __( '本次使用版位專用連結', 'schedulekit' ),
            'sharedLink' => __( '本次使用活動共用連結', 'schedulekit' ),
            'originalLink' => __( '本次保留頁面目前的連結與開啟方式', 'schedulekit' ),
        ] );
    } elseif ( in_array( $_GET['page'] ?? '', [ 'schedulekit', 'schedulekit-campaigns', 'schedulekit-slots' ], true ) ) {
        wp_enqueue_script( 'schedulekit-cache', $base . 'cache-check.js', [], version(), true );
        wp_localize_script( 'schedulekit-cache', 'skCache', [
            'version' => version(),
            'saved' => isset( $_GET['saved'] ),
            'checking' => __( '正在讀取訪客頁面…', 'schedulekit' ),
            'missing' => __( '找不到排程腳本或介面設定。請先清除該頁的網站快取，再清除 CDN 快取後重測。', 'schedulekit' ),
            'old' => __( '頁面仍引用舊版腳本，請更新該頁快取。', 'schedulekit' ),
            'unknown' => __( '已找到排程腳本，但無法確認版本。更新外掛後請重新整理該頁快取。', 'schedulekit' ),
            'delayed' => __( '排程腳本可能延遲至互動後執行，請檢查 JavaScript 延遲設定。', 'schedulekit' ),
            'present' => __( '訪客頁面含排程腳本與介面設定。', 'schedulekit' ),
            'failed' => __( '無法讀取本站訪客頁面，請檢查網址或存取限制。', 'schedulekit' ),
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
        if ( SLOT === $type ) {
            refresh_pages( array_merge( $slots[ $id ]['urls'] ?? [], $record['urls'] ?? [] ) );
        }
        $location = admin_link( SLOT === $type ? 'schedulekit-slots' : 'schedulekit-campaigns', [ 'saved' => 1 ] );
        if ( isset( $data['sk_inline'] ) ) wp_send_json_success( $location );
        wp_safe_redirect( $location );
        exit;
    } catch ( \InvalidArgumentException $e ) {
        if ( isset( $data['sk_inline'] ) ) wp_send_json_error( $e->getMessage(), 400 );
        wp_die( esc_html( $e->getMessage() ), '', [ 'response' => 400, 'back_link' => true ] );
    }
} );

add_action( 'wp_ajax_schedulekit_preview', function () {
    authorize();
    nocache_headers();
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
        $result['selected'] = $id ? $campaigns[ $id ]['name'] : null;
        wp_send_json_success( $result );
    } catch ( \InvalidArgumentException $e ) {
        wp_send_json_error( $e->getMessage() );
    }
} );
