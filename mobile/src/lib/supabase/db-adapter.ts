/* eslint-disable @typescript-eslint/no-explicit-any, sonarjs/cognitive-complexity */
import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { detectSupabaseKeyRole, getSupabaseConfig } from './config';

type ModelKey =
  | 'user'
  | 'category'
  | 'product'
  | 'location'
  | 'inventory'
  | 'transaction'
  | 'transactionItem'
  | 'supplier'
  | 'invoice'
  | 'invoiceItem'
  | 'customer'
  | 'customerGroup'
  | 'refund'
  | 'refundItem'
  | 'auditLog'
  | 'expense';

interface RelationMeta {
  type: 'belongsTo' | 'hasMany';
  targetModel: ModelKey;
  foreignKey: string;
  targetField?: string;
}

interface ModelMeta {
  table: string;
  hasUpdatedAt?: boolean;
  hasCreatedAt?: boolean;
  hasDate?: boolean;
  hasTimestamp?: boolean;
  compoundUniques?: Record<string, string[]>;
  relations: Record<string, RelationMeta>;
}

const MODELS: Record<ModelKey, ModelMeta> = {
  user: {
    table: 'User',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    relations: {
      sales: { type: 'hasMany', targetModel: 'invoice', foreignKey: 'userId' },
      inventoryLogs: { type: 'hasMany', targetModel: 'auditLog', foreignKey: 'userId' },
      expenses: { type: 'hasMany', targetModel: 'expense', foreignKey: 'userId' },
      processedRefunds: { type: 'hasMany', targetModel: 'refund', foreignKey: 'userId' },
    },
  },
  category: {
    table: 'Category',
    relations: {
      products: { type: 'hasMany', targetModel: 'product', foreignKey: 'categoryId' },
    },
  },
  product: {
    table: 'Product',
    relations: {
      category: { type: 'belongsTo', targetModel: 'category', foreignKey: 'categoryId' },
      inventoryItems: { type: 'hasMany', targetModel: 'inventory', foreignKey: 'productId' },
      transactionItems: { type: 'hasMany', targetModel: 'transactionItem', foreignKey: 'productId' },
      invoiceItems: { type: 'hasMany', targetModel: 'invoiceItem', foreignKey: 'productId' },
      refundItems: { type: 'hasMany', targetModel: 'refundItem', foreignKey: 'productId' },
    },
  },
  location: {
    table: 'Location',
    relations: {
      inventory: { type: 'hasMany', targetModel: 'inventory', foreignKey: 'locationId' },
      sentTransfers: { type: 'hasMany', targetModel: 'transaction', foreignKey: 'fromLocationId' },
      receivedTransfers: { type: 'hasMany', targetModel: 'transaction', foreignKey: 'toLocationId' },
    },
  },
  inventory: {
    table: 'Inventory',
    compoundUniques: { productId_locationId: ['productId', 'locationId'] },
    relations: {
      product: { type: 'belongsTo', targetModel: 'product', foreignKey: 'productId' },
      location: { type: 'belongsTo', targetModel: 'location', foreignKey: 'locationId' },
    },
  },
  transaction: {
    table: 'Transaction',
    hasDate: true,
    relations: {
      fromLocation: { type: 'belongsTo', targetModel: 'location', foreignKey: 'fromLocationId' },
      toLocation: { type: 'belongsTo', targetModel: 'location', foreignKey: 'toLocationId' },
      supplier: { type: 'belongsTo', targetModel: 'supplier', foreignKey: 'supplierId' },
      items: { type: 'hasMany', targetModel: 'transactionItem', foreignKey: 'transactionId' },
    },
  },
  supplier: {
    table: 'Supplier',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    relations: {
      transactions: { type: 'hasMany', targetModel: 'transaction', foreignKey: 'supplierId' },
    },
  },
  transactionItem: {
    table: 'TransactionItem',
    relations: {
      transaction: { type: 'belongsTo', targetModel: 'transaction', foreignKey: 'transactionId' },
      product: { type: 'belongsTo', targetModel: 'product', foreignKey: 'productId' },
    },
  },
  invoice: {
    table: 'Invoice',
    hasDate: true,
    relations: {
      customer: { type: 'belongsTo', targetModel: 'customer', foreignKey: 'customerId' },
      user: { type: 'belongsTo', targetModel: 'user', foreignKey: 'userId' },
      items: { type: 'hasMany', targetModel: 'invoiceItem', foreignKey: 'invoiceId' },
      refunds: { type: 'hasMany', targetModel: 'refund', foreignKey: 'invoiceId' },
    },
  },
  customer: {
    table: 'Customer',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    compoundUniques: { name_phone: ['name', 'phone'] },
    relations: {
      group: { type: 'belongsTo', targetModel: 'customerGroup', foreignKey: 'groupId' },
      parent: { type: 'belongsTo', targetModel: 'customer', foreignKey: 'parentId' },
      children: { type: 'hasMany', targetModel: 'customer', foreignKey: 'parentId' },
      invoices: { type: 'hasMany', targetModel: 'invoice', foreignKey: 'customerId' },
    },
  },
  customerGroup: {
    table: 'CustomerGroup',
    relations: {
      customers: { type: 'hasMany', targetModel: 'customer', foreignKey: 'groupId' },
    },
  },
  invoiceItem: {
    table: 'InvoiceItem',
    relations: {
      invoice: { type: 'belongsTo', targetModel: 'invoice', foreignKey: 'invoiceId' },
      product: { type: 'belongsTo', targetModel: 'product', foreignKey: 'productId' },
    },
  },
  refund: {
    table: 'Refund',
    hasCreatedAt: true,
    relations: {
      invoice: { type: 'belongsTo', targetModel: 'invoice', foreignKey: 'invoiceId' },
      user: { type: 'belongsTo', targetModel: 'user', foreignKey: 'userId' },
      items: { type: 'hasMany', targetModel: 'refundItem', foreignKey: 'refundId' },
    },
  },
  refundItem: {
    table: 'RefundItem',
    relations: {
      refund: { type: 'belongsTo', targetModel: 'refund', foreignKey: 'refundId' },
      product: { type: 'belongsTo', targetModel: 'product', foreignKey: 'productId' },
    },
  },
  auditLog: {
    table: 'AuditLog',
    hasTimestamp: true,
    relations: {
      user: { type: 'belongsTo', targetModel: 'user', foreignKey: 'userId' },
    },
  },
  expense: {
    table: 'Expense',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    hasDate: true,
    relations: {
      user: { type: 'belongsTo', targetModel: 'user', foreignKey: 'userId' },
    },
  },
};

