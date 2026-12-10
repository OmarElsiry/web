# Maintenance & Scaling Guide — Zone Inventory & POS (`OmarElsiry/web`)

This guide documents the database optimizations, caching architecture, API security controls, Supabase connectivity model, and operational procedures for `OmarElsiry/web`.

---

## 1. Dual-Mode Supabase Connectivity

`src/lib/prisma.ts` automatically selects the optimal live database transport:

- **Direct PostgreSQL Pool (`postgres-pg`)**: Used whenever `DATABASE_URL` is configured and `USE_SUPABASE_REST` is not `"true"`. Uses `pg.Pool` (`max: 20`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 8000`, `statement_timeout: 15000`) with `@prisma/adapter-pg`.
- **Live Supabase HTTPS Adapter (`supabase-https`)**: Automatically activates when direct Postgres TCP ports (5432/6543) are unavailable or `DATABASE_URL` is omitted (for example inside HTTPS-only preview sandboxes). Routes all Prisma model operations over HTTPS to `<SUPABASE_URL>/rest/v1/*` via `src/lib/supabase/db-adapter.ts` using `SUPABASE_SERVICE_ROLE_KEY`.

### Environment Variable Normalization
`src/lib/supabase/config.ts` (`parseSafeSupabaseUrl`) automatically strips accidental trailing paths such as `/rest/v1/` or `/auth/v1/` from `SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL` so both Auth and PostgREST clients always target the clean project origin.

---

## 2. Database Indexes & Row-Level Security (SQL Migrations)

Two idempotent, zero-downtime SQL migrations are included in `/supabase/migrations/`:

1. **`supabase/migrations/001_omar_web_indexes.sql`**
   - Adds 28 targeted B-tree and partial indexes matching the Prisma schema (`prisma/schema.prisma`) across `User`, `Product`, `Location`, `Inventory`, `Transaction`, `Supplier`, `TransactionItem`, `Invoice`, `Customer`, `InvoiceItem`, `Refund`, `RefundItem`, `AuditLog`, and `Expense`.
   - Includes a partial index on `"Customer"("balance" DESC) WHERE "balance" > 0` for instant debt reporting.
   - Uses `CREATE INDEX CONCURRENTLY IF NOT EXISTS` so production tables are never write-locked.
   - Run directly in the **Supabase SQL Editor** (outside an explicit transaction block) or via `psql`.

2. **`supabase/migrations/002_omar_web_rls.sql`**
   - Enables Row-Level Security (`ENABLE ROW LEVEL SECURITY`) on all 16 application tables.
   - Revokes `anon` table privileges so unauthenticated clients cannot read or write directly through PostgREST.
   - Uses `(SELECT auth.uid())` inside policies (initPlan optimization) so Postgres evaluates the session user once per statement instead of per row.

Before deploying supplier receipt or payment changes, apply [004_supplier_ledger_transactions.sql](../supabase/migrations/004_supplier_ledger_transactions.sql) and [005_supplier_full_payment_confirmation.sql](../supabase/migrations/005_supplier_full_payment_confirmation.sql) in order to the shared Supabase database as the database owner. Both apps call its function to record the ledger entry, update the balance, and apply any linked inventory receipt in one transaction. The migrations preserve existing supplier balances and history. The second migration verifies the amount shown to the operator under the same row lock used to record a full settlement. In HTTPS mode, the server needs a service-role key to call the function.

Before deploying order editing, apply [008_order_edit_drafts.sql](../supabase/migrations/008_order_edit_drafts.sql) after migration 007. It installs transactional functions for sales, order drafts, and customer payments on the shared database. Apply the migration as the database owner before deploying either app. The regression test [order_edit_drafts.sql](../supabase/tests/order_edit_drafts.sql) is for a disposable local database.

[009_supplier_receipt_corrections.sql](../supabase/migrations/009_supplier_receipt_corrections.sql) adds a separate correction for receipt prices and supplier contact details. Apply it after migration 008 before deploying the correction screen. [supplier_receipt_corrections.sql](../supabase/tests/supplier_receipt_corrections.sql) tests corrections after stock has sold in a disposable database.

Apply [010_sale_invoice_corrections.sql](../supabase/migrations/010_sale_invoice_corrections.sql) before deploying the sale invoice correction screen. [sale_invoice_corrections.sql](../supabase/tests/sale_invoice_corrections.sql) verifies price and contact corrections against a disposable database.

---

## 3. Server-Side LRU Caching & Mutation Invalidation

`src/lib/cache.ts` provides a bounded in-memory `LruCache` (`appCache`) with:
- **Per-entry TTL** (30s for inventory, products, dashboard, debts, customers; 60s for categories, locations, staff).
- **Single-flight request coalescing (`getOrSet`)** to collapse concurrent identical cold reads into a single database query.
- **Deterministic cache keys (`buildCacheKey`)** with sorted query parameters and hashed user scopes.
- **Tag-based invalidation (`CACHE_TAGS`)**: Every write server action (`createProduct`, `updateProduct`, `deleteProduct`, `createCategory`, `deleteCategory`, `processSale`, `createCustomer`, `updateCustomer`, `deleteCustomer`, `createRefund`, `createExpense`, `deleteExpense`, `createIncomingStock`, `reconcileStock`, `updateInvoice`) and bulk import API (`/api/customers/bulk`) immediately invalidates all dependent tags.

### Scaling to Multi-Instance Deployments
When deploying multiple Node.js instances (e.g., Kubernetes or multi-region containers), replace the `LruCache` backing store in `src/lib/cache.ts` with Redis / Upstash Redis while preserving the `getOrSet` and `invalidateTags` interface.

---

## 4. API Security & Hardening

- **Authentication**: All protected API endpoints (`/api/exports`, `/api/customers/bulk`, `/api/reports/debts`, `/api/reports/inventory`, `/api/reports/inventory/pdf`, `/api/invoices/[id]/pdf`) enforce `requireApiAuth()` via Supabase Auth.
- **Middleware Protection**: `src/middleware.ts` enforces authentication across `/dashboard`, `/inventory`, `/sales`, `/invoices`, `/profits`, `/expenses`, `/logs`, `/users`, `/products`, `/customers`, `/incoming`, `/movements`, `/pricing`, `/stocktake`, and `/analytics`.
- **Input Validation & CSV Safety**: Zod schemas validate product mutations and bulk customer imports (capped at 1,000 rows per request). All CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR).
- **Rate Limiting & Error Redaction**: `SlidingWindowRateLimiter` protects all API endpoints with `X-RateLimit-*` headers and `429 Retry-After` responses. `jsonErrorResponse()` attaches `X-Request-Id` and redacts internal stack/DB details in production.

---

## 5. Health Monitoring & Testing

- **Live Health Endpoint**: `GET /api/health` reports Supabase Auth status, live database connectivity and table counts, active transport mode (`supabase-https` vs `postgres-pg`), and LRU cache hit/miss statistics.
- **Unit Tests**: Run `npm run test:unit` (`tsx --test tests/unit/*.test.ts`) to execute all unit tests covering caching, rate limiting, Zod validation, URL normalization, error mapping, weekly sales aggregation, permissions, and Arabic currency `tafqeet`.
- **Production Build & Lint**: Run `npm run build && npm run lint`.
