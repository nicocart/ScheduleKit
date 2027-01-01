<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

function pages(): array {
    return [
        'schedulekit' => __( '總覽', 'schedulekit' ),
        'schedulekit-campaigns' => __( '活動管理', 'schedulekit' ),
        'schedulekit-slots' => __( '版位管理', 'schedulekit' ),
        'schedulekit-preview' => __( '預覽工具', 'schedulekit' ),
        'schedulekit-settings' => __( '系統設定', 'schedulekit' ),
    ];
}

function devices(): array {
    return [
        'all' => __( '全部裝置', 'schedulekit' ), 'desktop' => __( '電腦', 'schedulekit' ),
        'tablet' => __( '平板', 'schedulekit' ), 'mobile' => __( '手機', 'schedulekit' ),
    ];
}

function scopes(): array {
    return [
        'instances' => __( '所有引用此區塊或範本的位置', 'schedulekit' ),
        'single' => __( '僅指定頁面', 'schedulekit' ), 'multi' => __( '多個指定頁面', 'schedulekit' ),
        'site' => __( '全站', 'schedulekit' ), 'path' => __( '指定路徑及子路徑', 'schedulekit' ),
        'product' => __( '商品頁', 'schedulekit' ), 'post' => __( '文章', 'schedulekit' ), 'page' => __( '所有頁面', 'schedulekit' ),
    ];
}

function fields(): array {
    return [
        'image' => __( '圖片', 'schedulekit' ), 'link' => __( '跳轉連結', 'schedulekit' ),
        'text' => __( '文字', 'schedulekit' ), 'visibility' => __( '顯示與隱藏', 'schedulekit' ),
        'alt' => __( '替代文字', 'schedulekit' ), 'position' => __( '背景位置', 'schedulekit' ),
    ];
}

function status( array $item ): string {
    if ( 'draft' === $item['state'] ) return __( '草稿', 'schedulekit' );
    if ( 'paused' === $item['state'] ) return __( '已暫停', 'schedulekit' );
    if ( ! isset( $item['start'] ) ) return __( '已啟用', 'schedulekit' );
    if ( $item['start'] > time() ) return __( '未開始', 'schedulekit' );
    return $item['end'] > time() ? __( '進行中', 'schedulekit' ) : __( '已結束', 'schedulekit' );
}

function input( $name, $value, $label = '', $type = 'text', $required = false ) {
    if ( $label ) echo '<label>' . esc_html( $label );
    printf( '<input type="%s" name="%s" value="%s" %s %s>', esc_attr( $type ), esc_attr( $name ), esc_attr( $value ), $required ? 'required' : '', 'datetime-local' === $type ? 'step="1"' : '' );
    if ( $label ) echo '</label>';
}

function dropdown( $name, $options, $value, $label = '' ) {
    echo '<label>' . esc_html( $label ) . '<select name="' . esc_attr( $name ) . '">';
    foreach ( $options as $key => $caption ) {
        printf( '<option value="%s" %s>%s</option>', esc_attr( $key ), selected( $value, $key, false ), esc_html( $caption ) );
    }
    echo '</select></label>';
}

function button( $label, $action, $primary = false, $submit = false ) {
    $attr = $submit ? 'type="submit" name="op" value="' : 'type="button" data-do="';
    echo '<button class="button ' . ( $primary ? 'button-primary' : '' ) . '" ' . $attr . esc_attr( $action ) . '">' . esc_html( $label ) . '</button> ';
}

function link_to( $label, $page, $args = [], $class = '' ) {
    printf( '<a class="%s" href="%s">%s</a> ', esc_attr( $class ), esc_url( admin_link( $page, $args ) ), esc_html( $label ) );
}

function form_start( $type, $id ) {
    echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
    wp_nonce_field( 'schedulekit_write' );
    input( 'action', 'schedulekit_save', '', 'hidden' );
    input( 'type', $type, '', 'hidden' );
    input( 'id', $id, '', 'hidden' );
}

