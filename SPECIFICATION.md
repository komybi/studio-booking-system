# ENA Studio Booking System — Software Specification

**Product:** ENA Studio Booking System (internal name "Studioflow")
**Codebase:** `d:/studio-booking-system`
**Document scope:** Functional requirements, non-functional requirements, environment variables, and deployment model, all derived directly from the application source code.

---

## 1. Project Overview

The ENA Studio Booking System is a web application used by the Ethiopian News Agency (ENA) to reserve broadcast studios for productions. It replaces manual studio scheduling with a single authenticated workspace where staff request studio time, studio administrators review those requests, and the system guarantees that no two reservations, or a reservation and a maintenance window, ever occupy the same studio at the same minute.

The system is built with Next.js 16 (App Router) and TypeScript. The user interface is a single bilingual (English/Amharic) client application with an Ethiopic-calendar date picker, served at `/`, plus two standalone pages: an initial-administrator setup page (`/register`) and a password-reset page (`/reset-password`). All server logic is exposed through App Router route handlers under `app/api/**`.

Core capability areas implemented in the codebase:

- **Authentication and accounts** — username/email and password login, Google OAuth sign-in, forgot/reset password, administrator-managed user lifecycle, and Cloudflare Turnstile captcha on public forms.
- **Bookings** — multi-step booking requests with strict validation, three-layer conflict prevention, approval/rejection workflow, request editing, and schedule adjustment by studio administrators.
- **Studio calendar** — a month-grid view of bookings and maintenance windows with per-studio coloring.
- **Departments, guests, and languages** — managed reference lists used by bookings and user accounts, plus a guest directory derived from booking records.
- **Roles and access control** — built-in roles (Super Admin, Studio Admin, Department Head, Principal, Studio User/Viewer) plus fully custom roles with per-role dashboard, functionality, management, and booking-column permissions.
- **Notifications** — in-app notification center with email and Telegram delivery for booking events.
- **Reports** — daily/weekly/monthly booking reports with PDF, XLSX, CSV, and HTML-table exports.
- **Maintenance scheduling** — maintenance windows that block studio reservations.
- **System log** — an audit trail of all booking and maintenance actions.
- **Telegram integration** — a bot webhook that lets users link their Telegram chat to their account for notifications.
- **Internationalization** — English/Amharic UI translation with Ethiopic calendar support anchored to the Africa/Addis_Ababa timezone, and a guided product tour.

Data is stored in MongoDB when a connection string is configured. The code also contains an in-memory database shim used when no MongoDB connection string is present; that shim exists for local development only and is not viable in production (see Section 5).

The application contains no test suite, linting configuration, README, or `.env.example` file; this document is the primary specification.

---

## 2. Functional Requirements

Each requirement states an observable behavior and names the implementing file. All paths are relative to the repository root.

### Authentication and account management

