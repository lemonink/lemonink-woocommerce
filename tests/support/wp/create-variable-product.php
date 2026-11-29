<?php
/**
 * Create a published variable product with one virtual, downloadable,
 * lemoninkable variation, generate the variation's files from the master using
 * the plugin's own logic, and print "<parent_id> <variation_id>". Run via wp-cli:
 *
 *   wp eval-file wp-content/lemonink-dev/create-variable-product.php <master_id> [name]
 */

$master_id = isset( $args[0] ) ? trim( $args[0] ) : '';
$name      = isset( $args[1] ) ? $args[1] : 'LemonInk variable ebook';
if ( '' === $master_id ) {
	WP_CLI::error( 'Usage: eval-file create-variable-product.php <master_id> [name]' );
}

$attribute = new WC_Product_Attribute();
$attribute->set_name( 'Format' );
$attribute->set_options( array( 'Ebook', 'Paperback' ) );
$attribute->set_visible( true );
$attribute->set_variation( true );

$parent = new WC_Product_Variable();
$parent->set_name( $name );
$parent->set_status( 'publish' );
$parent->set_attributes( array( $attribute ) );
$parent_id = $parent->save();

// The digital variation, as in the customer's setup.
$variation = new WC_Product_Variation();
$variation->set_parent_id( $parent_id );
$variation->set_attributes( array( 'format' => 'Ebook' ) );
$variation->set_virtual( true );
$variation->set_downloadable( true );
$variation->set_regular_price( '10' );
$variation->set_status( 'publish' );
$variation_id = $variation->save();

// A physical sibling, so the product is a realistic mix.
$paperback = new WC_Product_Variation();
$paperback->set_parent_id( $parent_id );
$paperback->set_attributes( array( 'format' => 'Paperback' ) );
$paperback->set_regular_price( '20' );
$paperback->set_status( 'publish' );
$paperback->save();

update_post_meta( $variation_id, '_li_lemoninkable', 'yes' );
update_post_meta( $variation_id, '_li_master_id', $master_id );

$integration = WC()->integrations->get_integrations()['lemonink'];
( new WC_LemonInk_Product( $integration ) )->generate_product_files( $variation_id );

WC_Product_Variable::sync( $parent_id );

echo $parent_id . ' ' . $variation_id;