function mapPostgrestError(err: any): Error {
  const error: any = new Error(err?.message || 'Supabase PostgREST operation failed');
  if (err?.code === '23505') {
    error.code = 'P2002';
  } else if (err?.code === '23503') {
    error.code = 'P2003';
  } else if (err?.code === 'PGRST116') {
    error.code = 'P2025';
  } else if (err?.code) {
    error.code = err.code;
  }
  error.status = err?.status;
  return error;
}

function serializeValue(val: unknown): unknown {
  if (val instanceof Date) {
    return val.toISOString();
  }
  return val;
}

function expandCompoundWhere(meta: ModelMeta, where?: Record<string, any>): Record<string, any> | undefined {
  if (!where) return undefined;
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(where)) {
    if (meta.compoundUniques?.[key] && val && typeof val === 'object') {
      for (const field of meta.compoundUniques[key]) {
        out[field] = val[field];
      }
    } else {
      out[key] = val;
    }
  }
  return out;
}

function applyWhereFilters(query: any, meta: ModelMeta, rawWhere?: Record<string, any>): any {
  const where = expandCompoundWhere(meta, rawWhere);
  if (!where) return query;

  let q = query;
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;
    if (key === 'AND' && Array.isArray(value)) {
      for (const clause of value) {
        q = applyWhereFilters(q, meta, clause);
      }
      continue;
    }
    if (key === 'OR' || key === 'NOT' || meta.relations[key]) {
      // Handled in memory fallback when complex relation/OR filters are used
      continue;
    }
    if (value === null) {
      q = q.is(key, null);
      continue;
    }
    if (typeof value === 'object' && !(value instanceof Date)) {
      if ('equals' in value) q = value.equals === null ? q.is(key, null) : q.eq(key, serializeValue(value.equals));
      if ('in' in value && Array.isArray(value.in)) {
        if (value.in.length === 0) {
          q = q.eq(key, '__never_matches__');
        } else {
          q = q.in(key, value.in.map(serializeValue));
        }
      }
      if ('notIn' in value && Array.isArray(value.notIn) && value.notIn.length > 0) {
        q = q.not(key, 'in', `(${value.notIn.map((v: any) => JSON.stringify(serializeValue(v))).join(',')})`);
      }
      if ('not' in value) {
        q = value.not === null ? q.not(key, 'is', null) : q.neq(key, serializeValue(value.not));
      }
      if ('gt' in value) q = q.gt(key, serializeValue(value.gt));
      if ('gte' in value) q = q.gte(key, serializeValue(value.gte));
      if ('lt' in value) q = q.lt(key, serializeValue(value.lt));
      if ('lte' in value) q = q.lte(key, serializeValue(value.lte));
      if ('contains' in value) {
        q = value.mode === 'insensitive' ? q.ilike(key, `%${value.contains}%`) : q.like(key, `%${value.contains}%`);
      }
      if ('startsWith' in value) {
        q = value.mode === 'insensitive' ? q.ilike(key, `${value.startsWith}%`) : q.like(key, `${value.startsWith}%`);
      }
    } else {
      q = q.eq(key, serializeValue(value));
    }
  }
  return q;
}

