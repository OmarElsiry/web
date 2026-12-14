'use server';

import { validPriceChange, type PricePreview, type PriceTier } from '@/lib/bulk-pricing';
import { authorizedWrite, writeAs } from '@/lib/write-actor';
import { ensureDefaultWarehouse } from '@/lib/default-warehouse';
import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { normalizeError } from '@/lib/errors';
import getPrisma, { getDatabaseTransportMode } from '@/lib/prisma';
import { getCurrentUser } from './permissions';
import { createAdminClient } from '@/lib/supabase/server';
import { productInputSchema } from '@/lib/security';
import { revalidatePath } from 'next/cache';

function invalidateInventoryCaches() {
  appCache.invalidateTags([
    CACHE_TAGS.PRODUCTS,
    CACHE_TAGS.CATEGORIES,
    CACHE_TAGS.INVENTORY,
    CACHE_TAGS.DASHBOARD,
    CACHE_TAGS.LOCATIONS,
  ]);
}

function safeRevalidate(paths: string[]) {
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {
      // Safe when invoked outside a Next.js request context (e.g. unit/integration tests)
    }
  }
}

export async function getInventory() {
  const key = buildCacheKey({ namespace: 'inventory:list' });
  const { value } = await appCache.getOrSet(
    key,
    async () => {
      const prisma = getPrisma();
      const inventory = await prisma.inventory.findMany({
        include: {
          product: { include: { category: true } },
          location: true,
        },
        orderBy: { product: { name: 'asc' } },
      });

      return inventory.map((item) => ({
        ...item,
        product: {
          ...item.product,
          costPrice: Number(item.product.costPrice),
          baseSellingPrice: Number(item.product.baseSellingPrice),
          retailPrice: Number(item.product.retailPrice),
          lowestRetailPrice: Number(item.product.lowestRetailPrice),
          wholesalePrice: Number(item.product.wholesalePrice),
          lowestWholesalePrice: Number(item.product.lowestWholesalePrice),
        },
      }));
    },
    { ttlMs: 30_000, tags: [CACHE_TAGS.INVENTORY, CACHE_TAGS.PRODUCTS] },
  );

  return value;
}

export async function getCategories() {
  const key = buildCacheKey({ namespace: 'categories:list' });
  const { value } = await appCache.getOrSet(
    key,
    async () => {
      const prisma = getPrisma();
      return prisma.category.findMany({
        orderBy: { name: 'asc' },
        include: { _count: { select: { products: true } } },
      });
    },
    { ttlMs: 60_000, tags: [CACHE_TAGS.CATEGORIES, CACHE_TAGS.PRODUCTS] },
  );

  return value;
}

export async function createCategory(name: string) {
  const trimmed = name?.trim();
  if (!trimmed || trimmed.length > 120) {
    return { success: false, error: 'Category name must be between 1 and 120 characters.' };
  }

  try {
    const category = await authorizedWrite('products', tx => tx.category.create({ data: { name: trimmed } }));

    try {
      const { logActivity } = await import('./audit');
      await logActivity('CREATE_CATEGORY', `Created category "${trimmed}"`);
    } catch (e) {
      console.error('Audit log failed', e);
    }

    invalidateInventoryCaches();
    safeRevalidate(['/products', '/inventory']);
    return { success: true, category };
  } catch (error: unknown) {
    const normalized = normalizeError(error);
    if (normalized.code === 'CONFLICT') {
      return { success: false, error: 'Category name already exists.' };
    }
    return { success: false, error: 'Failed to create category.' };
  }
}

export async function deleteCategory(id: string) {
  if (!id?.trim()) {
    return { success: false, error: 'Invalid category ID.' };
  }
  const prisma = getPrisma();
  try {
    const productCount = await prisma.product.count({ where: { categoryId: id } });
    if (productCount > 0) {
      return { success: false, error: 'Move products to another category before deleting this category.' };
    }
    await authorizedWrite('products', tx => tx.category.delete({ where: { id } }));

    try {
      const { logActivity } = await import('./audit');
      await logActivity('DELETE_CATEGORY', `Deleted category ID: ${id}`);
    } catch (e) {
      console.error('Audit log failed', e);
    }

    invalidateInventoryCaches();
    safeRevalidate(['/products', '/inventory', '/dashboard']);
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to delete category.' };
  }
}

