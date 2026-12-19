# Connectio

<p align="center">
  <img src="./public/brand/connectio-logo-light.png" alt="Connectio — Connecting businesses" width="360">
</p>

Connectio brings WhatsApp customer conversations, contacts, sales pipelines,
broadcasts, and team automations together in one CRM. It is built with Next.js,
Supabase, and the official WhatsApp Business Platform.

## Features

- Shared inbox with conversation assignment, notes, and team roles.
- Contacts, tags, custom fields, CSV import, and sales pipelines.
- WhatsApp template broadcasts and delivery tracking.
- No-code automations and visual flows.
- Optional AI reply assistant with your own provider key.
- REST API and an optional read-only MCP server.
- English, Korean, Brazilian Portuguese, and Spanish UI.

## Local development

Requirements: Node.js 22.19+ and npm.

```sh
npm ci
cp .env.example .env.local
# Set the required Supabase, encryption, and Meta values in .env.local.
npm run dev
```

Open <http://localhost:3000>. Database migrations and service configuration are
documented in [`docs/`](./docs/).

## Deploy

The complete Next.js app is configured for **Cloudflare Workers**. A separate
static welcome page can be deployed to **Firebase Hosting** on its free Spark
plan; Firebase Hosting does not run this app's server, API, or auth routes.
Firebase App Hosting can run Next.js but requires the Blaze billing plan.

See [`docs/deployment-cloudflare-firebase.md`](./docs/deployment-cloudflare-firebase.md)
for setup, environment variables, preview, and deployment steps.

```sh
npm run cf:preview
npm run cf:deploy
```

The app continues to use Supabase for its database, authentication, and storage.
External provider usage and Supabase quotas are separate from hosting quotas.

## Checks

```sh
npm run typecheck
npm test
npm run lint
```

## License

MIT. See [`LICENSE`](./LICENSE).
