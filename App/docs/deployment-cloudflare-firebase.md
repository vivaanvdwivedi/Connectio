# Connectio deployment

Connectio is a server-rendered Next.js app. Cloudflare Workers hosts the
application; Firebase Hosting serves a separate static welcome page. The
Firebase Spark plan cannot run the Next.js server, API routes, or Supabase
session middleware. Firebase App Hosting supports Next.js, but requires the
Blaze billing plan.

The app still uses Supabase for its database, authentication, and storage.
Free hosting tiers do not make those external services or WhatsApp/AI API usage
free.

## Cloudflare Workers — full application

The Workers adapter is OpenNext. The app's Next.js version is pinned to a
version supported by the adapter.

1. Install Node.js 22.19 or newer and npm dependencies:

   ```sh
   npm ci
   ```

2. Set up Supabase and the other required services using
   [`.env.example`](../.env.example). For a local deployment build, create
   `.env.local` and set at least `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`. These `NEXT_PUBLIC_*` values are embedded
   into the client bundle at build time. For Workers Builds, add both values
   as build variables in the Cloudflare dashboard; do not commit them.

3. Authenticate Wrangler and test the app in the Workers runtime:

   ```sh
   npx wrangler login
   npm run cf:preview
   ```

4. Deploy the Worker:

   ```sh
   npm run cf:deploy
   ```

   Wrangler creates the `connectio` Worker. Configure runtime variables and
   secrets under **Workers & Pages → connectio → Settings → Variables and
   Secrets**. Store private values as secrets, not plaintext variables. At
   minimum, configure the Supabase service-role key, encryption key, and Meta
   app secret before using their features. Set `NEXT_PUBLIC_SITE_URL` to the
   canonical Worker URL for invite and site links.

5. Add the deployed HTTPS URL as a redirect/callback URL in Supabase Auth and
   set the webhook callback URL in Meta. Keep `.env.local`, `.dev.vars`, and
   private keys out of Git.

The included Wrangler configuration uses Worker assets and enables request
observability. Supabase remains the data store; no database or R2 bucket is
created automatically. Rate limits currently use in-memory state, which is
local to each Worker isolate rather than shared globally. Add a shared rate
limit backend if you need consistent global enforcement.

If you use delayed automations or flows, configure a scheduled HTTPS pinger
for `/api/automations/cron` and `/api/flows/cron`, and set the
`AUTOMATION_CRON_SECRET` Worker secret. Send it in the `x-cron-secret` request
header; both endpoints return `503` until the secret is configured.

## Firebase Hosting — separate static welcome page

Firebase Hosting serves only the small static site in
[`firebase/public/`](../firebase/public/). It contains no app data, secrets,
server functions, authentication, or Next.js output.

1. Install the Firebase CLI and authenticate:

   ```sh
   npm install --global firebase-tools
   firebase login
   ```

2. Create/select a Firebase project and associate it with this checkout:

   ```sh
   firebase use --add
   ```

3. After the Cloudflare Worker is deployed, replace the placeholder URL in
   [`firebase/public/site-config.js`](../firebase/public/site-config.js) with
   its HTTPS URL.

4. Preview and deploy the static site:

   ```sh
   firebase hosting:channel:deploy preview
   firebase deploy --only hosting
   ```

The static site disables its app link until a valid Cloudflare URL is set.
Firebase Hosting's free quota and platform terms can change; check the current
[Firebase pricing](https://firebase.google.com/pricing) before deployment.