function screen() {
    $page = sanitize_key( $_GET['page'] );
    $slots = records( SLOT );
    $events = records( CAMPAIGN );
    $is_slot = 'schedulekit-slots' === $page;
    foreach ( $slots as $key => $slot ) {
        if ( 'instances' !== $slot['scope'] ) continue;
        $source = $slot['source'];
        $current = source_item( $source['type'], $source['id'] );
        if ( $current ) $slots[ $key ]['urls'][0] = $current['url'];
    }
    $items = $is_slot ? $slots : $events;
    $id = absint( $_GET['edit'] ?? 0 );
    $editing = isset( $_GET['edit'] ) && in_array( $page, [ 'schedulekit-slots', 'schedulekit-campaigns' ], true );
    if ( $editing && $id && ! isset( $items[ $id ] ) ) wp_die( esc_html__( '資料不存在。', 'schedulekit' ) );
    echo '<div class="wrap sk"><h1>' . esc_html( pages()[ $page ] ) . '</h1><hr class="wp-header-end">';
    if ( isset( $_GET['saved'] ) ) echo '<div class="notice notice-success is-dismissible"><p>' . esc_html__( '已更新排程。', 'schedulekit' ) . '</p></div>';
    echo '<div class="sk-bar"><strong>ScheduleKit</strong><span>' . esc_html( wp_timezone_string() . ' · ' . wp_date( 'Y-m-d H:i' ) ) . '</span>';
    if ( $editing ) {
        link_to( __( '返回列表', 'schedulekit' ), $page );
    } elseif ( 'schedulekit-settings' !== $page && 'schedulekit-preview' !== $page ) {
        link_to( __( '新增版位', 'schedulekit' ), 'schedulekit-slots', [ 'edit' => 0 ], 'button' );
        link_to( __( '新增活動', 'schedulekit' ), 'schedulekit-campaigns', [ 'edit' => 0 ], 'button button-primary' );
    }
    echo '</div>';
    if ( 'schedulekit-settings' === $page ) {
        echo '<section><h2>' . esc_html__( '網站時區', 'schedulekit' ) . '</h2><p>' . esc_html__( '排程跟隨 WordPress 一般設定，已儲存的時間點不隨時區變更。', 'schedulekit' ) . '</p>';
        echo '<a href="' . esc_url( admin_url( 'options-general.php#timezone_string' ) ) . '">' . esc_html__( '編輯網站時區', 'schedulekit' ) . '</a></section>';
        echo '<section><h2>' . esc_html__( '快取相容設定', 'schedulekit' ) . '</h2><p>' . esc_html__( '請在 FlyingPress 與 Cloudflare 略過此排程介面的快取，並從延遲執行排除 schedulekit-engine。安裝、升級或停用後請重新整理頁面快取。', 'schedulekit' ) . '</p><code>' . esc_html( rest_url( ROUTE ) ) . '</code></section>';
    } elseif ( 'schedulekit-preview' === $page ) {
        echo '<form id="sk-preview">';
        wp_nonce_field( 'schedulekit_write' );
        preview( $events, absint( $_GET['campaign'] ?? 0 ), false, $slots );
        echo '</form>';
    } elseif ( $editing ) {
        form_start( $is_slot ? SLOT : CAMPAIGN, $id );
        $item = $items[ $id ] ?? [];
        echo '<section class="sk-grid">';
        input( 'name', $item['name'] ?? '', $is_slot ? __( '版位名稱', 'schedulekit' ) : __( '活動名稱', 'schedulekit' ), 'text', true );
        if ( $is_slot ) slot_form( $item );
        else campaign_form( $item, $slots, $events, $id );
        echo '</form>';
    } else {
        if ( 'schedulekit' === $page ) {
            $running = $pending = 0;
            foreach ( $events as $event ) {
                if ( 'live' !== $event['state'] || $event['end'] <= time() ) continue;
                if ( $event['start'] <= time() ) ++$running;
                else ++$pending;
            }
            echo '<div class="sk-stats">';
            foreach ( [ __( '進行中', 'schedulekit' ) => $running, __( '即將開始', 'schedulekit' ) => $pending, __( '已綁定版位', 'schedulekit' ) => count( $slots ) ] as $title => $count ) {
                echo '<section>' . esc_html( $title ) . '<b>' . (int) $count . '</b></section>';
            }
            echo '</div>';
            uasort( $items, static fn( $a, $b ) => $a['start'] <=> $b['start'] );
        }
        if ( 'schedulekit-campaigns' === $page && $events ) {
            $items = filter_campaigns( $events, $slots );
        }
        if ( $slots ) {
            echo '<section class="sk-cache"><label for="sk-cache-url">' . esc_html__( '訪客頁面快取檢測', 'schedulekit' ) . '</label>';
            echo '<select id="sk-cache-url">';
            $public_urls = array_map( static fn( $slot ) => 'instances' === $slot['scope'] ? [ home_url( '/' ) ] : $slot['urls'], $slots );
            foreach ( array_unique( array_merge( ...array_values( $public_urls ) ) ) as $url ) {
                echo '<option value="' . esc_attr( $url ) . '">' . esc_html( $url ) . '</option>';
            }
            echo '</select>';
            button( __( '檢測快取', 'schedulekit' ), 'cache' );
            echo '<output aria-live="polite"></output></section>';
        }
        listing( $is_slot, $items, $slots, $events );
    }
    echo '</div>';
}

