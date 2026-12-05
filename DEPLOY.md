# Deploy Islet

This package serves the Islet website and the `Islet_0.2.4_x64-setup.exe` Windows installer. MongoDB stores paid orders, license records and device slots, email delivery status, support messages, and daily traffic counts.

## Render and MongoDB Atlas

1. Create a Node web service from the repository root. Use `npm ci --omit=dev` to build, `npm start` to run, and `/healthz` for the health check. Islet uses Render's `PORT` and binds to `0.0.0.0` by default on Render.
2. Create a MongoDB Atlas cluster and a database user with `readWrite` access to the Islet database. In Render, set the Atlas connection string as `MONGODB_URI` and set `MONGODB_DB=islet`. Add your service's outbound IP ranges to the [Atlas access list](https://render.com/docs/connect-to-mongodb-atlas). The app requires a replica set or sharded cluster for transactional payment fulfillment.
3. For an initial test, keep `CHECKOUT_MODE=off`. The public origin defaults to the Render service URL. Add `islet.capiroso.com` as a custom domain and set `PUBLIC_ORIGIN=https://islet.capiroso.com` before using the Windows app for live activation. Put the matching Ed25519 private signing key in a Render Secret File and set `LICENSE_PRIVATE_KEY_FILE` to that file's absolute path.

## Import a previous MySQL deployment

Put the old site into maintenance mode so traffic, checkout, and license writes stop during the move. Back up the old database and keep the publisher signing key separately. Export to a private location outside the repository and public directories. Use a new, empty MongoDB database for the import.

```sh
mysql --batch --raw --skip-column-names -h OLD_HOST -u OLD_USER -p OLD_DATABASE < migration/export-mysql.sql > /private/islet-export.jsonl
node --env-file=.env migration/import-mysql.mjs /private/islet-export.jsonl
```

The export contains customer data and activation keys. The importer copies paid orders, existing keys, authorized checkout sessions, device slots, revocations, mail status, support messages, and traffic. Verify the imported counts and an existing paid activation before switching traffic to the new deployment. Keep `LICENSE_PRIVATE_KEY_FILE` pointed at the same signing key so issued desktop builds can verify new leases.

## Bring up the website on aaPanel

1. Point the DNS A record for islet.lspu.site to your Contabo server. Create an Atlas database or connect to a MongoDB replica set with a dedicated database user. The app creates its collections and indexes at startup.
2. Upload and extract this ZIP into a private project directory, for example /opt/islet. Copy .env.example to .env, set MONGODB_URI and MONGODB_DB, and restrict access to .env to the project’s service user. Leave CHECKOUT_MODE=off for the first launch.
3. Use Node.js 24 and run npm ci --omit=dev in the project directory. In aaPanel, set up a Node.js project with npm start as the start command, a non-root run user, and start on boot. The default listen address is 127.0.0.1:3100.
4. In aaPanel, point the reverse proxy for islet.lspu.site at http://127.0.0.1:3100, preserve the original request path, and enable SSL. Have the proxy set X-Real-IP to the client address and keep port 3100 local. If there is already an aaPanel website for this domain, edit that vhost instead of creating another one with the same name.

The equivalent Nginx location block inside the HTTPS vhost is:

    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

Open https://islet.lspu.site/healthz, then visit the homepage and use Download for Windows. Run npm run stats from the project directory to check the counts.

The homepage includes a Support FAQ and a Send a message form. Messages are saved in MongoDB and appear under Support inbox in /admn. Set SUPPORT_EMAIL in .env if you also want to publish an email link.

## Test checkout and license email

