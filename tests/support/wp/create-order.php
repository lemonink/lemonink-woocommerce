<?php
/**
 * Create a completed order for a product and print "<order_id> <order_key>".
 * Completing the order grants download access, which fires the plugin's
 * transaction-creation hook. Run via wp-cli:
 *
 *   wp eval-file wp-content/lemonink-dev/create-order.php <product_id> <email> [customer_id]
 *
 * <product_id> may be a variation. Pass [customer_id] to attach the order to a
 * registered customer (so it shows in their My Account → Downloads).
 */

$product_id = isset( $args[0] ) ? (int) $args[0] : 0;
$email       = isset( $args[1] ) ? trim( $args[1] ) : '';
$customer_id = isset( $args[2] ) ? (int) $args[2] : 0;
if ( ! $product_id || '' === $email ) {
	WP_CLI::error( 'Usage: eval-file create-order.php <product_id> <email>' );
}

$order = wc_create_order( array( 'customer_id' => $customer_id ) );
$order->add_product( wc_get_product( $product_id ), 1 );
$order->set_address(
	array( 'email' => $email, 'first_name' => 'Buy', 'last_name' => 'Er' ),
	'billing'
);
$order->calculate_totals();
$order->update_status( 'completed' ); // grants downloads -> transaction hook

echo $order->get_id() . ' ' . $order->get_order_key();