function filter_campaigns( $items, $slots ) {
    $day = sanitize_text_field( wp_unslash( $_GET['sk_day'] ?? '' ) );
    $position = absint( $_GET['sk_slot'] ?? 0 );
    $state = sanitize_text_field( wp_unslash( $_GET['sk_state'] ?? '' ) );
    $states = array_unique( array_map( __NAMESPACE__ . '\status', $items ) );
    echo '<form class="sk-bar" method="get">';
    input( 'page', 'schedulekit-campaigns', '', 'hidden' );
    input( 'sk_day', $day, __( '活動日期', 'schedulekit' ), 'date' );
    dropdown( 'sk_slot', [ 0 => __( '全部版位', 'schedulekit' ) ] + array_map( static fn( $s ) => $s['name'], $slots ), $position, __( '版位', 'schedulekit' ) );
    dropdown( 'sk_state', [ '' => __( '全部狀態', 'schedulekit' ) ] + array_combine( $states, $states ), $state, __( '狀態', 'schedulekit' ) );
    echo '<button class="button">' . esc_html__( '篩選', 'schedulekit' ) . '</button>';
    link_to( __( '清除篩選', 'schedulekit' ), 'schedulekit-campaigns' );
    echo '</form>';
    return array_filter( $items, static function ( $event ) use ( $position, $state, $day ) {
        return ( ! $position || isset( $event['assets'][ $position ] ) )
            && ( ! $state || status( $event ) === $state )
            && ( ! $day || ( wp_date( 'Y-m-d', $event['start'] ) <= $day && wp_date( 'Y-m-d', $event['end'] - 1 ) >= $day ) );
    } );
}

