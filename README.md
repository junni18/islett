# Islet for aaPanel

This Node.js app serves the Islet website, browser demo, Windows installer, checkout, and private admin dashboard.

## Run locally

Use Node.js 24 or later with a MySQL database. Copy `.env.example` to `.env` and enter your database credentials. Set `PUBLIC_ORIGIN=http://127.0.0.1:3100` for local use and leave `CHECKOUT_MODE=off` until payment settings are ready.

```sh
npm ci --omit=dev
npm start
```

The default address is `http://127.0.0.1:3100`. The [aaPanel deployment guide](DEPLOY.md) covers HTTPS, MySQL, checkout, licenses, and the admin dashboard.
