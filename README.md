# ENA Studio Booking System

An internal studio reservation and scheduling app for the Ethiopian News Agency. Staff can request studio time, while administrators manage bookings, studio availability, users, and reports. The app supports English and Amharic, uses Ethiopic calendar dates, and includes optional email, Google sign-in, Cloudflare Turnstile, and Telegram integrations.

## Features

- Create and manage studio bookings, with conflict checks against other bookings and maintenance periods.
- Review and schedule bookings with role-based access controls.
- Manage users, departments, languages, guests, and maintenance windows.
- View notifications, an audit log, a studio calendar, and daily, weekly, and monthly reports.
- Export reports to PDF, Excel, and CSV.

## Requirements

- Node.js 22 or later.
- pnpm 12.3.4, as specified in `package.json`.
- MongoDB only if you want data to persist between server restarts. A local MongoDB server or a MongoDB Atlas database will work.

## Run locally

Open a terminal in the repository root and run the commands for your platform to install the pinned pnpm version, install project dependencies, create `.env.local`, and start the app. On Windows PowerShell or terminal, use the `.cmd` launchers to avoid script-policy errors:

```powershell
npm.cmd install --global pnpm@12.3.4
pnpm.cmd install
Copy-Item .env.example .env.local
pnpm.cmd dev
```

On macOS or Linux:

```sh
npm install --global pnpm@12.3.4
pnpm install
cp .env.example .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). On first launch, visit `/register` to create the initial Super Admin account, then sign in from the home page.

### Database and environment

The copied `.env.local` works for a local demo without any credentials. With `MONGODB_URI` left blank, the app uses an in-memory store and **all data is lost when the server restarts**. To retain data, set `MONGODB_URI` to your MongoDB connection string. `MONGODB_DB` is optional and defaults to `studioflow`.

`.env.example` lists the supported configuration variables. Other integrations are optional:

- **Google sign-in:** set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
- **Turnstile CAPTCHA:** set both `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
- **Email:** set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, and `MAIL_FROM`. `SMTP_PORT` defaults to `587`.
- **Telegram:** set `TELEGRAM_BOT_TOKEN`.
- **Public links:** set `APP_BASE_URL` to the app's origin when using email or OAuth. For local development, `http://localhost:3000` is appropriate.

Keep `.env.local` and real credentials out of version control. The repository ignores local `.env*` files while explicitly allowing `.env.example`.

## Commands

| Command      | Purpose                         |
| ------------ | ------------------------------- |
| `pnpm dev`   | Start the local development app |
| `pnpm build` | Create a production build       |
| `pnpm start` | Serve a production build        |

In Windows PowerShell, use `pnpm.cmd` in place of `pnpm` if script execution is blocked.

## Deployment

The app can be deployed to Vercel. Configure the required production `MONGODB_URI` and any integration credentials in the Vercel project environment settings; do not deploy with the in-memory database. Set `APP_BASE_URL` to the deployed origin when email or Google OAuth is enabled, and configure the matching redirect URI in the Google OAuth client.

## Project layout

- `app/` — application pages and API route handlers.
- `components/` — reusable interface components.
- `lib/` — booking, database, authentication, notification, calendar, and reporting logic.
- `public/` — static assets.

See [SPECIFICATION.md](SPECIFICATION.md) for detailed requirements and system behavior.