export async function createProduct(data: {
  name: string;
  sku: string;
  categoryId: string;
  costPrice: number;
  baseSellingPrice: number;
  retailPrice?: number;
  lowestRetailPrice?: number;
  wholesalePrice?: number;
  lowestWholesalePrice?: number;
  unit?: string;
  image?: string;
  lowStockThreshold?: number;
  initialQuantity?: number;
}) {
  const parsed = productInputSchema.safeParse(data);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid product data.',
    };
  }

  const valid = parsed.data;
  const prisma = getPrisma();

  try {
    const existingSku = await prisma.product.findFirst({
      where: { sku: valid.sku },
    });
    if (existingSku) {
      return {
        success: false,
        error: `SKU "${valid.sku}" already exists. Please use a unique SKU.`,
      };
    }

    const product = await authorizedWrite('products', async tx => {
      const newProduct = await tx.product.create({
        data: {
          name: valid.name,
          sku: valid.sku,
          categoryId: valid.categoryId,
          costPrice: valid.costPrice,
          baseSellingPrice: valid.baseSellingPrice,
          retailPrice: valid.retailPrice || 0,
          lowestRetailPrice: valid.lowestRetailPrice || 0,
          wholesalePrice: valid.wholesalePrice || 0,
          lowestWholesalePrice: valid.lowestWholesalePrice || 0,
          unit: valid.unit || 'piece',
          image: valid.image,
          lowStockThreshold: valid.lowStockThreshold,
        },
      });

      if (valid.initialQuantity !== undefined && valid.initialQuantity > 0) {
        const location = await ensureDefaultWarehouse(tx);
        await tx.inventory.create({
          data: {
            productId: newProduct.id,
            locationId: location.id,
            quantity: valid.initialQuantity,
          },
        });

        await tx.transaction.create({
          data: {
            type: 'IN',
            toLocationId: location.id,
            items: {
              create: [
                {
                  productId: newProduct.id,
                  quantity: valid.initialQuantity,
                },
              ],
            },
          },
        });
      }

      return newProduct;
    });

    try {
      const { logActivity } = await import('./audit');
      await logActivity('CREATE_PRODUCT', `Created product "${valid.name}" (${valid.sku})`);
    } catch (e) {
      console.error('Audit log failed', e);
    }

    invalidateInventoryCaches();
    safeRevalidate(['/products', '/inventory', '/sales', '/dashboard']);

    return {
      success: true,
      product: {
        ...product,
        costPrice: Number(product.costPrice),
        baseSellingPrice: Number(product.baseSellingPrice),
        retailPrice: Number(product.retailPrice),
        lowestRetailPrice: Number(product.lowestRetailPrice),
        wholesalePrice: Number(product.wholesalePrice),
        lowestWholesalePrice: Number(product.lowestWholesalePrice),
      },
    };
  } catch (error: unknown) {
    const normalized = normalizeError(error);
    if (normalized.code === 'CONFLICT') {
      return {
        success: false,
        error: 'SKU already exists. Please use a unique code.',
      };
    }
    return {
      success: false,
      error: 'Failed to create product. Please try again.',
    };
  }
}

export async function getUnifiedProducts(archived = false) {
  const key = buildCacheKey({ namespace: 'products:unified', query: { archived } });
  const { value } = await appCache.getOrSet(
    key,
    async () => {
      const prisma = getPrisma();
      const products = await prisma.product.findMany({
        where: { archivedAt: archived ? { not: null } : null },
        include: {
          category: true,
          inventoryItems: {
            include: { location: true },
          },
        },
        orderBy: { name: 'asc' },
      });

      const grandTotal = products.reduce(
        (sum, p) => sum + p.inventoryItems.reduce((s, inv) => s + inv.quantity, 0),
        0,
      );

      return products.map((p) => {
        const totalStock = p.inventoryItems.reduce((s, inv) => s + inv.quantity, 0);
        const percentOfTotal =
          grandTotal > 0 ? Number(((totalStock / grandTotal) * 100).toFixed(1)) : 0;

        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          categoryId: p.categoryId,
          categoryName: p.category?.name || 'Uncategorized',
          costPrice: Number(p.costPrice),
          baseSellingPrice: Number(p.baseSellingPrice),
          retailPrice: Number(p.retailPrice),
          lowestRetailPrice: Number(p.lowestRetailPrice),
          wholesalePrice: Number(p.wholesalePrice),
          lowestWholesalePrice: Number(p.lowestWholesalePrice),
          image: p.image,
          lowStockThreshold: p.lowStockThreshold,
          totalStock,
          percentOfTotal,
          locationBreakdown: p.inventoryItems.map((inv) => ({
            locationId: inv.locationId,
            locationName: inv.location?.name || 'Unknown',
            locationType: inv.location?.type || 'WAREHOUSE',
            quantity: inv.quantity,
          })),
        };
      });
    },
    { ttlMs: 30_000, tags: [CACHE_TAGS.PRODUCTS, CACHE_TAGS.INVENTORY, CACHE_TAGS.CATEGORIES] },
  );

  return value;
}