function listing( $is_slot, $items, $slots, $events ) {
    $page = $is_slot ? 'schedulekit-slots' : 'schedulekit-campaigns';
    if ( ! $items && ! $is_slot && $events ) {
        echo '<section>' . esc_html__( '沒有符合條件的活動。', 'schedulekit' ) . '</section>';
        return;
    }
    if ( ! $items ) {
        echo '<section><h2>' . esc_html( $slots ? __( '建立第一個活動', 'schedulekit' ) : __( '先綁定網站上的第一個版位', 'schedulekit' ) ) . '</h2><p>' . esc_html__( '選取原有元素後，即可重複使用版位設定不同活動。', 'schedulekit' ) . '</p></section>';
        return;
    }
    $headers = $is_slot ? [ __( '版位名稱', 'schedulekit' ), __( '裝置與範圍', 'schedulekit' ), __( '關聯活動', 'schedulekit' ) ]
        : [ __( '活動名稱', 'schedulekit' ), __( '起訖時間', 'schedulekit' ), __( '關聯版位', 'schedulekit' ) ];
    echo '<div class="sk-table"><table class="widefat striped"><thead><tr>';
    foreach ( array_merge( $headers, [ __( '狀態', 'schedulekit' ), __( '操作', 'schedulekit' ) ] ) as $label ) echo '<th>' . esc_html( $label ) . '</th>';
    echo '</tr></thead><tbody>';
    foreach ( $items as $key => $item ) {
        echo '<tr><td><strong>';
        link_to( $item['name'], $page, [ 'edit' => $key ] );
        echo '</strong><br>';
        if ( $is_slot ) {
            echo '<code>' . esc_html( $item['selector'] ) . '</code></td><td>' . esc_html( devices()[ $item['device'] ] . ' · ' . scopes()[ $item['scope'] ] ) . '</td><td>';
            foreach ( $events as $cid => $event ) {
                if ( isset( $event['assets'][ $key ] ) ) link_to( $event['name'], 'schedulekit-campaigns', [ 'edit' => $cid ] );
            }
        } else {
            echo esc_html( '#' . $key . ' · ' . __( '優先順序', 'schedulekit' ) . ' ' . $item['priority'] ) . '</td><td>';
            echo esc_html( wp_date( 'Y-m-d H:i', $item['start'] ) ) . '<br>' . esc_html( wp_date( 'Y-m-d H:i', $item['end'] ) ) . '</td><td>';
            foreach ( $item['assets'] as $sid => $asset ) link_to( $slots[ $sid ]['name'], 'schedulekit-slots', [ 'edit' => $sid ] );
        }
        echo '</td><td><span class="sk-status">' . esc_html( status( $item ) ) . '</span></td><td>';
        form_start( $is_slot ? SLOT : CAMPAIGN, $key );
        link_to( $is_slot ? __( '檢測與編輯', 'schedulekit' ) : __( '編輯', 'schedulekit' ), $page, [ 'edit' => $key ], 'button' );
        if ( ! $is_slot ) {
            link_to( __( '預覽', 'schedulekit' ), 'schedulekit-preview', [ 'campaign' => $key ], 'button' );
            button( __( '複製', 'schedulekit' ), 'copy', false, true );
            if ( $item['start'] > time() ) button( __( '立即上線', 'schedulekit' ), 'start', false, true );
            if ( $item['start'] < time() && $item['end'] > time() ) button( __( '提前結束', 'schedulekit' ), 'end', false, true );
        }
        button( 'live' === $item['state'] ? __( '暫停', 'schedulekit' ) : __( '啟用', 'schedulekit' ), 'toggle', false, true );
        echo '<details><summary>' . esc_html__( '刪除', 'schedulekit' ) . '</summary>';
        button( __( '確認永久刪除', 'schedulekit' ), 'delete', false, true );
        echo '</details></form></td></tr>';
    }
    echo '</tbody></table></div>';
}

function asset_form( $prefix, $values, $allowed, $original ) {
    $width = $original['width'] ?? 0;
    $height = $original['height'] ?? 0;
    echo '<div class="sk-grid sk-asset" data-width="' . (int) $width . '" data-height="' . (int) $height . '">';
    foreach ( fields() as $field => $caption ) {
        if ( 'link' === $field || ! in_array( $field, $allowed, true ) ) continue;
        $name = $prefix . '[' . $field . ']';
        $value = $values[ $field ] ?? '';
        echo '<div data-field="' . esc_attr( $field ) . '">';
        if ( 'image' === $field ) {
            input( $name, $value, '', 'hidden' );
            echo '<div class="sk-images">';
            if ( ! empty( $original['image'] ) ) {
                echo '<div><strong>' . esc_html__( '原始圖片（綁定時）', 'schedulekit' ) . '</strong><img class="sk-original" alt="" src="' . esc_url( $original['image'] ) . '"></div>';
            }
            $source = $value ? wp_get_attachment_image_url( $value, 'medium' ) : '';
            echo '<div><strong>' . esc_html__( '活動圖片', 'schedulekit' ) . '</strong>';
            echo '<button type="button" data-do="media" class="sk-upload"><img class="sk-media" alt="" ' . ( $source ? 'src="' . esc_url( $source ) . '"' : 'hidden' ) . '><span>' . esc_html__( '＋ 選擇圖片', 'schedulekit' ) . '</span></button>';
            button( __( '移除', 'schedulekit' ), 'remove' );
            echo '</div></div><small>' . ( $width ? esc_html( sprintf( __( '版位尺寸 %1$d × %2$d px', 'schedulekit' ), $width, $height ) ) : '' ) . '</small> <span class="sk-warning"></span>';
        } elseif ( 'visibility' === $field ) {
            dropdown( $name, [ '' => __( '保持原樣', 'schedulekit' ), 'show' => __( '顯示', 'schedulekit' ), 'hide' => __( '隱藏', 'schedulekit' ) ], $value, $caption );
        } elseif ( 'position' === $field ) {
            dropdown( $name, [ '' => '—', 'center' => __( '置中', 'schedulekit' ), 'top' => __( '上', 'schedulekit' ), 'bottom' => __( '下', 'schedulekit' ), 'left' => __( '左', 'schedulekit' ), 'right' => __( '右', 'schedulekit' ) ], $value, $caption );
        } else {
            input( $name, $value, $caption );
        }
        echo '</div>';
    }
    $original_url = esc_url( $original['link'], [ 'http', 'https' ] );
    echo '<div class="sk-links"><div><strong>' . esc_html__( '原始連結（綁定時）', 'schedulekit' ) . '</strong>';
    if ( $original_url ) {
        echo '<a href="' . $original_url . '" target="_blank" rel="noopener noreferrer">' . esc_html( $original['link'] ) . '</a>';
    } else {
        echo '<span>' . esc_html__( '綁定時未偵測到連結', 'schedulekit' ) . '</span>';
    }
    echo '</div>';
    if ( in_array( 'link', $allowed, true ) ) {
        echo '<div data-field="link">';
        input( $prefix . '[link]', $values['link'] ?? '', __( '版位專用連結（選填）', 'schedulekit' ) );
        echo '<label><input type="checkbox" name="' . esc_attr( $prefix ) . '[blank]" value="1" ' . checked( ! empty( $values['blank'] ), true, false ) . '>' . esc_html__( '新視窗開啟', 'schedulekit' ) . '</label></div>';
        echo '<output aria-live="polite"></output>';
    } else {
        echo '<p class="description">' . esc_html__( '此版位未開放更換連結，活動共用連結不會套用。', 'schedulekit' ) . '</p>';
    }
    echo '</div>';
    echo '</div>';
}