- **FR-1** The system shall authenticate users with a username or email address and a password, verifying a Cloudflare Turnstile token before checking credentials and creating a session. *Source: `app/api/auth/route.ts`, `lib/turnstile.ts`, `lib/authSession.ts`.*
- **FR-2** The system shall maintain login sessions for seven days using an httpOnly, SameSite=Lax cookie (marked `secure` on HTTPS requests) backed by a server-side session document, and shall return the current user with their role-derived permissions on request. *Source: `lib/authSession.ts`, `app/api/auth/route.ts` (`GET ?resource=me`).*
- **FR-3** The system shall terminate a session on logout by deleting the session document and clearing the cookie. *Source: `app/api/auth/route.ts`.*
- **FR-4** The system shall expose a public configuration endpoint reporting whether Google sign-in and Turnstile captcha are enabled (including the Turnstile site key), so pages render those controls only when configured. *Source: `app/api/auth/config/route.ts`.*
- **FR-5** The system shall offer Google OAuth sign-in that redirects to Google's consent screen, validates a state cookie on callback, exchanges the authorization code, requires a verified email address, and signs the matching existing account into a normal session while rejecting unknown email addresses. *Source: `app/api/auth/google/route.ts`, `app/api/auth/google/callback/route.ts`, `lib/googleAuth.ts`.*
- **FR-6** The system shall accept forgot-password requests (Turnstile-gated) and, when SMTP is configured, email a single-use password-reset link that expires after 30 minutes, always returning the same neutral response regardless of whether the email exists. *Source: `app/api/auth/forgot-password/route.ts`, `lib/authSession.ts`, `lib/appUrl.ts`.*
- **FR-7** The system shall reset a password from a valid reset token, enforcing a minimum length of 8 characters, invalidating the used token, and revoking all of the user's active sessions. *Source: `app/api/auth/reset-password/route.ts`, `app/reset-password/page.tsx`.*
- **FR-8** The system shall let signed-in users change their own password when it is at least 8 characters long. *Source: `app/api/auth/route.ts` (`action: 'change-password'`).*
- **FR-9** The system shall permit account creation only by a management-level administrator, or for the very first account when no users exist (initial Super Admin bootstrap exposed by a bootstrap-status resource and the `/register` page); creation validates username uniqueness and length, email format, Ethiopian phone number normalization, role, and department, and either emails a temporary password via SMTP or returns it to the administrator. *Source: `app/api/auth/route.ts` (`action: 'register'`), `app/register/page.tsx`, `lib/phone.ts`.*
- **FR-10** The system shall let management-level administrators list, edit (name, email, role, department, phone), and delete user accounts, with Super Admin accounts protected from plain-admin management and self-deletion refused. *Source: `app/api/auth/route.ts`, `app/page.tsx`.*
- **FR-11** The system shall let management administrators reset another user's password to a temporary value, mark the account for password change, revoke the target's sessions, and email the new credentials when SMTP is configured. *Source: `app/api/auth/route.ts` (`action: 'admin-reset-password'`).*
- **FR-12** The system shall sign a user out after 30 minutes of browser inactivity, showing a countdown warning during the final 60 seconds with a "stay signed in" option. *Source: `app/page.tsx`.*

### Bookings and conflict checking

- **FR-13** The system shall accept booking submissions only from signed-in users holding booking-creation permission, validating priority (Urgent/Standard), whole-number guest counts, Ethiopian-normalized phone numbers, required fields, a mandatory urgency reason for Urgent priority, responsible-email format, strict ISO date and time shapes with end-after-start times, studio membership in the fixed studio whitelist, and rejection of past dates computed in Africa/Addis_Ababa time. *Source: `app/api/bookings/route.ts`, `lib/userRoles.ts`, `lib/phone.ts`, `lib/ethiopicCalendar.ts`, `lib/bookingAvailability.ts`.*
- **FR-14** The system shall prevent double-booking by (a) pre-checking the requested time range against same-day bookings and maintenance windows, (b) enforcing a unique index over per-minute reservation slots so concurrent inserts fail atomically, and (c) re-validating conflicts before approving a pending booking. *Source: `lib/bookingAvailability.ts`, `app/api/bookings/route.ts`.*
- **FR-15** The system shall respond to a conflicting booking request with HTTP 409 that enumerates the conflicting reservations and suggests the next available time slot and alternative free studios. *Source: `app/api/bookings/route.ts`, `lib/bookingAvailability.ts`, `app/page.tsx`.*
- **FR-16** The system shall list bookings for the signed-in user, returning all bookings (up to 300) to users holding bookings visibility and only the user's own requests otherwise, and additionally returning maintenance windows (up to 300) to users with calendar access. *Source: `app/api/bookings/route.ts`.*
- **FR-17** The system shall let only Studio Administrators approve or reject Pending bookings, refuse transitions of already-reviewed bookings, record reviewer identity and timestamp, write an audit entry, and notify the requester of the outcome. *Source: `app/api/bookings/route.ts` (PATCH).*
- **FR-18** The system shall let Department Heads edit their own Pending booking requests with full re-validation and conflict re-checking, and let Studio Administrators adjust the studio and time of any booking with a conflict re-check, an audit entry, and a requester notification. *Source: `app/api/bookings/route.ts` (PATCH actions `edit` and `adjust-schedule`).*
- **FR-19** The system shall provide a Studio-Admin-only conflict lookup endpoint that, for a given date, time range, and studio, returns conflicting reservations, alternative free studios, the next available time, and the occupied minute slots. *Source: `app/api/booking-conflicts/route.ts`.*
- **FR-20** The system shall present bookings in a table whose visible columns depend on the signed-in user's role, with clickable rows opening booking details, urgent bookings visually flagged, and approve/reject/call-requester actions for authorized roles. *Source: `app/page.tsx`, `lib/userRoles.ts`.*
- **FR-21** The system shall render a month-grid studio calendar showing bookings and maintenance windows colored per studio, with a studio legend, a Today button, and a day drill-down listing that day's reservations. *Source: `app/page.tsx`, `lib/bookingAvailability.ts`.*