function matchesInMemory(row: Record<string, any>, meta: ModelMeta, rawWhere?: Record<string, any>): boolean {
  const where = expandCompoundWhere(meta, rawWhere);
  if (!where) return true;

  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;
    if (key === 'AND' && Array.isArray(value)) {
      if (!value.every((clause) => matchesInMemory(row, meta, clause))) return false;
      continue;
    }
    if (key === 'OR' && Array.isArray(value)) {
      if (!value.some((clause) => matchesInMemory(row, meta, clause))) return false;
      continue;
    }
    if (key === 'NOT') {
      const notClauses = Array.isArray(value) ? value : [value];
      if (notClauses.some((clause) => matchesInMemory(row, meta, clause))) return false;
      continue;
    }
    if (meta.relations[key]) {
      continue;
    }
    const cell = row[key];
    if (value === null) {
      if (cell !== null && cell !== undefined) return false;
      continue;
    }
    if (typeof value === 'object' && !(value instanceof Date)) {
      if ('equals' in value && cell !== serializeValue(value.equals)) return false;
      if ('in' in value && Array.isArray(value.in) && !value.in.map(serializeValue).includes(cell)) return false;
      if ('not' in value) {
        if (value.not === null ? cell === null || cell === undefined : cell === serializeValue(value.not)) {
          return false;
        }
      }
      const numCell = typeof cell === 'number' ? cell : Number(cell);
      const cellTime = typeof cell === 'string' && !Number.isNaN(Date.parse(cell)) ? Date.parse(cell) : null;
      const compareVal = (target: any) => {
        if (target instanceof Date) return { a: cellTime ?? 0, b: target.getTime() };
        if (typeof target === 'number') return { a: numCell, b: target };
        return { a: String(cell ?? ''), b: String(target ?? '') };
      };
      if ('gt' in value) {
        const { a, b } = compareVal(value.gt);
        if (a <= b) return false;
      }
      if ('gte' in value) {
        const { a, b } = compareVal(value.gte);
        if (a < b) return false;
      }
      if ('lt' in value) {
        const { a, b } = compareVal(value.lt);
        if (a >= b) return false;
      }
      if ('lte' in value) {
        const { a, b } = compareVal(value.lte);
        if (a > b) return false;
      }
      if ('contains' in value) {
        const hay = String(cell ?? '');
        const needle = String(value.contains ?? '');
        const matched =
          value.mode === 'insensitive'
            ? hay.toLowerCase().includes(needle.toLowerCase())
            : hay.includes(needle);
        if (!matched) return false;
      }
    } else if (cell !== serializeValue(value)) {
      return false;
    }
  }
  return true;
}

function getNestedValue(obj: any, pathSpec: Record<string, any>): any {
  const [key, sub] = Object.entries(pathSpec)[0] ?? [];
  if (!key) return undefined;
  const val = obj?.[key];
  if (sub && typeof sub === 'object') {
    return getNestedValue(val, sub);
  }
  return val;
}

function getDirection(pathSpec: Record<string, any>): 'asc' | 'desc' {
  const [, sub] = Object.entries(pathSpec)[0] ?? [];
  if (sub && typeof sub === 'object') {
    return getDirection(sub);
  }
  return sub === 'desc' ? 'desc' : 'asc';
}

