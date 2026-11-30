-- ============================================================================
-- Migration 001: OmarElsiry/web PostgreSQL / Supabase Performance Indexes
-- ============================================================================
-- Run in Supabase SQL Editor (outside a transaction block) so live traffic is
-- never locked. Every index targets actual WHERE, JOIN, and ORDER BY clauses
-- found across src/app/actions/* and src/app/api/*.
-- ============================================================================

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_role ON public."User" ("role");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_branch_id ON public."User" ("branchId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_product_category_id ON public."Product" ("categoryId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_product_name ON public."Product" ("name");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_location_type ON public."Location" ("type");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_inventory_location_id ON public."Inventory" ("locationId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_inventory_quantity ON public."Inventory" ("quantity");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transaction_date_desc ON public."Transaction" ("date" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transaction_type_date_desc ON public."Transaction" ("type", "date" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transaction_from_loc ON public."Transaction" ("fromLocationId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transaction_to_loc ON public."Transaction" ("toLocationId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transaction_supplier_id ON public."Transaction" ("supplierId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transaction_item_tx_id ON public."TransactionItem" ("transactionId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transaction_item_product_id ON public."TransactionItem" ("productId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoice_date_desc ON public."Invoice" ("date" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoice_customer_date_desc ON public."Invoice" ("customerId", "date" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoice_user_date_desc ON public."Invoice" ("userId", "date" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoice_payment_date_desc ON public."Invoice" ("paymentMethod", "date" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoice_item_invoice_id ON public."InvoiceItem" ("invoiceId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoice_item_product_id ON public."InvoiceItem" ("productId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customer_group_id ON public."Customer" ("groupId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customer_parent_id ON public."Customer" ("parentId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customer_gov_name ON public."Customer" ("governorate", "name");
-- Partial index accelerating debt reports (`WHERE balance > 0`)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customer_debt_balance ON public."Customer" ("balance" DESC) WHERE "balance" > 0;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_refund_created_desc ON public."Refund" ("createdAt" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_refund_invoice_id ON public."Refund" ("invoiceId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_refund_user_id ON public."Refund" ("userId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_refund_item_refund_id ON public."RefundItem" ("refundId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_refund_item_product_id ON public."RefundItem" ("productId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_audit_log_timestamp_desc ON public."AuditLog" ("timestamp" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_audit_log_user_ts_desc ON public."AuditLog" ("userId", "timestamp" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_audit_log_action ON public."AuditLog" ("action");

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expense_date_desc ON public."Expense" ("date" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expense_user_date_desc ON public."Expense" ("userId", "date" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_expense_category ON public."Expense" ("category");

ANALYZE public."Product";
ANALYZE public."Inventory";
ANALYZE public."Invoice";
ANALYZE public."InvoiceItem";
ANALYZE public."Customer";
ANALYZE public."Transaction";
ANALYZE public."Refund";
ANALYZE public."Expense";
ANALYZE public."AuditLog";