### Departments

- **FR-22** The system shall list departments as the union of built-in defaults (English, Arabic, Amharic, French, Somali), saved departments, and departments referenced by bookings or users, excluding tombstoned deletions. *Source: `app/api/departments/route.ts`, `lib/departments.ts`.*
- **FR-23** The system shall let management-level administrators add departments with normalized names of 1–80 characters (rejecting duplicates) and delete departments, refusing deletion while any booking or user still references the department and otherwise recording a deletion tombstone. *Source: `app/api/departments/route.ts`, `app/page.tsx`.*

### Guests

- **FR-24** The system shall present a guest directory, limited to users holding the guests dashboard permission, derived from up to 500 booking records that carry guest details (guest name and known/unknown status, count, presenter, contacts, requester role). *Source: `app/api/guests/route.ts`, `app/page.tsx`.*

### Roles and role-based access

- **FR-25** The system shall provide the built-in roles Super Admin, Studio Admin, Department Head, Principal, and Studio User/Viewer, each defining dashboard permissions (overview, bookings, guests, calendar, reports), functionality permissions (booking creation), visible booking columns, and management permissions (user management, roles, departments, system log), with legacy role-name spellings normalized to canonical keys. *Source: `lib/userRoles.ts`.*
- **FR-26** The system shall resolve effective role definitions by merging built-in roles with custom roles from the roles collection and per-role overrides, with Super Admin always retaining full access and custom roles gaining management access only when all management permissions are enabled. *Source: `lib/roleAccess.ts`, `lib/userRoles.ts`.*
- **FR-27** The system shall let management-level administrators create, update, and delete custom roles (rejecting reserved names and roles still assigned to users, restricting protected-role edits to Super Admins) and shall refresh the signed-in user's session permissions after role changes affecting them. *Source: `app/api/roles/route.ts`, `app/page.tsx`.*

### Notifications

- **FR-28** The system shall maintain an in-app notification center returning the signed-in user's 30 most recent notifications and marking individual notifications as read with ownership checks. *Source: `app/api/notifications/route.ts`, `app/page.tsx`.*
- **FR-29** The system shall publish booking notifications idempotently per (event, recipient) using a dedupe key, and attempt email and Telegram delivery with a queued → sending → sent/failed/skipped state machine recorded per channel, skipping a channel when it is unconfigured or the recipient lacks an address/chat link. *Source: `lib/bookingNotifications.ts`.*
- **FR-30** The system shall notify all Studio Administrators and the booking's responsible person when an urgent booking is submitted, and notify requesters on approval, rejection, and schedule adjustment. *Source: `app/api/bookings/route.ts`, `lib/bookingNotifications.ts`.*

### Reports

- **FR-31** The system shall produce report data for users holding the reports permission for daily, weekly, and monthly periods computed server-side in Africa/Addis_Ababa time, scoped to all bookings or only the requester's own depending on the user's visibility permission, returning period bounds, totals by status, and up to 1000 booking rows. *Source: `app/api/reports/route.ts`, `lib/userRoles.ts`.*
- **FR-32** The system shall render a reports interface with period selection (daily/weekly/monthly), month or date-range navigation, localized labels, live totals, and download buttons. *Source: `app/page.tsx`.*
- **FR-33** The system shall export the monthly (or other period) booking report as a landscape PDF table with counts, wrapped columns, and pagination, generated client-side on demand. *Source: `lib/monthlyBookingReport.ts`, `app/page.tsx`.*
- **FR-34** The system shall export the booking report as an XLSX workbook, a CSV file, and an Excel-openable HTML table, generated without external spreadsheet dependencies and downloaded as `studio-bookings-<periodKey>.<ext>`. *Source: `lib/bookingReportExcel.ts`, `app/page.tsx`.*

### Maintenance

- **FR-35** The system shall let Studio Administrators create maintenance windows (validated for studio, date, and times, refusing past dates) that occupy the same per-minute reservation slots as bookings and therefore block conflicting reservations, returning existing conflicts rather than displacing bookings, and shall let them delete maintenance windows; both actions write audit entries. *Source: `app/api/maintenance/route.ts`, `lib/bookingAvailability.ts`, `app/page.tsx`.*

