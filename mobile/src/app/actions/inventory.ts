'use server';

import { appCache, buildCacheKey, CACHE_TAGS } from '@/lib/cache';
import { normalizeError } from '@/lib/errors';
import getPrisma from '@/lib/prisma';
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

  const prisma = getPrisma();
  try {
    const category = await prisma.category.create({
      data: { name: trimmed },
    });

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
    const products = await prisma.product.findMany({
      where: { categoryId: id },
      include: {
        _count: {
          select: { transactionItems: true, invoiceItems: true, refundItems: true },
        },
      },
    });

    const hasSalesUsage = products.some(
      (p) => p._count.invoiceItems > 0 || p._count.refundItems > 0,
    );

    if (hasSalesUsage) {
      return {
        success: false,
        error: 'Cannot delete: some products are used in invoices or refunds.',
      };
    }

    await prisma.$transaction(async (tx) => {
      const productIds = products.map((p) => p.id);
      if (productIds.length > 0) {
        await tx.transactionItem.deleteMany({ where: { productId: { in: productIds } } });
        await tx.inventory.deleteMany({ where: { productId: { in: productIds } } });
        await tx.product.deleteMany({ where: { categoryId: id } });
      }
      await tx.category.delete({ where: { id } });
    });

    try {
      const { logActivity } = await import('./audit');
      await logActivity('DELETE_CATEGORY', `Deleted category ID: ${id} along with its products`);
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

    const product = await prisma.$transaction(async (tx) => {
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
        },
      });

      let location = await tx.location.findFirst({ where: { type: 'WAREHOUSE' }, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
      if (!location) {
        location = await tx.location.create({
          data: { name: 'Main Warehouse', type: 'WAREHOUSE' },
        });
      }

      if (valid.initialQuantity !== undefined && valid.initialQuantity > 0) {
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

export async function getUnifiedProducts() {
  const key = buildCacheKey({ namespace: 'products:unified' });
  const { value } = await appCache.getOrSet(
    key,
    async () => {
      const prisma = getPrisma();
      const products = await prisma.product.findMany({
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
  const prisma = getPrisma();

  try {
    const product = await prisma.product.update({
      where: { id },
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
      },
    });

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

export async function deleteProduct(id: string) {
  if (!id?.trim()) {
    return { success: false, error: 'Invalid product ID.' };
  }
  const prisma = getPrisma();
  try {
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            transactionItems: true,
            invoiceItems: true,
            refundItems: true,
          },
        },
      },
    });

    if (!product) return { success: false, error: 'Product not found.' };

    if (product._count.invoiceItems > 0 || product._count.refundItems > 0) {
      return {
        success: false,
        error: 'Cannot delete: product is used in invoices or refunds.',
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.transactionItem.deleteMany({ where: { productId: id } });
      await tx.inventory.deleteMany({ where: { productId: id } });
      await tx.product.delete({ where: { id } });
    });

    try {
      const { logActivity } = await import('./audit');
      await logActivity('DELETE_PRODUCT', `Deleted product "${product.name}" (${product.sku})`);
    } catch (e) {
      console.error('Audit log failed', e);
    }

    invalidateInventoryCaches();
    safeRevalidate(['/products', '/inventory', '/sales', '/dashboard']);

    return { success: true };
  } catch {
    return { success: false, error: 'Failed to delete product.' };
  }
}

export async function bulkAdjustProductPrices(percent: number, targetTier: 'ALL' | 'BASE' = 'ALL') {
  if (!Number.isFinite(percent) || percent === 0 || Math.abs(percent) > 500) {
    return { success: false, error: 'Please provide a valid non-zero percentage.' };
  }

  const prisma = getPrisma();
  const multiplier = 1 + percent / 100;
  const roundPrice = (v: number) => Math.max(0, Math.round(v * multiplier * 100) / 100);

  try {
    const products = await prisma.product.findMany({
      select: {
        id: true,
        baseSellingPrice: true,
        retailPrice: true,
        lowestRetailPrice: true,
        wholesalePrice: true,
        lowestWholesalePrice: true,
      },
    });

    if (products.length === 0) {
      return { success: false, error: 'No products found to update.' };
    }

    await prisma.$transaction(
      products.map((p) => {
        const nextBase = roundPrice(Number(p.baseSellingPrice));
        const data =
          targetTier === 'BASE'
            ? { baseSellingPrice: nextBase }
            : {
                baseSellingPrice: nextBase,
                retailPrice: Number(p.retailPrice) > 0 ? roundPrice(Number(p.retailPrice)) : 0,
                lowestRetailPrice:
                  Number(p.lowestRetailPrice) > 0 ? roundPrice(Number(p.lowestRetailPrice)) : 0,
                wholesalePrice:
                  Number(p.wholesalePrice) > 0 ? roundPrice(Number(p.wholesalePrice)) : 0,
                lowestWholesalePrice:
                  Number(p.lowestWholesalePrice) > 0
                    ? roundPrice(Number(p.lowestWholesalePrice))
                    : 0,
              };
        return prisma.product.update({ where: { id: p.id }, data });
      }),
    );

    try {
      const { logActivity } = await import('./audit');
      const signedPercent = percent > 0 ? `+${percent}` : String(percent);
      await logActivity(
        'BULK_PRICE_UPDATE',
        `Adjusted ${products.length} product prices by ${signedPercent}%`,
      );
    } catch (e) {
      console.error('Audit log failed', e);
    }

    invalidateInventoryCaches();
    safeRevalidate(['/products', '/pricing', '/inventory', '/sales']);
    return { success: true, count: products.length };
  } catch {
    return { success: false, error: 'Failed to apply bulk price adjustment.' };
  }
}
