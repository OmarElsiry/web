-- Read only. Run after 023. These are review candidates, never instructions
-- to subtract an amount. A payment, cash return or manual correction may
-- already have settled all or part of a historical invoice.
WITH legacy AS (
  SELECT "invoiceId", count(*) AS returns, sum("totalAmount") AS returned,
         max("createdAt") AS last_return
  FROM public."Refund"
  WHERE "debtApplied" IS NULL AND "invoiceId" IS NOT NULL
  GROUP BY "invoiceId"
)
SELECT c.id AS customer_id, c.name, c.balance AS current_account_balance,
       i.id AS invoice_id, i.date AS issued_at,
       i."totalAmount" - i."amountPaid" AS unpaid_at_issue,
       legacy.returns, legacy.returned, legacy.last_return
FROM legacy
JOIN public."Invoice" i ON i.id = legacy."invoiceId"
JOIN public."Customer" c ON c.id = i."customerId"
WHERE i."totalAmount" > i."amountPaid" AND legacy.returned > 0
ORDER BY c.id, i.date, i.id;
