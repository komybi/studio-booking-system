# ENA Studio Booking System

The ENA Studio Booking System is a web application built for the Ethiopian News Agency to reserve broadcast studios for productions. It replaces manual studio scheduling with one authenticated workspace where staff request studio time and studio administrators review those requests, with a guarantee that no two reservations, or a reservation and a maintenance window, ever occupy the same studio at the same minute. The application runs on Next.js (App Router) with TypeScript and MongoDB, presents a bilingual English/Amharic interface whose booking dates follow the Ethiopic calendar, controls access through role-based permissions, sends notifications by email and Telegram, and produces daily, weekly, and monthly reports with PDF, Excel, CSV, and HTML-table exports. It is deployed on Vercel.

## Features

**Authentication and accounts**

- Sign in with a username or email address and a password, with optional Google sign-in and Cloudflare Turnstile captcha on the public forms.
- Forgot-password and reset-password flows with single-use links that expire after 30 minutes, plus password change for signed-in users.
- Administrator-managed account lifecycle: create users (or bootstrap the very first Super Admin at `/register`), edit them, delete them, and reset their passwords to a temporary value.
- Sessions last seven days server-side, with a browser-side sign-out after 30 minutes of inactivity and a countdown warning during the final minute.

**Bookings**

- Multi-step booking requests with strict validation of priority, guest counts, phone numbers, dates, times, and studio selection, rejecting past dates computed in Africa/Addis_Ababa time.
- Conflict prevention in three layers: a pre-check against same-day bookings and maintenance windows, a unique per-minute reservation-slot index that makes concurrent inserts fail atomically, and a re-validation before a pending booking is approved.
- Conflicting requests receive a response that lists the conflicting reservations, suggests the next available time slot, and names alternative free studios.
- Approval and rejection by Studio Administrators, editing of pending requests by Department Heads, and schedule adjustment of any booking by Studio Administrators, all with audit entries and requester notifications.
- A month-grid studio calendar showing bookings and maintenance windows colored per studio, with a legend, a Today button, and a day drill-down.

**Departments, guests, and languages**

- Managed department and language reference lists that merge built-in defaults with saved entries, reject duplicates, and refuse deletion while a booking or user still references the entry.
- A guest directory derived from booking records, limited to users with guest-dashboard access.

**Roles and access control**

- Built-in roles (Super Admin, Studio Admin, Department Head, Principal, Studio User/Viewer) plus fully custom roles with per-role dashboard, functionality, management, and booking-column permissions.
- Authorization enforced server-side in every route handler, not only in the interface, including own-bookings-only visibility and report scoping.

**Notifications**

- An in-app notification center with unread badge, plus delivery of booking events by email and Telegram, idempotent per event and recipient.
- Studio Administrators and the responsible person are notified of urgent bookings; requesters are notified of approvals, rejections, and schedule adjustments.

**Reports and exports**

- Daily, weekly, and monthly booking reports computed server-side in Africa/Addis_Ababa time, scoped by the user's visibility permission.
- Downloads as a landscape PDF table, an XLSX workbook, a CSV file, and an Excel-openable HTML table, all generated without external spreadsheet services.

**Maintenance, audit, and integrations**

- Maintenance windows created and removed by Studio Administrators that occupy the same reservation slots as bookings and therefore block conflicting reservations.
- A system log exposing the 500 most recent audit entries covering submitted, edited, schedule-adjusted, approved, rejected, and maintenance actions.
- A Telegram bot integration: users link their chat through a single-use deep link, and an authenticated webhook binds the chat to the account.
- A guided product tour that starts once per user and role, adapts its steps to what the role can do, and can be re-run at any time.

## Tech stack

- Next.js 16 (App Router) with React 19, in TypeScript.
- MongoDB through the official driver; pnpm as the package manager and build tool.
- Tailwind CSS 4 for styling, with `shadcn` and `tw-animate-css` imported by the global stylesheet, and `clsx`, `tailwind-merge`, and `class-variance-authority` behind the shared button component and `cn` helper.
- `lucide-react` icons, `driver.js` for the product tour, `jspdf` for report PDFs, `nodemailer` for outbound email, and `@vercel/analytics` for production analytics.

## Getting started

You need Node.js (20 or newer) and pnpm. If pnpm is not installed yet, enable it through Corepack with `corepack enable`, or install it globally with `npm install -g pnpm`.