### System log

- **FR-36** The system shall expose an audit trail of the 500 most recent booking-audit entries (actor, action, booking identifier, changed fields, timestamps) to management-level users, covering the actions submitted, edited, schedule-adjusted, approved, rejected, maintenance-created, and maintenance-removed. *Source: `app/api/system-log/route.ts`, `app/api/bookings/route.ts`, `app/api/maintenance/route.ts`, `app/page.tsx`.*

### Languages and internationalization

- **FR-37** The system shall let users switch the interface between English and Amharic, persisting the choice in the browser, synchronizing it across components, translating the UI string catalog, and formatting dates with the Amharic locale when selected. *Source: `lib/i18n.ts`, `app/page.tsx`.*
- **FR-38** The system shall manage the booking-form language list with the same semantics as departments: merged built-in defaults (English, Arabic, Amharic, French, Somali), unique-key storage, deletion refused while in use, and deletion tombstones. *Source: `app/api/languages/route.ts`, `lib/languages.ts`, `app/page.tsx`.*
- **FR-39** The system shall convert exactly between Gregorian and Ethiopic calendar dates (13 months, 30-day months plus 5/6-day Pagume, leap-year rule) and anchor "today" and all booking/report date logic to Africa/Addis_Ababa time. *Source: `lib/ethiopicCalendar.ts`.*
- **FR-40** The system shall provide a date picker driven by the Ethiopic calendar showing Ethiopic month/year with the Gregorian equivalent, blocking past dates and offering a Today shortcut, used for booking dates. *Source: `components/ethiopian-date-picker.tsx`, `app/page.tsx`.*

### Telegram integration

- **FR-41** The system shall expose a Telegram bot integration that calls the Telegram Bot API (getMe, getWebhookInfo, setWebhook, sendMessage) and derives a webhook secret from the bot token. *Source: `lib/telegram.ts`.*
- **FR-42** The system shall register the public `/api/telegram/webhook` URL (preferring the Vercel production host when available) as the bot's webhook with the derived secret token when a user links their account. *Source: `lib/telegram.ts`, `app/api/telegram/route.ts`.*
- **FR-43** The system shall let a signed-in user link their Telegram chat by generating a single-use link code expiring in 15 minutes and a `t.me` deep link, and unlink an existing chat. *Source: `app/api/telegram/route.ts`, `app/page.tsx`.*
- **FR-44** The system shall accept Telegram webhook messages only when the secret-token header matches, and shall bind the chat identifier to the account owning an unexpired link code presented via `/start`, confirming the link in chat. *Source: `app/api/telegram/webhook/route.ts`, `lib/telegram.ts`.*

### Registration page and product tour

- **FR-45** The system shall show the initial-administrator setup form at `/register` only while no user accounts exist, creating the first Super Admin account with Turnstile protection and bilingual labels; there is no open self-service registration thereafter. *Source: `app/register/page.tsx`, `app/api/auth/route.ts`.*
- **FR-46** The system shall offer a guided product tour that starts automatically once per (user, role), remembers completion per user, re-renders translated steps on language change, includes role-aware steps (for example the New booking step only for booking-capable roles), and can be re-run from a persistent trigger. *Source: `components/product-tour.tsx`, `app/page.tsx`.*

---

## 3. Non-Functional Requirements

### Security