function sortRows(rows: any[], orderBy?: any): any[] {
  if (!orderBy) return rows;
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      const av = getNestedValue(a, spec);
      const bv = getNestedValue(b, spec);
      const dir = getDirection(spec) === 'desc' ? -1 : 1;
      if (av === bv) continue;
      if (av === null || av === undefined) return 1 * dir;
      if (bv === null || bv === undefined) return -1 * dir;
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    }
    return 0;
  });
}

function applySelectProjection(row: Record<string, any>, select?: Record<string, any>): Record<string, any> {
  if (!select) return row;
  const projected: Record<string, any> = {};
  for (const [key, spec] of Object.entries(select)) {
    if (spec) {
      projected[key] = row[key];
    }
  }
  return projected;
}

/**
 * Builds a Prisma-compatible client backed by Supabase HTTPS PostgREST (`@supabase/supabase-js`),
 * enabling full live database operations in HTTPS-only runtimes where direct TCP port 5432 is blocked.
 */
export function createSupabasePrismaAdapter(
  env: NodeJS.ProcessEnv = process.env,
  context?: { actorId: string; origin: 'web' | 'mobile' },
): any {
  const cfg = getSupabaseConfig(env);
  if (!cfg.url || !(cfg.serviceRoleKey || cfg.anonKey)) {
    throw new Error('Supabase URL and key are required to initialize the Supabase database adapter.');
  }

  const serviceRoleKind = detectSupabaseKeyRole(cfg.serviceRoleKey);
  const hasPrivilegedAdminKey =
    serviceRoleKind === 'service_role' || serviceRoleKind === 'sb_secret';
  const activeKey = (hasPrivilegedAdminKey ? cfg.serviceRoleKey : cfg.serviceRoleKey || cfg.anonKey)!;

  const sessionAwareFetch: typeof fetch = async (input, init) => {
    if (!hasPrivilegedAdminKey) {
      try {
        const { createClient: createServerAuthClient } = await import('./server');
        const authClient = await createServerAuthClient();
        const {
          data: { session },
        } = await authClient.auth.getSession();
        if (session?.access_token) {
          const headers = new Headers(init?.headers);
          headers.set('Authorization', `Bearer ${session.access_token}`);
          return fetch(input, { ...init, headers });
        }
      } catch {
        // Outside Next.js request scope (e.g. unit tests / scripts) — fall through cleanly
      }
    }
    return fetch(input, init);
  };

  const supabase: SupabaseClient = createClient(cfg.url, activeKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: sessionAwareFetch,
      headers: {
        'X-Client-Info': 'omar-web-supabase-adapter/1.0',
        ...(context && hasPrivilegedAdminKey ? { 'X-Zone-Actor': context.actorId, 'X-Zone-Origin': context.origin } : {}),
      },
    },
  });

  async function hydrateRows(
    modelKey: ModelKey,
    rows: Record<string, any>[],
    includeOrSelect?: Record<string, any>,
    isSelect = false,
  ): Promise<Record<string, any>[]> {
    if (rows.length === 0) return rows;
    const meta = MODELS[modelKey];
    const cloned = rows.map((r) => ({ ...r }));

    if (includeOrSelect) {
      // Handle _count
      const countSpec = includeOrSelect._count;
      if (countSpec) {
        const countFields =
          countSpec === true
            ? Object.entries(meta.relations)
                .filter(([, rel]) => rel.type === 'hasMany')
                .map(([name]) => name)
            : Object.keys(countSpec.select ?? {});

        for (const r of cloned) {
          r._count = {};
        }

        const ids = cloned.map((r) => r.id).filter(Boolean);
        await Promise.all(
          countFields.map(async (relName) => {
            const rel = meta.relations[relName];
            if (!rel || rel.type !== 'hasMany' || ids.length === 0) return;
            const targetMeta = MODELS[rel.targetModel];
            const { data, error } = await supabase
              .from(targetMeta.table)
              .select(rel.foreignKey)
              .in(rel.foreignKey, ids);
            if (error) throw mapPostgrestError(error);
            const counts = new Map<string, number>();
            for (const child of data ?? []) {
              const fk = (child as any)[rel.foreignKey];
              counts.set(fk, (counts.get(fk) ?? 0) + 1);
            }
            for (const r of cloned) {
              r._count[relName] = counts.get(r.id) ?? 0;
            }
          }),
        );
      }

      // Handle relations in parallel
      const relationEntries = Object.entries(includeOrSelect).filter(
        ([k, v]) => Boolean(v) && k !== '_count' && Boolean(meta.relations[k]),
      );

      await Promise.all(
        relationEntries.map(async ([relName, relSpec]) => {
          const rel = meta.relations[relName];
          const targetMeta = MODELS[rel.targetModel];
          const nestedInclude =
            typeof relSpec === 'object' ? (relSpec.include ?? relSpec.select) : undefined;
          const nestedIsSelect = typeof relSpec === 'object' && Boolean(relSpec.select);

          if (rel.type === 'belongsTo') {
            const fkValues = Array.from(
              new Set(cloned.map((r) => r[rel.foreignKey]).filter((v) => v !== null && v !== undefined)),
            );
            if (fkValues.length === 0) {
              for (const r of cloned) r[relName] = null;
              return;
            }
            const { data, error } = await supabase
              .from(targetMeta.table)
              .select('*')
              .in('id', fkValues);
            if (error) throw mapPostgrestError(error);

            const hydratedTargets = await hydrateRows(
              rel.targetModel,
              data ?? [],
              nestedInclude,
              false,
            );
            const byId = new Map(hydratedTargets.map((t) => [t.id, t]));
            for (const r of cloned) {
              const target = r[rel.foreignKey] ? byId.get(r[rel.foreignKey]) ?? null : null;
              r[relName] = target && nestedIsSelect ? applySelectProjection(target, relSpec.select) : target;
            }
          } else {
            const ids = cloned.map((r) => r.id).filter(Boolean);
            if (ids.length === 0) {
              for (const r of cloned) r[relName] = [];
              return;
            }
            let childQuery = supabase.from(targetMeta.table).select('*').in(rel.foreignKey, ids);
            if (typeof relSpec === 'object' && relSpec.where) {
              childQuery = applyWhereFilters(childQuery, targetMeta, relSpec.where);
            }
            const { data, error } = await childQuery;
            if (error) throw mapPostgrestError(error);

            let hydratedChildren = await hydrateRows(
              rel.targetModel,
              data ?? [],
              nestedInclude,
              false,
            );
            if (typeof relSpec === 'object' && relSpec.orderBy) {
              hydratedChildren = sortRows(hydratedChildren, relSpec.orderBy);
            }
            const grouped = new Map<string, any[]>();
            for (const child of hydratedChildren) {
              const fk = child[rel.foreignKey];
              if (!grouped.has(fk)) grouped.set(fk, []);
              grouped
                .get(fk)!
                .push(nestedIsSelect ? applySelectProjection(child, relSpec.select) : child);
            }
            for (const r of cloned) {
              r[relName] = grouped.get(r.id) ?? [];
            }
          }
        }),
      );
    }

    if (isSelect && includeOrSelect) {
      return cloned.map((r) => applySelectProjection(r, includeOrSelect));
    }
    return cloned;
  }

  function prepareInsertRow(meta: ModelMeta, rawData: Record<string, any>): {
    row: Record<string, any>;
    nestedCreates: Array<{ rel: RelationMeta; items: Record<string, any>[] }>;
  } {
    const nowIso = new Date().toISOString();
    const row: Record<string, any> = {};
    const nestedCreates: Array<{ rel: RelationMeta; items: Record<string, any>[] }> = [];

    for (const [key, val] of Object.entries(rawData)) {
      if (val === undefined) continue;
      const rel = meta.relations[key];
      if (rel) {
        if (rel.type === 'belongsTo' && val && typeof val === 'object' && val.connect?.id) {
          row[rel.foreignKey] = val.connect.id;
        } else if (rel.type === 'hasMany' && val && typeof val === 'object' && val.create) {
          const items = Array.isArray(val.create) ? val.create : [val.create];
          nestedCreates.push({ rel, items });
        }
        continue;
      }
      row[key] = serializeValue(val);
    }

    if (!row.id) row.id = crypto.randomUUID();
    if (meta.hasCreatedAt && !row.createdAt) row.createdAt = nowIso;
    if (meta.hasUpdatedAt && !row.updatedAt) row.updatedAt = nowIso;
    if (meta.hasDate && !row.date) row.date = nowIso;
    if (meta.hasTimestamp && !row.timestamp) row.timestamp = nowIso;

    return { row, nestedCreates };
  }

  function createModelDelegate(modelKey: ModelKey) {
    const meta = MODELS[modelKey];

    const findMany = async (args: Record<string, any> = {}) => {
      const hasComplexFilter = Boolean(args.where && ('OR' in args.where || 'NOT' in args.where));
      let query = supabase.from(meta.table).select('*');
      if (!hasComplexFilter) {
        query = applyWhereFilters(query, meta, args.where);
      }

      const { data, error } = await query;
      if (error) throw mapPostgrestError(error);

      let rows = (data ?? []) as Record<string, any>[];
      if (hasComplexFilter) {
        rows = rows.filter((r) => matchesInMemory(r, meta, args.where));
      }

      // Hydrate relations first if ordering depends on nested relation (e.g. product.name)
      const needsEarlyHydrate = Boolean(
        args.orderBy &&
          (Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy]).some((o: any) =>
            Object.values(o).some((v) => typeof v === 'object'),
          ),
      );

      if (needsEarlyHydrate && (args.include || args.select)) {
        rows = await hydrateRows(modelKey, rows, args.include ?? args.select, false);
        rows = sortRows(rows, args.orderBy);
      } else {
        rows = sortRows(rows, args.orderBy);
      }

      if (args.distinct && Array.isArray(args.distinct)) {
        const seen = new Set<string>();
        rows = rows.filter((r) => {
          const sig = args.distinct.map((f: string) => String(r[f] ?? '')).join('|');
          if (seen.has(sig)) return false;
          seen.add(sig);
          return true;
        });
      }

      const skip = typeof args.skip === 'number' ? args.skip : 0;
      const take = typeof args.take === 'number' ? args.take : undefined;
      if (skip > 0 || take !== undefined) {
        rows = rows.slice(skip, take !== undefined ? skip + take : undefined);
      }

      if (!needsEarlyHydrate) {
        rows = await hydrateRows(
          modelKey,
          rows,
          args.include ?? args.select,
          Boolean(args.select),
        );
      } else if (args.select) {
        rows = rows.map((r) => applySelectProjection(r, args.select));
      }

      return rows;
    };

    const findFirst = async (args: Record<string, any> = {}) => {
      const rows = await findMany({ ...args, take: 1 });
      return rows[0] ?? null;
    };

    const findUnique = async (args: Record<string, any> = {}) => {
      return findFirst(args);
    };

    const create = async (args: Record<string, any>) => {
      const { row, nestedCreates } = prepareInsertRow(meta, args.data ?? {});
      const { data, error } = await supabase.from(meta.table).insert(row).select('*').single();
      if (error) throw mapPostgrestError(error);

      for (const nested of nestedCreates) {
        const childMeta = MODELS[nested.rel.targetModel];
        const childRows = nested.items.map((item) => {
          const prepared = prepareInsertRow(childMeta, {
            ...item,
            [nested.rel.foreignKey]: data.id,
          });
          return prepared.row;
        });
        if (childRows.length > 0) {
          const { error: childErr } = await supabase.from(childMeta.table).insert(childRows);
          if (childErr) throw mapPostgrestError(childErr);
        }
      }

      if (args.include || args.select) {
        const hydrated = await hydrateRows(
          modelKey,
          [data],
          args.include ?? args.select,
          Boolean(args.select),
        );
        return hydrated[0];
      }
      return data;
    };

    const createMany = async (args: { data: Record<string, any>[]; skipDuplicates?: boolean }) => {
      const preparedRows = (args.data ?? []).map((item) => prepareInsertRow(meta, item).row);
      if (preparedRows.length === 0) return { count: 0 };

      if (args.skipDuplicates) {
        let count = 0;
        for (const r of preparedRows) {
          const { error } = await supabase.from(meta.table).insert(r);
          if (!error) {
            count += 1;
          } else if (error.code !== '23505') {
            throw mapPostgrestError(error);
          }
        }
        return { count };
      }

      const { data, error } = await supabase.from(meta.table).insert(preparedRows).select('id');
      if (error) throw mapPostgrestError(error);
      return { count: data?.length ?? preparedRows.length };
    };

    const update = async (args: Record<string, any>) => {
      const existing = await findUnique({ where: args.where });
      if (!existing) {
        throw mapPostgrestError({ code: 'PGRST116', message: `${meta.table} record not found` });
      }

      const patch: Record<string, any> = {};
      for (const [key, val] of Object.entries(args.data ?? {})) {
        if (val === undefined || meta.relations[key]) continue;
        if (val && typeof val === 'object' && !(val instanceof Date)) {
          const currentNum = Number(existing[key] ?? 0);
          if ('increment' in val) {
            patch[key] = currentNum + Number((val as any).increment);
          } else if ('decrement' in val) {
            patch[key] = currentNum - Number((val as any).decrement);
          } else if ('set' in val) {
            patch[key] = serializeValue((val as any).set);
          }
        } else {
          patch[key] = serializeValue(val);
        }
      }
      if (meta.hasUpdatedAt) patch.updatedAt = new Date().toISOString();

      const { data, error } = await supabase
        .from(meta.table)
        .update(patch)
        .eq('id', existing.id)
        .select('*')
        .single();
      if (error) throw mapPostgrestError(error);

      if (args.include || args.select) {
        const hydrated = await hydrateRows(
          modelKey,
          [data],
          args.include ?? args.select,
          Boolean(args.select),
        );
        return hydrated[0];
      }
      return data;
    };

    const updateMany = async (args: Record<string, any>) => {
      const matched = await findMany({ where: args.where });
      if (matched.length === 0) return { count: 0 };
      const ids = matched.map((r) => r.id);
      const patch: Record<string, any> = {};
      for (const [key, val] of Object.entries(args.data ?? {})) {
        if (val !== undefined && !meta.relations[key]) {
          patch[key] = serializeValue(val);
        }
      }
      if (meta.hasUpdatedAt) patch.updatedAt = new Date().toISOString();

      const { error } = await supabase.from(meta.table).update(patch).in('id', ids);
      if (error) throw mapPostgrestError(error);
      return { count: ids.length };
    };

    const upsert = async (args: Record<string, any>) => {
      const existing = await findUnique({ where: args.where });
      if (existing) {
        return update({
          where: { id: existing.id },
          data: args.update,
          include: args.include,
          select: args.select,
        });
      }
      return create({
        data: args.create,
        include: args.include,
        select: args.select,
      });
    };

    const remove = async (args: Record<string, any>) => {
      const existing = await findUnique({ where: args.where });
      if (!existing) {
        throw mapPostgrestError({ code: 'PGRST116', message: `${meta.table} record not found` });
      }
      const { error } = await supabase.from(meta.table).delete().eq('id', existing.id);
      if (error) throw mapPostgrestError(error);
      return existing;
    };

    const deleteMany = async (args: Record<string, any> = {}) => {
      const matched = await findMany({ where: args.where });
      if (matched.length === 0) return { count: 0 };
      const ids = matched.map((r) => r.id);
      const { error } = await supabase.from(meta.table).delete().in('id', ids);
      if (error) throw mapPostgrestError(error);
      return { count: ids.length };
    };

    const count = async (args: Record<string, any> = {}) => {
      const rows = await findMany({ where: args.where });
      return rows.length;
    };

    const aggregate = async (args: Record<string, any> = {}) => {
      const rows = await findMany({ where: args.where });
      const result: Record<string, any> = {};
      if (args._count) {
        result._count = rows.length;
      }
      if (args._sum) {
        result._sum = {};
        for (const field of Object.keys(args._sum)) {
          result._sum[field] = rows.reduce((sum, r) => sum + Number(r[field] ?? 0), 0);
        }
      }
      if (args._avg) {
        result._avg = {};
        for (const field of Object.keys(args._avg)) {
          result._avg[field] =
            rows.length > 0
              ? rows.reduce((sum, r) => sum + Number(r[field] ?? 0), 0) / rows.length
              : null;
        }
      }
      return result;
    };

    return {
      findMany,
      findFirst,
      findUnique,
      create,
      createMany,
      update,
      updateMany,
      upsert,
      delete: remove,
      deleteMany,
      count,
      aggregate,
    };
  }

  const client: Record<string, any> = {
    __backendMode: 'supabase-https',
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    $transaction: async (fnOrOps: any) => {
      if (typeof fnOrOps === 'function') {
        return fnOrOps(client);
      }
      if (Array.isArray(fnOrOps)) {
        return Promise.all(fnOrOps);
      }
      return null;
    },
  };

  for (const key of Object.keys(MODELS) as ModelKey[]) {
    client[key] = createModelDelegate(key);
  }

  return client;
}