Clone the repository and install the dependencies:

```bash
git clone <repository-url>
cd studio-booking-system
pnpm install
```

Before starting the dev server, configure the environment variables described in the table below. Only `MONGODB_URI` is required for anything beyond a local demo; without it the application runs against an in-memory database whose data disappears on restart, which is fine for trying the interface locally but nothing more.

Then start the development server:

```bash
pnpm dev
```

That runs `next dev --hostname 0.0.0.0`, so the app is reachable at `http://localhost:3000` and from other machines on your network. Other scripts are `pnpm build` for a production build and `pnpm start` to serve that build locally.

One caveat worth knowing early: the Next.js version in this repository may differ from what documentation and tutorials online describe, and its APIs and file conventions may not match them. When something behaves unexpectedly, check the guides bundled with the installed `next` package under `node_modules/next/dist/docs/` rather than relying on memory or search results.

## Environment variables

Copy `.env.example` to `.env.local` and fill in any values needed for local development. The application reads the following variables. For deployment, set them in the Vercel project settings. Variables marked as platform-provided are injected by Next.js or Vercel and should not be set by hand.

| Variable                         | Purpose                                                                                                       | Required?                                               | Notes                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                    | Connection string for the MongoDB client; selects real database mode.                                         | Required in production                                  | Without it the app falls back to an in-memory shim that is meant for local development only.                                                                  |
| `MONGODB_DB`                     | Database name passed to the Mongo client.                                                                     | Optional                                                | Defaults to `studioflow`.                                                                                                                                     |
| `APP_BASE_URL`                   | Public origin used to build links sent in emails, OAuth redirect URIs, and password-reset links.              | Optional but recommended                                | Example: `https://studio-booking-system-lac.vercel.app`. In production falls back to that hardcoded origin; in development it derives from the request URL.   |
| `AUTH_GOOGLE_ID`                 | Google OAuth client ID (preferred variable name).                                                             | Optional (enables Google sign-in)                       | Falls back to `GOOGLE_CLIENT_ID`; when neither is set, Google sign-in is disabled and hidden.                                                                 |
| `GOOGLE_CLIENT_ID`               | Alternate name for the Google OAuth client ID.                                                                | Optional                                                | Used only when `AUTH_GOOGLE_ID` is unset.                                                                                                                     |
| `AUTH_GOOGLE_SECRET`             | Google OAuth client secret (preferred variable name).                                                         | Optional (with the client ID, enables Google sign-in)   | Falls back to `GOOGLE_CLIENT_SECRET`.                                                                                                                         |
| `GOOGLE_CLIENT_SECRET`           | Alternate name for the Google OAuth client secret.                                                            | Optional                                                | Used only when `AUTH_GOOGLE_SECRET` is unset.                                                                                                                 |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile site key, served to browsers through the auth-config endpoint.                           | Optional (enables captcha together with the secret key) | An empty value disables captcha.                                                                                                                              |
| `TURNSTILE_SECRET_KEY`           | Cloudflare Turnstile secret used to verify captcha tokens server-side.                                        | Optional (with the site key, enables captcha)           | Captcha is enabled only when the site key and secret are both set; exactly one of the two yields an explicit misconfiguration error (HTTP 503).               |
| `SMTP_HOST`                      | SMTP hostname for all outbound email (booking notifications, account credentials, reset links).               | Optional (enables email delivery)                       | When unset, email delivery is skipped and the forgot-password endpoint returns HTTP 503.                                                                      |
| `SMTP_PORT`                      | SMTP port; port 465 selects the secure transport.                                                             | Optional                                                | Defaults to `587`.                                                                                                                                            |
| `SMTP_USER`                      | SMTP authentication username; also used as the From address domain when `MAIL_FROM` carries no address.       | Optional (with the other SMTP settings, enables email)  | Email is skipped without it.                                                                                                                                  |
| `SMTP_PASSWORD`                  | SMTP authentication password.                                                                                 | Optional (with the other SMTP settings, enables email)  | Email is skipped without it.                                                                                                                                  |
| `MAIL_FROM`                      | From header for all outbound email; participates in the "SMTP configured" check.                              | Optional (required for email to be enabled)             | Example: `Studio Booking System <no-reply@example.com>`. When absent or lacking an address, the display name defaults to `Studio Booking System <SMTP_USER>`. |
| `TELEGRAM_BOT_TOKEN`             | Telegram bot token; enables the Telegram integration and is the input to the webhook secret derivation.       | Optional (enables Telegram notifications)               | When unset, Telegram endpoints report "not configured" (HTTP 503) and delivery is skipped.                                                                    |
| `NODE_ENV`                       | Runtime mode used for Mongo client caching, app-URL resolution, and rendering Vercel Analytics in production. | Platform-provided (do not set manually)                 | Set automatically by Next.js/Vercel.                                                                                                                          |
| `VERCEL_PROJECT_PRODUCTION_URL`  | Vercel-injected production host used to build the Telegram webhook URL.                                       | Platform-provided (do not set manually)                 | Falls back to the incoming request URL's origin.                                                                                                              |