function viewport() {
    echo '<div class="sk-tools">';
    foreach ( array_slice( devices(), 1 ) as $device => $label ) button( $label, $device );
    button( __( '退出', 'schedulekit' ), 'exit' );
    echo '</div>';
}

function frame( $guest = false ) {
    $attrs = $guest ? ' sandbox="allow-same-origin" credentialless referrerpolicy="no-referrer"' : '';
    echo '<div class="sk-scroll"><iframe title="' . esc_attr__( '網站前台', 'schedulekit' ) . '" data-sk-frame' . $attrs . '></iframe></div>';
}

function preview_url( array $slot ): string {
    $url = $slot['urls'][0];
    // Older slots may have a manually entered block URL and no source ID.
    parse_str( wp_parse_url( $url, PHP_URL_QUERY ) ?? '', $query );
    if ( 'instances' === $slot['scope'] || in_array( $slot['source']['type'] ?? '', SHARED_TYPES, true )
        || array_intersect( SHARED_TYPES, array_keys( $query ) ) || in_array( $query['post_type'] ?? '', SHARED_TYPES, true ) ) {
        return home_url( '/' );
    }
    return $url;
}

function source_picker( array $record, bool $slot ) {
    $types = source_types( $slot );
    $source = $record['source'] ?? null;
    $value = $slot ? ( $record['urls'][0] ?? home_url( '/' ) ) : ( $record['link'] ?? '' );
    $type = $source['type'] ?? ( $slot && ! $record ? 'home' : ( $value ? 'custom' : 'page' ) );
    $item = $source && isset( $types[ $type ] ) ? source_item( $type, $source['id'] ) : null;
    if ( $source && ! $item ) $type = 'custom';
    $value = $item['url'] ?? $value;
    echo '<div class="sk-source">';
    dropdown( 'source_type', $types, $type, $slot ? __( '版位來源', 'schedulekit' ) : __( '活動頁面（選填）', 'schedulekit' ) );
    input( 'source_id', $item['id'] ?? 0, '', 'hidden' );
    echo '<div class="sk-search" hidden><label for="sk-query">' . esc_html__( '搜尋內容', 'schedulekit' ) . '</label>';
    echo '<input id="sk-query" type="search" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="sk-results" aria-expanded="false" placeholder="' . esc_attr__( '輸入名稱或 ID', 'schedulekit' ) . '" value="' . esc_attr( $item['title'] ?? '' ) . '">';
    echo '<div id="sk-results" role="listbox" hidden></div><span class="description" role="status"></span></div>';
    echo '<div class="sk-address">';
    if ( $slot ) {
        input( 'target', $value, __( '自訂網址', 'schedulekit' ), 'url', true );
    } else {
        input( 'link', $value, __( '活動共用連結（選填）', 'schedulekit' ) );
    }
    echo '</div></div>';
}

