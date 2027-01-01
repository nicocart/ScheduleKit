<?php
namespace ScheduleKit;

defined( 'ABSPATH' ) || exit;

// Only this projection of the private schedule may be sent to a visitor.
function snapshot( array $schedule, float $now, bool $preview = false ): array {
    $next = null;
    $current = [];
    $names = [];
    foreach ( $schedule as $slot ) {
        $winner = null;
        foreach ( $slot['events'] as $event ) {
            foreach ( [ $event['start'], $event['end'] ] as $boundary ) {
                if ( $boundary > $now && ( null === $next || $boundary < $next ) ) {
                    $next = $boundary;
                }
            }
            if ( $event['start'] <= $now && $now < $event['end'] &&
                ( ! $winner || [ $event['priority'], $event['id'] ] > [ $winner['priority'], $winner['id'] ] ) ) {
                $winner = $event;
            }
        }
        if ( ! empty( $winner['asset'] ) ) {
            $target = $slot['target'];
            if ( $preview ) {
                $target['name'] = $slot['name'];
                $target['campaign'] = $winner['name'];
            }
            $current[] = $target + [ 'asset' => $winner['asset'], 'until' => $winner['end'] ];
        }
        if ( $preview && $winner ) {
            $names[ $winner['id'] ] = $winner['name'];
        }
    }
    $result = [ 'now' => $now, 'next' => $next, 'slots' => $current ];
    if ( $preview ) {
        $result['names'] = array_values( $names );
    }
    return $result;
}

function records( string $type ): array {
    $items = [];
    foreach ( get_posts( [
        'post_type' => $type, 'post_status' => 'private', 'numberposts' => -1,
        'orderby' => 'ID', 'order' => 'DESC', 'update_post_term_cache' => false,
    ] ) as $post ) {
        $items[ $post->ID ] = get_post_meta( $post->ID, '_sk_data', true );
    }
    return $items;
}

function material( array $asset, array $slot, string $link ): array {
    $fields = $slot['fields'];
    $out = array_intersect_key( $asset, array_flip( $fields ) );
    if ( in_array( 'link', $fields, true ) ) {
        $out['link'] = $asset['link'] ?? $link;
        if ( $out['link'] && ! empty( $asset['blank'] ) ) {
            $out['blank'] = true;
        }
    }
    if ( isset( $out['image'] ) ) {
        $id = $out['image'];
        $out['image'] = wp_get_attachment_image_url( $id, 'full' );
        if ( ! $out['image'] ) {
            return [];
        }
        if ( 'image' === $slot['kind'] ) {
            $out['srcset'] = wp_get_attachment_image_srcset( $id, 'full' );
        }
    }
    return array_filter( $out, static fn( $value ) => false !== $value && '' !== $value );
}

function compile_schedule( array $slots, array $campaigns ): array {
    $compiled = [];
    foreach ( $slots as $id => $slot ) {
        if ( 'live' !== $slot['state'] ) {
            continue;
        }
        $target = array_intersect_key( $slot, array_flip( [ 'selector', 'tag', 'device', 'scope', 'kind', 'urls' ] ) );
        if ( 'instances' === $target['scope'] ) {
            $target['sourceId'] = $slot['source']['id'];
        }
        if ( in_array( $target['scope'], [ 'site', 'product', 'page', 'post', 'instances' ], true ) ) {
            unset( $target['urls'] );
        }
        $compiled[ $id ] = [
            'name' => $slot['name'],
            'target' => $target,
            'events' => [],
        ];
    }
    foreach ( $campaigns as $id => $campaign ) {
        if ( 'live' !== $campaign['state'] ) {
            continue;
        }
        foreach ( $campaign['assets'] as $key => $asset ) {
            if ( isset( $compiled[ $key ] ) ) {
                $compiled[ $key ]['events'][] = [
                    'start' => $campaign['start'], 'end' => $campaign['end'],
                    'priority' => $campaign['priority'], 'id' => $id, 'name' => $campaign['name'],
                    'asset' => material( $asset, $slots[ $key ], $campaign['link'] ),
                ];
            }
        }
    }
    return $compiled;
}

function rebuild() {
    $slots = records( SLOT );
    update_option( 'schedulekit_image_targets', image_targets( $slots ), true );
    update_option( 'schedulekit_schedule', compile_schedule( $slots, records( CAMPAIGN ) ), false );
}

function local_time( int $stamp ): string {
    return wp_date( $stamp % 60 ? 'Y-m-d\TH:i:s' : 'Y-m-d\TH:i', $stamp, wp_timezone() );
}

function timestamp( string $value ): int {
    $format = strlen( $value ) === 19 ? 'Y-m-d\TH:i:s' : 'Y-m-d\TH:i';
    $date = \DateTimeImmutable::createFromFormat( '!' . $format, $value, wp_timezone() );
    if ( ! $date || $date->format( $format ) !== $value ) {
        throw new \InvalidArgumentException( __( '請輸入有效的網站當地時間。', 'schedulekit' ) );
    }
    return $date->getTimestamp();
}