1. Set PRICE_CENTAVOS to your chosen price. For example, 19900 represents PHP 199.00. Set CHECKOUT_MODE=test and add your PayMongo test keys as PAYMONGO_SECRET_KEY and PAYMONGO_PUBLIC_KEY.
2. On the server generate a separate test signing key with openssl genpkey -algorithm ED25519 -out islet-test.pem. Store it privately and point LICENSE_PRIVATE_KEY_FILE to it. Test keys cannot activate the released desktop app.
3. In PayMongo Test Mode, add payment.paid to the webhook for https://islet.capiroso.com/api/webhooks/paymongo. Keep checkout_session.payment.paid enabled while any older hosted orders are pending. Set the endpoint's signing secret as PAYMONGO_WEBHOOK_SECRET. Repeat for the live webhook before taking payments.
4. Email is optional. Leave SMTP_HOST and RESEND_API_KEY blank for thank-you-page delivery only. To enable SMTP, set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, LICENSE_FROM_EMAIL, and TEST_RECIPIENT_EMAIL. Leave SMTP_SECURE blank for TLS on port 465 or required STARTTLS on other ports. For Resend, leave SMTP_HOST blank and set RESEND_API_KEY, LICENSE_FROM_EMAIL, and TEST_RECIPIENT_EMAIL instead.
5. Open `/?dialog=buy` on your staging site, select **Start QR Ph test**, and open the PayMongo simulator. Confirm that the browser opens the thank-you page and shows one key once the paid webhook arrives. When email is enabled, test mail goes to the test inbox. Live QR Ph may omit the buyer’s email. Buyers can copy their key from the thank-you page in the same browser. Test keys do not activate the public installer.

On Render, deploy the storefront with checkout off first and open `/healthz` on its service URL. After it returns `ok`, use **Environment** to set the test checkout variables and add the test key under **Secret Files** as `islet-test.pem`. Set `LICENSE_PRIVATE_KEY_FILE=/etc/secrets/islet-test.pem`, `LICENSE_MODE=test`, and `TARGET_USER=ph` for a Philippine-only test. Checkout accepts the service URL supplied by Render and the HTTPS origin set in `PUBLIC_ORIGIN`. Register the PayMongo test webhook at your service's `/api/webhooks/paymongo` endpoint. Use a staging service if the live service already validates customer licenses.

PayMongo must enable QR Ph Payment Acceptance for this merchant before the live flow can work. Each checkout creates an amount-specific dynamic code using the Payment Intents API.

## Enable live checkout

### PayPal for international buyers

In the PayPal Developer Dashboard, open Apps & Credentials, select Sandbox, and create a REST app with a Sandbox business account. Put its client ID and secret in PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET. Keep CHECKOUT_MODE=test. If you want to test only PayPal, set PAYMONGO_ENABLED=0. Otherwise leave it at 1 and retain your PayMongo test configuration.

Set TARGET_USER=global for automatic country detection. Philippine visitors see QR Ph in pesos when PayMongo is enabled. International visitors see PayPal in US dollars. PRICE_CENTAVOS=9900 sets the local price to PHP 99.00, and PRICE_USD_CENTS=299 sets the international price to USD 2.99. When the country is unknown, checkout defaults to PayPal if configured and QR Ph otherwise. Use TARGET_USER=ph or TARGET_USER=abroad and restart to test a specific region.

Buyers can enter an optional email address in checkout. When license email is configured, the address entered at checkout takes precedence over any email returned by the payment provider. Test deliveries use TEST_RECIPIENT_EMAIL. The thank-you page also displays the license key.

The crossed-out reference price defaults to twice the current price. Use ORIGINAL_PRICE_CENTAVOS or ORIGINAL_PRICE_USD_CENTS to set a reference price in minor units, or set the corresponding field to 0 to hide it.

With aaPanel's local proxy, keep TRUST_LOCAL_PROXY=1 and make sure Nginx overwrites X-Real-IP with $remote_addr as shown above. If you use a CDN, configure Nginx to recover the visitor IP only from trusted CDN proxies. The app uses the bundled DB-IP country database locally. VPNs and proxies can affect the result. If your local reverse proxy already overwrites X-Islet-Country from a trusted source, you can enable TRUST_COUNTRY_HEADER=1 to use that header first. PayPal can hold USD payments pending if your account is not configured to accept them in Payment Receiving Preferences.

To refresh the country data, download the latest IP to Country Lite MMDB from https://db-ip.com/db/download/ip-to-country-lite, verify the decompressed file against the published checksum, replace geoip/dbip-country-lite.mmdb.gz with the downloaded gzip file, and restart the app.