function slot_form( $slot ) {
    dropdown( 'device', devices(), $slot['device'] ?? 'all', __( '適用裝置', 'schedulekit' ) );
    source_picker( $slot, true );
    echo '<div class="sk-scope"><p id="sk-scope-hint"></p><details><summary>' . esc_html__( '進階範圍設定', 'schedulekit' ) . '</summary>';
    dropdown( 'scope', scopes(), $slot['scope'] ?? 'single', __( '生效範圍', 'schedulekit' ) );
    echo '<label id="sk-more">' . esc_html__( '其他頁面（每行一個網址）', 'schedulekit' ) . '<textarea name="more">' . esc_textarea( implode( "\n", array_slice( $slot['urls'] ?? [], 1 ) ) ) . '</textarea></label></details></div></section>';
    echo '<section><div class="sk-tools">';
    button( __( '開啟視覺化選取器', 'schedulekit' ), 'open', true );
    echo '<span id="sk-status" aria-live="polite">' . esc_html__( '尚未驗證', 'schedulekit' ) . '</span></div>';
    echo '<div id="sk-picker" hidden><div class="sk-tools">';
    foreach ( [ 'mode' => __( '正常互動', 'schedulekit' ), 'parent' => __( '父容器', 'schedulekit' ), 'child' => __( '子元素', 'schedulekit' ), 'again' => __( '重新選取', 'schedulekit' ), 'cancel' => __( '取消選取', 'schedulekit' ) ] as $action => $label ) button( $label, $action );
    viewport();
    echo '</div><div class="sk-work">';
    frame();
    echo '<aside><strong id="sk-info"></strong><p id="sk-detail"></p><div id="sk-side"></div></aside></div></div>';
    echo '<div id="sk-controls">';
    echo '<details><summary>' . esc_html__( '進階定位設定', 'schedulekit' ) . '</summary>';
    input( 'selector', $slot['selector'] ?? '', __( 'CSS 選取器（可手動修改）', 'schedulekit' ) );
    button( __( '驗證選取器', 'schedulekit' ), 'verify' );
    echo '</details><p class="sk-warning" id="sk-weak"></p>';
    input( 'verified', 0, '', 'hidden' );
    input( 'tag', $slot['tag'] ?? '', '', 'hidden' );
    foreach ( [ 'width', 'height', 'image', 'link', 'text' ] as $key ) {
        input( in_array( $key, [ 'width', 'height' ], true ) ? $key : 'original_' . $key, $slot['original'][ $key ] ?? '', '', 'hidden' );
    }
    dropdown( 'kind', [ 'background' => __( '背景圖片', 'schedulekit' ), 'image' => __( '圖片元件', 'schedulekit' ), 'element' => __( '文字、連結或容器', 'schedulekit' ) ], $slot['kind'] ?? 'element', __( '元素類型', 'schedulekit' ) );
    echo '<h3>' . esc_html__( '允許活動替換', 'schedulekit' ) . '</h3>';
    foreach ( fields() as $key => $label ) {
        echo '<label class="sk-check"><input type="checkbox" name="fields[]" value="' . esc_attr( $key ) . '" ' . checked( in_array( $key, $slot['fields'] ?? [], true ), true, false ) . '>' . esc_html( $label ) . '</label>';
    }
    echo '<div class="sk-confirm">';
    button( __( '確認選取並返回', 'schedulekit' ), 'confirm', true );
    echo '</div></div><p class="description">' . esc_html__( '活動暫停或結束後，若沒有其他活動接續，版位會自動恢復頁面原有內容。', 'schedulekit' ) . '</p>';
    echo '</section><div class="sk-bar">';
    button( __( '儲存版位', 'schedulekit' ), $slot['state'] ?? 'live', true, true );
    echo '</div>';
}

