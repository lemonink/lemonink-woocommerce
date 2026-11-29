const { test, expect } = require( '@playwright/test' );
const { wpCli } = require( './helpers' );

const API_KEY = process.env.LEMONINK_API_KEY;
const MASTER_ID = process.env.LEMONINK_MASTER_ID;
const BUYER_LOGIN = 'e2e-adr-buyer';
const BUYER_EMAIL = 'e2e-adr-buyer@example.com';
const BUYER_PASSWORD = 'e2e-adr-password';

// WooCommerce's Approved Download Directories, when enforced, marks downloads
// whose "file" isn't under an approved directory as disabled. LemonInk files
// are master IDs, not paths, so the plugin must re-enable them, for simple
// products and variations alike (lemonink/lemonink#249). A disabled file is
// missing from My Account → Downloads, and its link says "Invalid download link".
test.describe( 'Downloads with Approved Download Directories enforced', () => {
	test.skip( ! API_KEY || ! MASTER_ID, 'LEMONINK_API_KEY / LEMONINK_MASTER_ID not set' );

	let previousMode, customerId;
	const cleanup = { posts: [], orders: [] };

	const purchases = {
		simple: { name: 'E2E ADR Simple Ebook' },
		variation: { name: 'E2E ADR Variable Ebook' },
	};

	test.beforeAll( () => {
		wpCli( [ 'option', 'update', 'woocommerce_lemonink_settings', '--format=json', `{"api_key":"${ API_KEY }"}` ] );

		previousMode = wpCli( [ 'option', 'get', 'wc_downloads_approved_directories_mode' ] ) || 'enabled';
		wpCli( [ 'option', 'update', 'wc_downloads_approved_directories_mode', 'enabled' ] );

		try {
			wpCli( [ 'user', 'delete', BUYER_LOGIN, '--yes' ] ); // leftover from an aborted run
		} catch {}

		customerId = wpCli( [
			'user', 'create', BUYER_LOGIN, BUYER_EMAIL, '--role=customer',
			`--user_pass=${ BUYER_PASSWORD }`, '--porcelain',
		] );

		// Simple product.
		const simpleId = wpCli( [
			'wc', 'product', 'create', `--name=${ purchases.simple.name }`, '--type=simple',
			'--virtual=1', '--downloadable=1', '--regular_price=10',
			'--status=publish', '--user=1', '--porcelain',
		] );
		wpCli( [ 'post', 'meta', 'update', simpleId, '_li_lemoninkable', 'yes' ] );
		wpCli( [ 'post', 'meta', 'update', simpleId, '_li_master_id', MASTER_ID ] );
		wpCli( [ 'eval-file', 'wp-content/lemonink-dev/generate-files.php', simpleId ] );
		purchases.simple.productId = simpleId;
		cleanup.posts.push( simpleId );

		// Variable product with a lemoninkable digital variation.
		const [ parentId, variationId ] = wpCli( [
			'eval-file', 'wp-content/lemonink-dev/create-variable-product.php',
			MASTER_ID, purchases.variation.name,
		] ).split( /\s+/ );
		purchases.variation.productId = variationId;
		cleanup.posts.push( parentId );

		for ( const p of Object.values( purchases ) ) {
			const [ orderId ] = wpCli( [
				'eval-file', 'wp-content/lemonink-dev/create-order.php',
				p.productId, BUYER_EMAIL, customerId,
			] ).split( /\s+/ );
			p.orderId = orderId;
			cleanup.orders.push( orderId );
		}
	} );

	test.afterAll( () => {
		for ( const id of cleanup.orders ) wpCli( [ 'eval', `wc_get_order( ${ id } )?->delete( true );` ] );
		for ( const id of cleanup.posts ) wpCli( [ 'eval', `wc_get_product( ${ id } )?->delete( true );` ] );
		if ( customerId ) wpCli( [ 'user', 'delete', customerId, '--yes' ] );
		if ( previousMode ) wpCli( [ 'option', 'update', 'wc_downloads_approved_directories_mode', previousMode ] );
	} );

	for ( const kind of [ 'simple', 'variation' ] ) {
		test( `${ kind }: buyer sees the file in My Account and the link redirects to LemonInk`, async ( { browser } ) => {
			const p = purchases[ kind ];

			const transactionId = wpCli( [
				'eval',
				`echo wc_get_order( ${ p.orderId } )->get_meta( '_li_product_${ p.productId }_transaction_id' );`,
			] );
			expect( transactionId, 'LemonInk transaction created' ).not.toBe( '' );

			const context = await browser.newContext( { storageState: { cookies: [], origins: [] } } );
			const page = await context.newPage();
			// Resolve URLs through WooCommerce: the store may use plain permalinks.
			await page.goto( wpCli( [ 'eval', "echo wc_get_page_permalink( 'myaccount' );" ] ) );
			await page.fill( '#username', BUYER_LOGIN );
			await page.fill( '#password', BUYER_PASSWORD );
			await page.click( 'button[name="login"]' );
			await expect( page.locator( '.woocommerce-MyAccount-navigation' ) ).toBeVisible();
			await page.goto( wpCli( [ 'eval', "echo wc_get_account_endpoint_url( 'downloads' );" ] ) );

			const link = page.locator( `a[href*="download_file=${ p.productId }&"]` ).first();
			await expect( link, 'download listed in My Account → Downloads' ).toBeVisible();

			const href = await link.getAttribute( 'href' );
			const res = await context.request.get( href, { maxRedirects: 0 } );
			expect( res.status(), `download response for ${ href }` ).toBeGreaterThanOrEqual( 300 );
			expect( res.status() ).toBeLessThan( 400 );
			expect( res.headers()[ 'location' ] || '' ).toMatch( /lemonink/i );

			await context.close();
		} );
	}
} );
