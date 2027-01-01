<?php
// Run with php tests/schedule.php. Only the site clock requires WordPress here.
if ( PHP_SAPI !== 'cli' ) exit;
define( 'ABSPATH', __DIR__ );
function wp_timezone() { return new DateTimeZone( 'Asia/Taipei' ); }
function __( $text ) { return $text; }
require dirname( __DIR__ ) . '/includes/schedule.php';
require dirname( __DIR__ ) . '/includes/first-paint.php';

function expect( $actual, $expected ) {
    if ( $actual !== $expected ) {
        throw new RuntimeException( var_export( $actual, true ) . ' != ' . var_export( $expected, true ) );
    }
}

expect( ScheduleKit\timestamp( '2026-12-31T21:00' ), strtotime( '2026-12-31 13:00:00 UTC' ) );
expect( ScheduleKit\timestamp( '2026-12-31T21:00:41' ), strtotime( '2026-12-31 13:00:41 UTC' ) );
try {
    ScheduleKit\timestamp( '2026-02-30T21:00' );
    throw new RuntimeException( 'Invalid date accepted' );
} catch ( InvalidArgumentException $e ) {}

$slot = [
    'name' => 'Hero placement',
    'state' => 'live', 'kind' => 'element', 'tag' => 'a', 'selector' => '#cta',
    'device' => 'all', 'scope' => 'site', 'urls' => [ 'private sample page' ],
    'fields' => [ 'text', 'link' ],
];
$event = [
    'state' => 'live', 'name' => 'Staff only', 'notes' => 'Internal',
    'priority' => 1, 'start' => 10, 'end' => 30, 'link' => '/sale/',
    'assets' => [ 1 => [ 'text' => 'Main', 'visibility' => 'hide' ] ],
];
$campaigns = [
    1 => $event,
    3 => [ 'start' => 12, 'end' => 23, 'assets' => [ 1 => [ 'text' => 'Tie' ] ] ] + $event,
    2 => [ 'priority' => 2, 'start' => 16, 'end' => 20, 'assets' => [ 1 => [ 'text' => 'Flash', 'link' => '/flash/' ] ] ] + $event,
    4 => [ 'state' => 'draft', 'priority' => 3 ] + $event,
    5 => [ 'state' => 'paused', 'priority' => 4 ] + $event,
];
$schedule = ScheduleKit\compile_schedule( [ 1 => $slot ], $campaigns );
expect( ScheduleKit\snapshot( $schedule, 9.9 ), [ 'now' => 9.9, 'next' => 10, 'slots' => [] ] );
foreach ( [ 10 => 'Main', 12 => 'Tie', 16 => 'Flash', 20 => 'Tie', 23 => 'Main' ] as $time => $text ) {
    $result = ScheduleKit\snapshot( $schedule, $time );
    expect( $result['slots'][0]['asset'], [ 'text' => $text, 'link' => 'Flash' === $text ? '/flash/' : '/sale/' ] );
    expect( preg_match( '/Staff only|Internal|private sample page|Hero placement/', json_encode( $result ) ), 0 );
}
expect( ScheduleKit\snapshot( $schedule, 30 )['slots'], [] );
expect( ScheduleKit\snapshot( $schedule, 16, true )['names'], [ 'Staff only' ] );
expect( ScheduleKit\snapshot( $schedule, 16, true )['slots'][0]['name'], 'Hero placement' );
expect( ScheduleKit\snapshot( $schedule, 16, true )['slots'][0]['campaign'], 'Staff only' );
// RC4 could keep the same artwork in the saved slot and in the precompiled option.
$legacy = $schedule;
$legacy[1]['default'] = [ 'image' => '/campaign.webp' ];
expect( ScheduleKit\snapshot( $legacy, 30 )['slots'], [] );
expect( ScheduleKit\snapshot( $legacy, 30, true )['slots'], [] );
$legacy[1]['events'] = [];
expect( ScheduleKit\snapshot( $legacy, 15 )['slots'], [] );
$slot['default'] = [ 'text' => 'Regular' ];
$paused = ScheduleKit\compile_schedule( [ 1 => $slot ], [ 1 => [ 'state' => 'paused' ] + $event ] );
expect( array_key_exists( 'default', $paused[1] ), false );
expect( ScheduleKit\snapshot( $paused, 15 )['slots'], [] );
$slot['state'] = 'paused';
expect( ScheduleKit\compile_schedule( [ 1 => $slot ], $campaigns ), [] );
$shared = [ 'state' => 'live', 'scope' => 'instances', 'source' => [ 'type' => 'cms_block', 'id' => 12 ] ] + $slot;
$offer = ScheduleKit\snapshot( ScheduleKit\compile_schedule( [ 1 => $shared ], [ 1 => $event ] ), 11 )['slots'][0];
expect( $offer['sourceId'], 12 );
expect( isset( $offer['urls'] ), false );
expect( isset( $offer['source'] ), false );

$hero = [
    'name' => 'Homepage', 'state' => 'live', 'kind' => 'background', 'tag' => 'div',
    'selector' => '#sample-banner', 'fields' => [ 'image' ], 'device' => 'all',
    'scope' => 'single', 'urls' => [ 'https://shop.test/sale/' ], 'original' => [ 'image' => '/old.webp' ],
];
$targets = ScheduleKit\image_targets( [ $hero, [ 'selector' => 'body > div' ] + $hero, [ 'state' => 'paused' ] + $hero ] );
expect( count( $targets ), 1 );
expect( ScheduleKit\elementor_images( [
    [ 'id' => 'abc123', 'settings' => [ 'image' => [ 'url' => '/unrelated.webp' ] ], 'elements' => [
        [ 'id' => 'abc1234', 'settings' => [
            '_element_id' => 'sample-banner', 'background_image' => [ 'url' => '/new.webp' ],
            'background_image_mobile' => [ 'url' => '/mobile.webp' ],
        ] ],
    ] ],
], [ '#sample-banner' => $hero ] ), [ '/new.webp', '/mobile.webp' ] );
echo "Schedule checks passed\n";