For delivery even if the buyer closes PayPal before returning, add https://islet.capiroso.com/api/webhooks/paypal as a webhook for that same REST app. Subscribe to CHECKOUT.ORDER.APPROVED and PAYMENT.CAPTURE.COMPLETED. Copy the webhook ID to PAYPAL_WEBHOOK_ID. With Sandbox still selected, restart and test the Buy a license dialog using a separate Sandbox personal buyer account.

Before setting CHECKOUT_MODE=live, confirm you can receive and withdraw through your PayPal Business account. Replace the Sandbox credentials and webhook ID with the Live ones and use the production signing key. Guest card checkout depends on eligibility and buyer context. All configured providers switch together with CHECKOUT_MODE.

For each enabled provider use its approved live credentials and webhook configuration. Use the current Islet publisher private key that matches public.pem and the public key shipped with the 0.2.4 desktop installer. The package includes public verification keys. Store the private key outside served folders, restrict its file permissions to the service user, and set LICENSE_PRIVATE_KEY_FILE to its path. Set both CHECKOUT_MODE and LICENSE_MODE to live, then restart. Confirm the Buy dialog no longer shows the test notice.

Deploy the server files and rebuilt installer together when rotating the publisher key. The rebuilt installer accepts legacy device-bound licenses and cached confirmations signed with the previous keys. Older installations need the rebuilt installer to verify new confirmations. Test checkout still uses its separate signing key.

Before changing the checkout mode, run this from the project directory with the path to your new private key. It compares only the derived public key, and prints a message on a match.

    openssl pkey -in /opt/islet-signing/islet-publisher-new.pem -pubout | cmp -s public.pem - && echo "Publisher key matches"

Buyers receive an unclaimed key. Islet activates it online at /api/licenses/check. A new purchase can activate on two PCs. Existing FI2 keys remain tied to their original device. The app checks daily when online and can use its last signed confirmation for up to seven days offline. Its separate seven-day free trial still works offline. Existing FI2 keys remain usable and move to online validation when the updated app reaches the live server.

If you temporarily disable sales after going live, set CHECKOUT_MODE=off and LICENSE_MODE=live. Keep the production publisher key configured so existing customers can still recheck their licenses. Do not switch the production license endpoint to test mode after selling live licenses.

## Records and recovery

- To enable the private reports dashboard, set ADMIN_USERNAME and a unique ADMIN_PASSWORD of at least 20 characters, then restart. Visit https://islet.lspu.site/admn and sign in using those credentials. It requires valid website HTTPS and the trusted local proxy's X-Forwarded-Proto header. Use the same proxy settings from the website steps above.
- In dashboard Settings, export all daily traffic as CSV or reset homepage views and download requests for an inclusive Manila date range or all dates. Resetting traffic has no effect on orders, licenses, or support messages.
- npm run stats shows totals and the last 30 recorded days in Manila time. A view is a homepage GET and a download is an installer GET. Refreshes, bots, and interrupted transfers can count. The counter stores no IP addresses or cookies.
- npm run orders shows recent orders and email delivery status. From the server, node --env-file=.env admin.mjs license <order-id> retrieves the stored key for a paid order.
- To allow a move to another PC, run node --env-file=.env admin.mjs reset-device <order-id>. The customer's next manual activation claims the binding. To revoke a new online license, run node --env-file=.env admin.mjs revoke <order-id>. A PC that is offline can use its last confirmation until it expires.
- The verified payment, license, and email job are saved in one transaction. Retried webhooks do not create another license. Email delivery retries automatically. If an SMTP server accepted a message but the connection dropped before confirmation, a retry can deliver the same key again. Orders whose delivery remains unresolved after the retry window go to review. Check your email provider's logs before manually sending their saved key.
- Back up MongoDB and the publisher key securely and separately. Keep backups and server credentials outside public folders.

## Update an existing aaPanel install

Extract the release archive into the existing Node project folder. It contains .env.example but does not replace .env. If the existing version uses MySQL, import its data as described above before switching database settings. Run npm ci --omit=dev, then restart.
