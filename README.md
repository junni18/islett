# Islet web app

This Node.js app serves the Islet website, browser demo, Windows installer, checkout, and private admin dashboard.

## Run locally

Use Node.js 24 or later with MongoDB Atlas or a MongoDB replica set. Copy `.env.example` to `.env` and set `MONGODB_URI`. Set `PUBLIC_ORIGIN=http://127.0.0.1:3100` for local use and leave `CHECKOUT_MODE=off` until payment settings are ready.

```sh
npm ci --omit=dev
npm start
```

The default address is `http://127.0.0.1:3100`. The [deployment guide](DEPLOY.md) covers Render, aaPanel, checkout, and migrating existing license records.