- **NFR-1** Passwords shall be stored as salted SHA-256 hashes (per-user random salt) and compared server-side; this is the implemented scheme (a deliberate trade-off rather than a slow KDF such as bcrypt/argon2). *Source: `lib/authSession.ts`, `app/api/auth/route.ts`.*
- **NFR-2** Sessions shall use 32-byte random tokens stored server-side with a 7-day expiry, httpOnly SameSite=Lax cookies secured on HTTPS, and per-request server-side re-validation in every privileged route handler. *Source: `lib/authSession.ts`, `app/api/**/route.ts`.*
- **NFR-3** Password reset tokens shall be stored only as SHA-256 hashes, be single-use with a 30-minute expiry, and their use shall revoke all of the user's sessions. *Source: `app/api/auth/forgot-password/route.ts`, `app/api/auth/reset-password/route.ts`.*
- **NFR-4** Cloudflare Turnstile captcha shall protect login, registration, forgot-password, and reset-password submissions whenever both Turnstile keys are configured; a missing pair disables captcha silently, and exactly one configured key yields an explicit misconfiguration error (HTTP 503) rather than an unprotected form. *Source: `lib/turnstile.ts`, `components/turnstile-widget.tsx`, `app/api/auth/config/route.ts`.*
- **NFR-5** Google OAuth shall carry a random state value in a 10-minute httpOnly cookie, and only verified email profiles shall be matched to existing accounts, with no implicit account creation. *Source: `app/api/auth/google/route.ts`, `app/api/auth/google/callback/route.ts`, `lib/googleAuth.ts`.*
- **NFR-6** Telegram webhook requests shall be authenticated by a secret-token header derived from the bot token (unauthenticated calls rejected with HTTP 401), and account-link codes shall be single-use with a 15-minute expiry. *Source: `app/api/telegram/webhook/route.ts`, `lib/telegram.ts`, `app/api/telegram/route.ts`.*
- **NFR-7** Every API boundary shall validate input before storage: email-format checks, Ethiopian phone canonicalization, integer guest counts, studio/date/time whitelists, identifier validity checks, department/language name normalization with length caps, and optimistic-concurrency filters on status transitions. *Source: `app/api/bookings/route.ts`, `lib/phone.ts`, `lib/bookingAvailability.ts`, `app/api/departments/route.ts`, `app/api/languages/route.ts`.*
- **NFR-8** Authorization shall be enforced server-side in each route handler (management access, Studio Admin, permission-based scopes such as own-bookings-only visibility and report scoping), not only in the UI. *Source: `app/api/**/route.ts`, `lib/userRoles.ts`, `lib/roleAccess.ts`.*
- **NFR-9** The forgot-password endpoint shall not disclose account existence, returning an identical neutral response for known and unknown email addresses. *Source: `app/api/auth/forgot-password/route.ts`.*

### Performance

- **NFR-10** Double-booking prevention shall be atomic (unique sparse index over per-minute reservation slots) so correctness does not depend on request timing, with a one-time index bootstrap guarded by a cached promise. *Source: `lib/bookingAvailability.ts`, `lib/db.ts`.*
- **NFR-11** Database connections shall be reused through a module-level cache, with one client per runtime instance rather than one per request. *Source: `lib/db.ts`.*
- **NFR-12** Query results shall be bounded (bookings 300, maintenance windows 300, guests 500, reports 1000, notifications 30, system log 500) so response sizes stay predictable. *Source: `app/api/bookings/route.ts`, `app/api/maintenance/route.ts`, `app/api/guests/route.ts`, `app/api/reports/route.ts`, `app/api/notifications/route.ts`, `app/api/system-log/route.ts`.*
- **NFR-13** The client shall poll bookings and notifications every 5 seconds with an in-flight request guard, and shall dynamically import the PDF and spreadsheet export libraries only when a download is requested. *Source: `app/page.tsx`, `lib/monthlyBookingReport.ts`, `lib/bookingReportExcel.ts`.*
- **NFR-14** Notification fan-out shall be idempotent under retries via dedupe keys and claim-based state transitions, avoiding duplicate email or Telegram sends. *Source: `lib/bookingNotifications.ts`.*

### Usability

- **NFR-15** The interface shall be bilingual (English/Amharic) with a persisted user preference and localized date formatting. *Source: `lib/i18n.ts`.*
- **NFR-16** All date selection shall be available through an Ethiopic-calendar picker that blocks past dates and shows the Gregorian equivalent. *Source: `components/ethiopian-date-picker.tsx`, `lib/ethiopicCalendar.ts`.*
- **NFR-17** New users shall receive a role-aware, localized guided product tour that can be skipped and re-run, with completion remembered per user and role. *Source: `components/product-tour.tsx`.*
- **NFR-18** Booking conflicts shall be reported with actionable alternatives (next free time slot and free studios), and impending session expiry shall be signaled with a countdown and a stay-signed-in action. *Source: `app/page.tsx`.*
- **NFR-19** Status updates shall be announced to assistive technology via live/atomic status regions and labelled buttons, and the layout shall declare its color-scheme metadata. *Source: `app/page.tsx`, `app/layout.tsx`.*

