# ZONE ERP — Split Repository (`website/` & `mobile/`)

This repository is organized into two independently deployable Next.js 16 applications sharing the same Supabase / PostgreSQL database schema:

- **`website/`**: Desktop & Web ERP application (Sales POS, Inventory, Invoicing, Customers, Debts, Analytics, Staff, Audit Logs, Printable Reports).
- **`mobile/`**: Mobile-first Material 3 Web App, Installable PWA (`/ar/m`), and Capacitor Android WebView shell (`mobile/capacitor.config.ts`).
- **`supabase/migrations/`**: Shared PostgreSQL indexes & RLS migrations.
- **`docs/`**: Android APK packaging and database/scaling guides.

## Independent Deployment

You can deploy either app completely on its own:

- **Deploy Website**: Set root directory to `website/` (`npm install && npm run build && npm run start`).
- **Deploy Mobile**: Set root directory to `mobile/` (`npm install && npm run build && npm run start`).

Optional cross-app links:
- Set `NEXT_PUBLIC_MOBILE_APP_URL` in `website/.env.local` to link from the website to your mobile deployment.
- Set `NEXT_PUBLIC_WEBSITE_URL` in `mobile/.env.local` to link from mobile to your website deployment.

## Local Development (Root Workspace)

```bash
npm install
npm run dev:website   # http://localhost:3000
npm run dev:mobile    # http://localhost:3001
npm run test:unit
npm run build
npm run lint
```