function campaign_form( $item, $slots, $events, $id ) {
    $minute = intdiv( time(), 60 ) * 60;
    input( 'start', local_time( $item['start'] ?? $minute ), __( '開始時間', 'schedulekit' ), 'datetime-local', true );
    input( 'end', local_time( $item['end'] ?? $minute + DAY_IN_SECONDS ), __( '結束時間', 'schedulekit' ), 'datetime-local', true );
    input( 'priority', $item['priority'] ?? 10, __( '優先順序', 'schedulekit' ), 'number', true );
    source_picker( $item, false );
    echo '<label>' . esc_html__( '內部備註', 'schedulekit' ) . '<textarea name="notes">' . esc_textarea( $item['notes'] ?? '' ) . '</textarea></label></section>';
    echo '<h2>' . esc_html__( '活動版位', 'schedulekit' ) . '</h2><p>' . esc_html__( '版位專用連結優先。留空時使用活動共用連結，兩處都留空則保留頁面原有連結。', 'schedulekit' ) . '</p>';
    if ( ! $slots ) link_to( __( '請先新增版位', 'schedulekit' ), 'schedulekit-slots', [ 'edit' => 0 ], 'button' );
    foreach ( $slots as $key => $slot ) {
        $asset = $item['assets'][ $key ] ?? null;
        $others = [];
        foreach ( $events as $cid => $event ) {
            if ( $cid !== $id && 'live' === $event['state'] && isset( $event['assets'][ $key ] ) ) {
                $others[] = [ local_time( $event['start'] ), local_time( $event['end'] ), $event['name'] ];
            }
        }
        echo '<section class="sk-row" data-url="' . esc_url( preview_url( $slot ) ) . '" data-device="' . esc_attr( $slot['device'] ) . '" data-others="' . esc_attr( wp_json_encode( $others ) ) . '"><label><input type="checkbox" name="assets[' . (int) $key . '][use]" value="1" ' . checked( null !== $asset, true, false ) . '>';
        echo esc_html( $slot['name'] . ' · ' . devices()[ $slot['device'] ] . ' · ' . status( $slot ) ) . '</label> <span class="sk-warning"></span>';
        asset_form( 'assets[' . $key . ']', $asset ?? [], $slot['fields'], $slot['original'] );
        echo '<div class="sk-error" role="alert"></div></section>';
    }
    preview( $events, $id, true, $slots );
    echo '<div class="sk-error" id="sk-error" role="alert"></div>';
    echo '<div class="sk-bar">';
    button( __( '儲存草稿', 'schedulekit' ), 'draft', false, true );
    button( __( '預覽活動', 'schedulekit' ), 'preview' );
    button( __( '儲存並排程', 'schedulekit' ), 'live', true, true );
    echo '</div>';
}

function preview( $events, $id, $editor, $slots ) {
    $url = home_url( '/' );
    echo '<section id="sk-sim" ' . ( $editor ? 'hidden' : '' ) . '>';
    echo '<div class="sk-tools"><strong class="sk-status">' . esc_html__( '訪客預覽', 'schedulekit' ) . '</strong>';
    echo '<span>' . esc_html__( '可展開選單、切換輪播或點選「定位版位」。共用區塊請填入實際引用頁網址。預覽不會跳轉、購物或送出表單。', 'schedulekit' ) . '</span></div><div class="sk-grid">';
    if ( ! $editor ) {
        echo '<label>' . esc_html__( '預覽活動（含草稿或已暫停）', 'schedulekit' ) . '<select name="id"><option value="0">' . esc_html__( '現行排程', 'schedulekit' ) . '</option>';
        foreach ( $events as $key => $event ) {
            $page = preview_url( $slots[ array_key_first( $event['assets'] ) ] );
            if ( $key === $id ) $url = $page;
            printf( '<option value="%d" data-url="%s" data-start="%s" data-end="%s" %s>%s</option>', $key, esc_url( $page ), esc_attr( local_time( $event['start'] ) ), esc_attr( local_time( $event['end'] ) ), selected( $id, $key, false ), esc_html( $event['name'] ) );
        }
        echo '</select></label>';
    }
    input( 'target', $url, __( '預覽頁面', 'schedulekit' ) );
    input( 'at', local_time( $events[ $id ]['start'] ?? time() ), __( '模擬時間', 'schedulekit' ), 'datetime-local' );
    echo '</div><div class="sk-tools">';
    button( __( '開始預覽', 'schedulekit' ), 'simulate', true );
    button( __( '活動前', 'schedulekit' ), 'before' );
    button( __( '活動中', 'schedulekit' ), 'during' );
    button( __( '活動後', 'schedulekit' ), 'after' );
    viewport();
    echo '</div><p id="sk-status" aria-live="polite"></p><div id="sk-report"></div><output id="sk-link"></output>';
    frame( true );
    echo '</section>';
}