### Maintainability

- **NFR-20** The codebase shall remain strictly typed TypeScript with an `@/*` path alias and a layered structure: route handlers under `app/api/**`, domain modules under `lib/`, and reusable widgets under `components/`. *Source: repository layout, `lib/utils.ts`, `components/`.*
- **NFR-21** Operational diagnostics shall be emitted as prefixed console errors per subsystem (booking availability, booking notifications, telegram, departments, languages); there is no structured or centralized logging pipeline. *Source: `lib/bookingAvailability.ts`, `lib/bookingNotifications.ts`, `lib/telegram.ts`, `app/api/departments/route.ts`, `app/api/languages/route.ts`.*
- **NFR-22** Optional integrations (captcha, email, Telegram, Google sign-in) shall degrade gracefully and visibly when unconfigured instead of failing the request. *Source: `lib/turnstile.ts`, `lib/mail.ts`, `lib/telegram.ts`, `lib/googleAuth.ts`.*
- **NFR-23** Known maintenance risks shall be tracked: the entire workspace UI lives in one very large client component (`app/page.tsx`), TypeScript build errors are currently ignored in the Next.js configuration, and several declared dependencies are unused. *Source: `app/page.tsx`, `next.config.mjs`, `package.json`.*

### Operability

- **NFR-24** The audit trail shall be queryable at runtime by management users through the system-log endpoint. *Source: `app/api/system-log/route.ts`.*
- **NFR-25** Maintenance windows blocking studio availability shall be managed at runtime by Studio Administrators through the maintenance endpoints, without redeploying the application. *Source: `app/api/maintenance/route.ts`.*
- **NFR-26** Production shall run against a real MongoDB deployment; the in-memory fallback used when no database URI is configured is a development convenience whose data is ephemeral and must not be relied on in production. *Source: `lib/db.ts`.*

---

## 4. Environment Variables

The following table is the complete inventory of environment variables the application reads. It was produced from a repository-wide search for `process.env` across `lib/*.ts`, `app/**`, `next.config.mjs`, and the configuration files `next.config.mjs`, `postcss.config.mjs`, `components.json`, and `package.json`, all of which contain no `process.env` references; there are no other `process.env` references in the codebase. The repository contains no `.env`, `.env.example`, or `vercel.json` file, so every value below must be configured in the Vercel project settings (Production and Preview environments) rather than committed to the repository.