export async function updateProduct(
  id: string,
  data: {
    name: string;
    sku: string;
    categoryId: string;
    costPrice: number;
    baseSellingPrice: number;
    retailPrice?: number;
    lowestRetailPrice?: number;
    wholesalePrice?: number;
    lowestWholesalePrice?: number;
    unit?: string;
    image?: string;
    lowStockThreshold?: number;
  },
) {
  const parsed = productInputSchema.safeParse(data);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid product update payload.',
    };
  }

  const valid = parsed.data;

  try {
    const product = await authorizedWrite('products', tx => tx.product.update({
      where: { id },
      data: {
        name: valid.name,
        sku: valid.sku,
        categoryId: valid.categoryId,
        costPrice: valid.costPrice,
        baseSellingPrice: valid.baseSellingPrice,
        retailPrice: valid.retailPrice,
        lowestRetailPrice: valid.lowestRetailPrice,
        wholesalePrice: valid.wholesalePrice,
        lowestWholesalePrice: valid.lowestWholesalePrice,
        unit: valid.unit || 'piece',
        image: valid.image,
        lowStockThreshold: valid.lowStockThreshold,
      },
    }));

    try {
      const { logActivity } = await import('./audit');
      await logActivity('UPDATE_PRODUCT', `Updated product "${valid.name}" (${valid.sku})`);
    } catch (e) {
      console.error('Audit log failed', e);
    }

    invalidateInventoryCaches();
    safeRevalidate(['/products', '/inventory', '/sales', '/dashboard']);

    return {
      success: true,
      product: {
        ...product,
        costPrice: Number(product.costPrice),
        baseSellingPrice: Number(product.baseSellingPrice),
        retailPrice: Number(product.retailPrice),
        lowestRetailPrice: Number(product.lowestRetailPrice),
        wholesalePrice: Number(product.wholesalePrice),
        lowestWholesalePrice: Number(product.lowestWholesalePrice),
      },
    };
  } catch (error: unknown) {
    const normalized = normalizeError(error);
    if (normalized.code === 'CONFLICT') {
      return {
        success: false,
        error: 'SKU already exists. Please use a unique code.',
      };
    }
    return {
      success: false,
      error: 'Failed to update product. Please try again.',
    };
  }
}

export async function setProductArchive(id: string, archive: boolean) {
  if (typeof id !== 'string' || !id || id.length > 200 || typeof archive !== 'boolean') {
    return { success: false, error: 'invalid_product' };
  }
  const actor = await getCurrentUser();
  if (!actor) return { success: false, error: 'forbidden' };
  try {
    let result: { id: string } | { error: string };
    if (getDatabaseTransportMode() === 'supabase-https') {
      const admin = await createAdminClient();
      const { data, error } = await admin.rpc('set_product_archive', { p_actor: actor.id, p_product: id, p_archive: archive });
      if (error) throw error;
      result = data;
    } else {
      const [row] = await writeAs(actor.id, tx => tx.$queryRaw<{ result: typeof result }[]>`
        SELECT public.set_product_archive(${actor.id}::text, ${id}::text, ${archive}::boolean) AS result`);
      result = row.result;
    }
    if ('error' in result) return { success: false, error: result.error };
    invalidateInventoryCaches();
    appCache.invalidateTags([CACHE_TAGS.AUDIT, CACHE_TAGS.TRANSACTIONS]);
    revalidatePath('/[locale]', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Could not change product archive state', error);
    return { success: false, error: 'archive_failed' };
  }
}

export async function deleteProduct(id: string) {
  return setProductArchive(id, true);
}

type PriceResult = PricePreview | { count: number } | { error: string };

async function runBulkPricing(percent: number, tier: PriceTier, token: string | null): Promise<PriceResult> {
  if (!validPriceChange(percent, tier)) return { error: 'invalid_prices' };
  const actor = await getCurrentUser();
  if (!actor) return { error: 'forbidden' };
  if (getDatabaseTransportMode() === 'supabase-https') {
    const admin = await createAdminClient();
    const { data, error } = await admin.rpc('bulk_product_prices', {
      p_actor: actor.id, p_percent: percent, p_tier: tier, p_token: token,
    });
    if (error) throw error;
    return data;
  }
  const [row] = await writeAs(actor.id, tx => tx.$queryRaw<{ result: PriceResult }[]>`
    SELECT public.bulk_product_prices(${actor.id}::text, ${percent}::numeric, ${tier}::text, ${token}::text) AS result`);
  return row.result;
}

export async function previewProductPrices(percent: number, tier: PriceTier) {
  const result = await runBulkPricing(percent, tier, null);
  return 'changes' in result ? result : null;
}

export async function bulkAdjustProductPrices(percent: number, tier: PriceTier, token: string) {
  if (typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) return { error: 'invalid_prices' };
  const result = await runBulkPricing(percent, tier, token);
  if (!('count' in result)) return { error: 'error' in result ? result.error : 'invalid_prices' };
  invalidateInventoryCaches();
  appCache.invalidateTags([CACHE_TAGS.AUDIT]);
  safeRevalidate(['/products', '/pricing', '/inventory', '/sales']);
  return { count: result.count };
}
