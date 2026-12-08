# Supplier and Help release checklist

Scope: supplier receipts, balances, payments, grouped navigation, and Help on the web and mobile PWA. The installed Android APK continues to open the responsive production website and uses its existing updater. This release does not replace the signed Android binary.

## Workflow

- [x] **Navigation and layout.** Browser checks opened the purchasing group, supplier directory, incoming list, payables, and an individual statement. The web Arabic view was checked at desktop and phone widths. English desktop and the 390 px Arabic and English mobile layouts also passed browser checks.
- [x] **Receipt entry.** Positive totals and a supplier are required. Full, partial, and unpaid receipts passed. The browser tests included an omitted receipt date and a dated payment. The SQL checks verified stock linkage, duplicate submission protection, and rollback on an invalid stock reference.
- [x] **Payments and history.** Both apps recorded the 1,000 / 500 / 100 scenario and showed 400 outstanding after navigation or reload. A cross-device browser test then verified that full settlement rejects a changed balance and requires reconfirmation on both apps. Overpayments and an already-settled balance were covered by SQL checks.
- [x] **Ledger authorization and integrity.** The app checks the user's profile and movements permission. The server-only database ledger function locks the balance, keeps the audit entry and balance update atomic, and preserves existing ledger history. SQL tests covered permission denial, old receipt history, retries, and stale full-payment amounts. This check covers the ledger function and application routes.

## Navigation and Help

- [x] **Open groups by default.** Browser checks verified that website navigation, website Help groups, and Mobile More show their contents by default. The checks exercised collapse and reopen, including keyboard input on the website, and Arabic and English layouts at desktop or 360 px widths.
- [x] **Instructions where users need them.** Website Help covers navigation, sales, invoices and refunds, customer balances, supplier receipts and payables, inventory and stocktaking, expenses, reports, team access, and Android. The mobile PWA provides its own Help entry under More with instructions and links available to the current role.

## Release verification

- [x] **Automated checks.** Both production builds passed. Unit suites passed 67 website tests and 27 mobile tests. Lint found zero errors and reported warnings. Local authenticated browser checks covered the guide, group toggles, supplier workflows and cross-device balance reconfirmation. Disposable PostgreSQL tests covered ledger authorization, idempotence, stale totals and rollback.
- [x] **Production database.** Supabase production accepted migrations 004 and 005. Verified function privileges and ran the 1,000 / 500 / 100 scenario against the production schema in a transaction. A stale 500 settlement was rejected with 400 returned. The rollback check found no test supplier.
- [x] **Production website and mobile.** Vercel reported successful production deployments for application revision `540ef1a`. Both public `/api/health` endpoints returned HTTP 200 with healthy Supabase Auth and database checks. The mobile deployment uses the production project's current publishable and server-only secret keys and serves a standalone PWA manifest. On both deployments the supplier directory, incoming stock and payables routes redirected anonymous visitors to the corresponding login page. Signed-in supplier workflows were tested locally, and the production ledger verification was rolled back.
- [x] **Independent audit.** A fresh reviewer without the implementation conversation reran unit and SQL regression checks and the localized browser walkthroughs. The reviewer verified default-open sidebar, website Help, and Mobile More groups and keyboard toggles. The audit identified the Arabic Salary PDF label and print flow, and found that searching could leave a matching group hidden. The guide now uses the actual label and opens matching groups for new searches while preserving the normal group settings. An independent production check confirmed mobile Auth and database health after redeployment.