Secrets (`MONGODB_URI`, the Google client secret, `TURNSTILE_SECRET_KEY`, `SMTP_USER`, `SMTP_PASSWORD`, `TELEGRAM_BOT_TOKEN`) belong in encrypted environment variables, never in the repository.

## Project structure

```text
app/                      Pages and route handlers (App Router)
  page.tsx                The single authenticated workspace: login, bookings, calendar, reports, admin sections
  layout.tsx              Root layout and metadata
  globals.css             Tailwind-based global stylesheet
  register/               Initial-administrator setup page, shown only while no users exist
  reset-password/         Password-reset page opened from the reset link
  api/                    All server logic, one folder per endpoint
    auth/                 Login/logout, session, account creation and management, Google OAuth, forgot/reset password
    bookings/             Booking submission, listing, approval/rejection, editing, schedule adjustment
    booking-conflicts/    Studio-Admin conflict lookup with free-studio and next-slot suggestions
    departments/          Department reference-list management
    guests/               Guest directory derived from bookings
    languages/            Booking-form language reference-list management
    maintenance/          Maintenance windows that block studio reservations
    notifications/        In-app notification center
    reports/              Daily/weekly/monthly report data
    roles/                Custom role creation and editing
    system-log/           Audit trail for management users
    telegram/             Account linking plus the authenticated bot webhook
components/               Reusable widgets: Ethiopic-calendar date picker, product tour, Turnstile widget, shared button
lib/                      Domain modules shared by the routes
  db.ts, authSession.ts           Database connection and session handling
  userRoles.ts, roleAccess.ts     Role definitions, permissions, and effective role resolution
  bookingAvailability.ts         Conflict checking and per-minute reservation slots
  bookingNotifications.ts        Notification fan-out with email and Telegram delivery
  bookingReportExcel.ts          XLSX, CSV, and HTML-table exports
  monthlyBookingReport.ts        PDF report export
  ethiopicCalendar.ts, i18n.ts   Ethiopic calendar math and English/Amharic translation
  departments.ts, languages.ts   Reference-list defaults and helpers
  googleAuth.ts, turnstile.ts    Google OAuth and Turnstile verification
  mail.ts, telegram.ts           SMTP and Telegram Bot API clients
  phone.ts, appUrl.ts, utils.ts  Phone normalization, public-URL resolution, shared helpers
public/                   Static assets, including the ENA logo
```

## Deployment

The project deploys on Vercel. Each route handler under `app/api/` runs there as a serverless function invoked per request, while the workspace page and the register and reset-password pages are served as client-side React output; there is no long-running application server. MongoDB is external and reached over the network from those functions through `MONGODB_URI`, so that variable must be set in production, where the in-memory fallback is not viable.

Because the repository contains no `.env.example` and no `vercel.json`, all configuration is entered as environment variables in the Vercel project settings for the Production and Preview environments, using the table above. Vercel builds with pnpm, the package manager declared in `package.json`, running `pnpm build` (`next build`) behind the scenes.

Three registrations must point at the deployed domain. The Google OAuth redirect URI is derived from the application's public URL, so the deployment origin must be an authorized redirect URI in the Google OAuth client configuration. The Telegram webhook URL (`<origin>/api/telegram/webhook`) is registered automatically when a user links their account and must be publicly reachable. Password-reset links embed the same public URL for the reset page. Setting `APP_BASE_URL` explicitly keeps all three correct regardless of preview URLs.

## Further documentation

See [SPECIFICATION.md](SPECIFICATION.md) for the full functional and non-functional requirements, the environment-variable inventory, and the deployment model.