| Variable | Purpose | Required? | Example / expected format | Fallback and notes |
|---|---|---|---|---|
| `MONGODB_URI` | Connection string for the MongoDB client; selects real database mode. | **Required in production** | `mongodb+srv://user:pass@host/?retryWrites=true` | None. When unset the app falls back to an in-memory database shim (development/demo only; ephemeral under serverless). Read in `lib/db.ts`. |
| `MONGODB_DB` | Database name passed to the Mongo client. | Optional | `studioflow` | Defaults to `studioflow`. Read in `lib/db.ts`. |
| `APP_BASE_URL` | Public origin used to build links sent in emails, OAuth redirect URIs, and password-reset links. | Optional but recommended | `https://studio-booking-system-lac.vercel.app` | In production falls back to the hardcoded origin `https://studio-booking-system-lac.vercel.app`; in development derives from the request URL. Read in `lib/appUrl.ts`. |
| `AUTH_GOOGLE_ID` | Google OAuth client ID (preferred variable name). | Optional (enables Google sign-in) | OAuth client ID string | Falls back to `GOOGLE_CLIENT_ID`; when neither is set, Google sign-in is disabled and hidden. Read in `lib/googleAuth.ts`. |
| `GOOGLE_CLIENT_ID` | Alternate name for the Google OAuth client ID. | Optional | OAuth client ID string | Used only when `AUTH_GOOGLE_ID` is unset. Read in `lib/googleAuth.ts`. |
| `AUTH_GOOGLE_SECRET` | Google OAuth client secret (preferred variable name). | Optional (with the client ID, enables Google sign-in) | OAuth client secret | Falls back to `GOOGLE_CLIENT_SECRET`. Read in `lib/googleAuth.ts`. |
| `GOOGLE_CLIENT_SECRET` | Alternate name for the Google OAuth client secret. | Optional | OAuth client secret | Used only when `AUTH_GOOGLE_SECRET` is unset. Read in `lib/googleAuth.ts`. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile site key; served to browsers only through the auth-config endpoint and rendered by the Turnstile widget. | Optional (enables captcha together with the secret key) | Turnstile site key (`0x…`) | None. Empty value disables captcha. Read in `lib/turnstile.ts`. |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret used to verify captcha tokens server-side. | Optional (with the site key, enables captcha) | Turnstile secret key | Captcha is enabled only when site key and secret are both set; exactly one of the two yields an explicit misconfiguration error (HTTP 503). Read in `lib/turnstile.ts`. |
| `SMTP_HOST` | SMTP hostname for all outbound email (booking notifications, account credentials, reset links). | Optional (enables email delivery) | `smtp.example.com` | None. When unset, email delivery is skipped (notifications marked `skipped`) and the forgot-password endpoint returns HTTP 503. Read in `lib/bookingNotifications.ts`, `app/api/auth/route.ts`, `app/api/auth/forgot-password/route.ts`. |
| `SMTP_PORT` | SMTP port; port 465 selects the secure transport. | Optional | `587` | Defaults to `587`. Read in the same three files as `SMTP_HOST`. |
| `SMTP_USER` | SMTP authentication username; also used as the From address domain when `MAIL_FROM` carries no address. | Optional (with the other SMTP settings, enables email) | SMTP username | Email is skipped without it. Read in `lib/mail.ts`, `lib/bookingNotifications.ts`, `app/api/auth/route.ts`, `app/api/auth/forgot-password/route.ts`. |
| `SMTP_PASSWORD` | SMTP authentication password. | Optional (with the other SMTP settings, enables email) | Secret string | Email is skipped without it. Read in `lib/bookingNotifications.ts`, `app/api/auth/route.ts`, `app/api/auth/forgot-password/route.ts`. |
| `MAIL_FROM` | From header for all outbound email; participates in the "SMTP configured" check. | Optional (required for email to be enabled) | `Studio Booking System <no-reply@example.com>` | When absent or lacking an address, the display name defaults to `Studio Booking System <SMTP_USER>`; a missing value contributes to email being skipped. Read in `lib/mail.ts`, `lib/bookingNotifications.ts`, `app/api/auth/route.ts`, `app/api/auth/forgot-password/route.ts`. |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token; enables the Telegram integration and is the input to the webhook secret derivation. | Optional (enables Telegram notifications) | Bot token issued by BotFather | None. Unset, Telegram endpoints report "not configured" (HTTP 503) and delivery is skipped. Read in `lib/telegram.ts`. |
| `NODE_ENV` | Runtime mode used for Mongo client caching, app-URL resolution, and rendering Vercel Analytics in production. | Platform-provided (do not set manually) | `production` / `development` | Set automatically by Next.js/Vercel. Read in `lib/db.ts`, `lib/appUrl.ts`, `app/layout.tsx`. |
| `VERCEL_PROJECT_PRODUCTION_URL` | Vercel-injected production host used to build the Telegram webhook URL. | Platform-provided (do not set manually) | `studio-booking-system-lac.vercel.app` (no scheme) | Falls back to the incoming request URL's origin. Read in `lib/telegram.ts`. |

Secrets (`MONGODB_URI`, `AUTH_GOOGLE_SECRET`/`GOOGLE_CLIENT_SECRET`, `TURNSTILE_SECRET_KEY`, `SMTP_USER`/`SMTP_PASSWORD`, `TELEGRAM_BOT_TOKEN`) must be stored only as encrypted environment variables in the Vercel project settings and never committed to the repository.

---

## 5. Deployment

**The system is deployed on Vercel.** Evidence in the codebase: `@vercel/analytics` is rendered in `app/layout.tsx` when `NODE_ENV === 'production'`; `lib/appUrl.ts` hardcodes the production origin `https://studio-booking-system-lac.vercel.app` as the application's default public URL; and `lib/telegram.ts` consumes the Vercel-injected `VERCEL_PROJECT_PRODUCTION_URL` to build the Telegram webhook registration URL.

Deployment model and operational characteristics:

- **Runtime model.** The application is a Next.js App Router project (Next.js 16.4.3). On Vercel, every `app/api/**/route.ts` handler becomes a serverless function invoked per request, while the authenticated single-page workspace at `/` and the `/register`, `/reset-password` pages are served as static/client-side React output. There is no long-running application server; state lives in the external database and in cookies.
- **Database.** The datastore is external MongoDB reached over the network from the serverless functions using `MONGODB_URI` (`lib/db.ts` creates and caches the `MongoClient`; `getDb()` connects per invocation with a module-level client cache). No database runs on Vercel itself. `MONGODB_URI` must therefore be configured in production; without it the code falls back to an in-memory shim whose data is lost between invocations.
- **Environment configuration.** Because the repository contains no `.env.example` and no `vercel.json`, all configuration is entered as environment variables in the Vercel project settings (Production and Preview environments): the database pair (`MONGODB_URI`, optionally `MONGODB_DB`), the SMTP set (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`), `TELEGRAM_BOT_TOKEN`, the Google OAuth ID/secret pair (either naming convention), both Turnstile keys, and `APP_BASE_URL`. Secrets are never committed to the repository.
- **External services that must be reachable from Vercel functions.** The MongoDB deployment (`MONGODB_URI` target), the SMTP server (`SMTP_*`), the Telegram Bot API (`api.telegram.org`), Google OAuth endpoints (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`), and Cloudflare Turnstile verification (`challenges.cloudflare.com`).
- **URL-sensitive registrations.** The Google OAuth redirect URI is derived from `getAppUrl('/api/auth/google/callback', …)` (`app/api/auth/google/route.ts`, `app/api/auth/google/callback/route.ts`, `lib/appUrl.ts`), so the Vercel deployment origin must be an authorized redirect URI in the Google OAuth client configuration. The Telegram webhook URL `<origin>/api/telegram/webhook` is registered automatically with Telegram when a user links their account (`lib/telegram.ts`) and must be publicly reachable. Password-reset links embed `getAppUrl('/reset-password', …)` (`app/api/auth/forgot-password/route.ts`). Setting `APP_BASE_URL` explicitly keeps all three correct regardless of the request host or preview URL.
- **Build tooling.** The project uses **pnpm**: `package.json` declares `"packageManager": "pnpm@12.3.4"`, and the repository root contains `pnpm-lock.yaml` and `pnpm-workspace.yaml`. Install with `pnpm install` and build with `pnpm build` (which runs `next build`); serving in production is handled by Vercel rather than `next start`.
- **Operational notes.** Vercel Analytics is active in production (`app/layout.tsx`). Because each serverless invocation may be a cold start, the Mongo client cache in `lib/db.ts` mitigates but does not eliminate connection setup cost; outbound email, Telegram, Google, and Turnstile calls add latency to the affected requests only.

---

## 6. Assumptions and Open Items

1. **Forced password change is unimplemented.** Account creation with a temporary password and administrator resets set a `mustChangePassword` flag, and password reset/change clears it, but no code path reads the flag: login never forces a password change. The flag's implied behavior should either be implemented or removed.
2. **Studio C news-hold stub.** `lib/bookingAvailability.ts` contains `studioCNewsReservations`, which intentionally returns an empty list (Studio C is fully bookable; there are no fixed news-broadcast holds). The client still calls it and filters synthetic `news-` identifiers in `app/page.tsx`; this is dead scaffolding.
3. **Declared-dependency usage.** `next-auth` is declared but never imported (authentication is bespoke); `@base-ui/react`, `class-variance-authority`, `tailwind-merge`, and `clsx` are used only by `components/ui/button.tsx` and the `cn` helper in `lib/utils.ts`; `shadcn` and `tw-animate-css` are consumed through CSS imports in `app/globals.css` (`@import 'shadcn/tailwind.css'`, `@import 'tw-animate-css'`) and must not be removed — they supply the global stylesheet.
4. **Duplicate report column.** The PDF report column definition in `lib/monthlyBookingReport.ts` lists "Urgency reason" twice.
5. **Build rigor.** `next.config.mjs` sets `typescript.ignoreBuildErrors: true` and unoptimized images; the repository has no tests, linting configuration, CI configuration, README, or `.env.example`.
6. **Session timeout asymmetry.** The client-side 30-minute inactivity logout coexists with the 7-day server session: an active user is signed out browser-side while the server session is still valid.
7. **Production database requirement.** The in-memory database fallback must not be used in production; `MONGODB_URI` is a hard operational requirement for the Vercel deployment.
