# Vyntra

An India-focused, multi-vendor e-commerce marketplace with customer, seller, and admin portals. Built with Next.js, TypeScript, PostgreSQL, Supabase, and Razorpay.

[Live website](https://vyntra-modern-ecommerce-website.vercel.app/) · [Product overview](PRODUCT.md)

## Features

### Customers

- Browse categories, search products, select variants, and choose seller offers.
- Manage a shopping cart, wishlists, saved addresses, and account details.
- Check out with cash on delivery or Razorpay online payments.
- View orders, tracking details, and invoices; request cancellations and returns.
- Submit product reviews and contact support through tickets.

### Sellers

- Apply to become a seller and manage an approved vendor account.
- Manage products, variants, pricing, inventory, images, and product content.
- Manage pickup addresses, order fulfillment, returns, bank details, and payouts.

### Admins

- Review vendor applications and product listings.
- Manage orders, shipments, returns, disputes, reviews, and support tickets.
- Inspect revenue, payouts, commission settings, and audit records.
- Admin access requires two-step verification.

## Technology

| Area | Stack |
| --- | --- |
| Application | Next.js 14 App Router, React 18, TypeScript |
| Styling | Tailwind CSS, Lucide icons |
| Client state | Zustand |
| Database | PostgreSQL with Prisma 5 |
| Authentication | Supabase Auth with SSR integration |
| Payments | Razorpay |
| Media | Supabase Storage; local uploads for development |
| Rate limiting | Upstash Redis; in-memory development fallback |
| Email | SMTP through Nodemailer or Resend |
| Hosting | Vercel |

Exact dependency versions are recorded in `package-lock.json`.

## Local setup

Use Node.js and npm; the existing Vercel project uses Node.js 26.x. You also need a Supabase project with PostgreSQL and Auth configured. Use a separate development database and Razorpay test credentials for local work.

### 1. Install dependencies

```sh
git clone https://github.com/tarungupta6002-ctrl/Vyntra-Modern-Ecommerce-Website.git
cd Vyntra-Modern-Ecommerce-Website
npm ci
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and replace the placeholders with your own project settings.

```powershell
# PowerShell
Copy-Item .env.example .env
```

```sh
# macOS / Linux
cp .env.example .env
```

| Variables | Purpose |
| --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | Application database connection and migration connection |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project and public Auth configuration |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Online checkout; use matching public and server key IDs |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies incoming payment/refund notifications |
| `NEXT_PUBLIC_SITE_URL` | Public application URL used in links; locally `http://localhost:3000` |
| `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Server-side media uploads; default bucket is `vyntra-catalog-media` |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shared rate limits across serverless instances |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | SMTP email delivery |
| `RESEND_API_KEY`, `EMAIL_FROM` | Alternative email provider and sender configuration |
| `SUPPORT_EMAIL`, `SUPPORT_PHONE`, `SUPPORT_HOURS` | Support contact settings |
| `GRIEVANCE_OFFICER_NAME`, `GRIEVANCE_OFFICER_DESIGNATION`, `GRIEVANCE_OFFICER_EMAIL` | Optional grievance contact details |

Configure Supabase Auth's site URL and allowed redirect URLs for each environment, including the `/auth/callback` route. For hosted media uploads, configure the public catalog bucket and appropriate policies; see `scripts/storage-buckets-and-policies.sql` before applying it to your project.

Email uses SMTP when configured, otherwise Resend. In development, without either provider, email previews are saved in `.email-previews/`.

Keep database passwords, Razorpay secrets, and the Supabase service-role key server-only. Never prefix these with `NEXT_PUBLIC_`. Environment files are excluded from Git and Vercel source uploads; configure production values in Vercel separately.

### 3. Prepare the database

Confirm the environment points to the intended development database before running migrations.

```sh
npx prisma generate
npx prisma migrate status
npx prisma migrate deploy
```

Seed and maintenance scripts live in `scripts/`. They are not run automatically. Read a script before using it: some create catalog data, change roles, or modify existing records.

### 4. Start the application

```sh
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The development server binds to `127.0.0.1` on port `3000`.

On Windows, if PowerShell blocks `npm.ps1` or `npx.ps1`, use `npm.cmd` and `npx.cmd` instead.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run build` | Create a production build using the repository's mkdir patch |
| `npm start` | Serve the production build |
| `npm run vercel-build` | Generate Prisma Client and build Next.js for Vercel |
| `npm run lint` | Run Next.js ESLint checks |
| `npx tsc --noEmit --incremental false` | Check TypeScript types |
| `npx prisma migrate status` | Inspect database migration status |
| `npx prisma migrate deploy` | Apply pending migrations to the configured database |

The production build downloads the configured Google font, so it needs network access.

## Checkout and payment integrity

- Seller offers and offer variants are checked against the selected product and catalog variant.
- Checkout requires an idempotency key. A user-scoped database constraint and transaction locking protect retries across server instances.
- COD requests reject online payment references.
- Online checkout verifies the payment signature, gateway-order ownership, currency, amount, and captured status.
- For captured-payment events (`payment.captured` and `order.paid`), the order update and event record are committed together so a failed update can be retried.
- For refund events (`refund.processed` and `refund.failed`), the refund is updated before the event record is written. If writing that record fails, the error is suppressed and the handler returns HTTP 200, so Razorpay does not retry that event.
- Each new order receives an address snapshot. Editing a saved address does not change that order's delivery details.
- Return and dispute deadline helpers use Indian Standard Time calendar calculations.

Razorpay's webhook endpoint is `/api/payment/razorpay/webhook`. The handler supports `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, and `refund.failed`. Configure the webhook secret to match the environment receiving those events.

## Verification

Run the checkout regression suite without connecting to a live database or payment gateway:

```sh
node --test scripts/test-checkout-integrity.cjs
```

It executes production handlers with isolated database and gateway doubles, covering offer validation, payment binding, checkout retries, concurrency, webhook failure recovery, and address protection.

The migration check uses an isolated PGlite database. PGlite is an optional test dependency and is not included in the application's dependencies. Install it in a separate test directory and pass the absolute path to its package:

```sh
node scripts/test-checkout-migration.cjs /absolute/path/to/node_modules/@electric-sql/pglite
```

Other scripts named `test-*.cjs` may connect to the configured database or require seeded accounts and orders. Inspect them before running them. Mocked regression checks do not replace a full checkout/payment test in a dedicated test environment.

## Deployment

The existing production site is hosted on Vercel. Use the repository's `vercel-build` script and configure the production environment variables in the Vercel project.

1. Run the relevant checks and create a production build.
2. Review pending migrations and back up affected production data.
3. Apply compatible database migrations before deploying code that depends on them.
4. Deploy through the linked Vercel project or its configured Git integration.
5. Check the homepage, checkout page, authentication guards, and `/api/health`.

For CLI deployment to an already linked project:

```sh
npx vercel login
npx vercel --prod
```

`npm run vercel-build` generates the Prisma client but **does not apply database migrations**. Apply migrations as a separate deployment step.

The health endpoint returns database status under `data.database.status`; inspect this value rather than relying only on HTTP 200.

## Project structure

```text
prisma/
  schema.prisma          Database models and enums
  migrations/            Versioned schema changes
public/                  Static assets
scripts/                 Maintenance, seed, and verification scripts
src/
  app/                   Storefront, account, seller, admin, and API routes
  components/            Shared and feature-specific React components
  data/                  Catalog and fallback data
  hooks/                 Client hooks
  lib/                   Auth, checkout, payments, orders, storage, and policy logic
  store/                 Zustand stores
  types/                 Shared TypeScript types
```

Useful entry points: [`src/app/api/checkout/route.ts`](src/app/api/checkout/route.ts), [`src/lib/checkout-calculator.ts`](src/lib/checkout-calculator.ts), [`src/lib/auth.ts`](src/lib/auth.ts), and [`src/lib/date-utils.ts`](src/lib/date-utils.ts).
