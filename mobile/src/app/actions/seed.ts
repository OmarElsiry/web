'use server';

import { revalidatePath } from 'next/cache';
import { appCache, CACHE_TAGS } from '@/lib/cache';
import getPrisma from '@/lib/prisma';
import { createClient } from '@/lib/supabase/server';

const STARTER_LOCATIONS = [
  { name: 'Main Warehouse - Cairo', type: 'WAREHOUSE' as const },
  { name: 'Delivery Van #1 - Maadi & Zamalek', type: 'VEHICLE' as const },
  { name: 'Delivery Van #2 - New Cairo & Nasr City', type: 'VEHICLE' as const },
];

const STARTER_CATEGORIES = [
  'Single Origin Beans',
  'Espresso Blends',
  'Turkish & Arabic Coffee',
  'Syrups & Sauces',
  'Cups & Packaging',
];

const STARTER_PRODUCTS = [
  {
    name: 'Ethiopian Yirgacheffe Washed 1kg',
    sku: 'COF-ETH-1000',
    category: 'Single Origin Beans',
    costPrice: 620,
    baseSellingPrice: 880,
    retailPrice: 920,
    lowestRetailPrice: 850,
    wholesalePrice: 780,
    lowestWholesalePrice: 740,
    unit: 'kg',
    qty: 45,
  },
  {
    name: 'Colombian Huila Supremo 1kg',
    sku: 'COF-COL-1000',
    category: 'Single Origin Beans',
    costPrice: 580,
    baseSellingPrice: 820,
    retailPrice: 860,
    lowestRetailPrice: 790,
    wholesalePrice: 730,
    lowestWholesalePrice: 700,
    unit: 'kg',
    qty: 60,
  },
  {
    name: 'Brazilian Santos Dark Roast 1kg',
    sku: 'COF-BRZ-1000',
    category: 'Espresso Blends',
    costPrice: 460,
    baseSellingPrice: 670,
    retailPrice: 700,
    lowestRetailPrice: 640,
    wholesalePrice: 590,
    lowestWholesalePrice: 560,
    unit: 'kg',
    qty: 120,
  },
  {
    name: 'Zone Signature House Espresso 1kg',
    sku: 'COF-ZNE-1000',
    category: 'Espresso Blends',
    costPrice: 490,
    baseSellingPrice: 720,
    retailPrice: 750,
    lowestRetailPrice: 690,
    wholesalePrice: 630,
    lowestWholesalePrice: 600,
    unit: 'kg',
    qty: 95,
  },
  {
    name: 'Turkish Coffee Medium Plain 500g',
    sku: 'TRK-MED-500',
    category: 'Turkish & Arabic Coffee',
    costPrice: 240,
    baseSellingPrice: 350,
    retailPrice: 370,
    lowestRetailPrice: 330,
    wholesalePrice: 305,
    lowestWholesalePrice: 290,
    unit: 'pack',
    qty: 80,
  },
  {
    name: 'Turkish Coffee Extra Cardamom 500g',
    sku: 'TRK-CRD-500',
    category: 'Turkish & Arabic Coffee',
    costPrice: 285,
    baseSellingPrice: 410,
    retailPrice: 430,
    lowestRetailPrice: 390,
    wholesalePrice: 360,
    lowestWholesalePrice: 340,
    unit: 'pack',
    qty: 75,
  },
  {
    name: 'Salted Caramel Barista Syrup 1L',
    sku: 'SYR-CRM-1000',
    category: 'Syrups & Sauces',
    costPrice: 210,
    baseSellingPrice: 320,
    retailPrice: 340,
    lowestRetailPrice: 300,
    wholesalePrice: 280,
    lowestWholesalePrice: 265,
    unit: 'bottle',
    qty: 50,
  },
  {
    name: 'Double-Wall Kraft Cups 12oz (500 pcs)',
    sku: 'PKG-CUP-12OZ',
    category: 'Cups & Packaging',
    costPrice: 420,
    baseSellingPrice: 580,
    retailPrice: 610,
    lowestRetailPrice: 550,
    wholesalePrice: 520,
    lowestWholesalePrice: 495,
    unit: 'box',
    qty: 35,
  },
];

const STARTER_CUSTOMERS = [
  { name: 'Maadi Roastery & Brew', phone: '01001122334', address: 'Road 9, Maadi', governorate: 'Cairo', balance: 0 },
  { name: 'Zamalek Espresso Bar', phone: '01112233445', address: '26th of July Corridor, Zamalek', governorate: 'Cairo', balance: 4250 },
  { name: 'Fifth Settlement Coffee Co.', phone: '01223344556', address: 'North 90 Street, New Cairo', governorate: 'Cairo', balance: 1850 },
  { name: 'Corniche Specialty Cafe', phone: '01098877665', address: 'Stanley Bridge Corniche', governorate: 'Alexandria', balance: 3100 },
];

type PrismaClientType = ReturnType<typeof getPrisma>;

async function ensureStarterLocations(prisma: PrismaClientType) {
  let warehouse = await prisma.location.findFirst({ where: { type: 'WAREHOUSE' } });
  let createdLocations = 0;
  if (warehouse) {
    return { warehouse, createdLocations };
  }
  for (const loc of STARTER_LOCATIONS) {
    const created = await prisma.location.create({ data: loc });
    createdLocations += 1;
    if (!warehouse && loc.type === 'WAREHOUSE') {
      warehouse = created;
    }
  }
  return { warehouse, createdLocations };
}

async function ensureStarterCategories(prisma: PrismaClientType) {
  const categoryIdByName = new Map<string, string>();
  const existingCategories = await prisma.category.findMany();
  for (const c of existingCategories) {
    categoryIdByName.set(c.name, c.id);
  }

  let createdCategories = 0;
  for (const name of STARTER_CATEGORIES) {
    if (!categoryIdByName.has(name)) {
      const created = await prisma.category.create({ data: { name } });
      categoryIdByName.set(created.name, created.id);
      createdCategories += 1;
    }
  }
  return { categoryIdByName, createdCategories };
}

async function createStarterProducts(
  prisma: PrismaClientType,
  categoryIdByName: Map<string, string>,
  warehouseId?: string,
) {
  let createdProducts = 0;
  for (const item of STARTER_PRODUCTS) {
    const categoryId = categoryIdByName.get(item.category);
    if (!categoryId) continue;

    const product = await prisma.product.create({
      data: {
        name: item.name,
        sku: item.sku,
        categoryId,
        costPrice: item.costPrice,
        baseSellingPrice: item.baseSellingPrice,
        retailPrice: item.retailPrice,
        lowestRetailPrice: item.lowestRetailPrice,
        wholesalePrice: item.wholesalePrice,
        lowestWholesalePrice: item.lowestWholesalePrice,
        unit: item.unit,
      },
    });
    createdProducts += 1;

    if (warehouseId) {
      await prisma.inventory.create({
        data: { productId: product.id, locationId: warehouseId, quantity: item.qty },
      });
    }
  }
  return createdProducts;
}

async function ensureStarterCustomers(prisma: PrismaClientType) {
  const existingCustomers = await prisma.customer.count();
  if (existingCustomers > 0) return 0;

  let createdCustomers = 0;
  for (const c of STARTER_CUSTOMERS) {
    await prisma.customer.create({ data: c });
    createdCustomers += 1;
  }
  return createdCustomers;
}

/**
 * Idempotently populates starter coffee distribution data into the live Supabase database
 * ONLY when products are currently empty and the caller is authenticated.
 */
export async function seedStarterDataIfEmpty(): Promise<{
  success: boolean;
  seeded?: boolean;
  counts?: { locations: number; categories: number; products: number; customers: number };
  error?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Authentication required.' };
    }

    const prisma = getPrisma();
    const existingProducts = await prisma.product.count();
    if (existingProducts > 0) {
      return { success: true, seeded: false };
    }

    const { warehouse, createdLocations } = await ensureStarterLocations(prisma);
    const { categoryIdByName, createdCategories } = await ensureStarterCategories(prisma);
    const createdProducts = await createStarterProducts(prisma, categoryIdByName, warehouse?.id);
    const createdCustomers = await ensureStarterCustomers(prisma);

    appCache.invalidateTags([
      CACHE_TAGS.DASHBOARD,
      CACHE_TAGS.PRODUCTS,
      CACHE_TAGS.CATEGORIES,
      CACHE_TAGS.INVENTORY,
      CACHE_TAGS.LOCATIONS,
      CACHE_TAGS.CUSTOMERS,
      CACHE_TAGS.DEBTS,
    ]);

    revalidatePath('/dashboard');
    revalidatePath('/products');
    revalidatePath('/sales');
    revalidatePath('/customers');
    revalidatePath('/pricing');
    revalidatePath('/stocktake');

    return {
      success: true,
      seeded: true,
      counts: {
        locations: createdLocations,
        categories: createdCategories,
        products: createdProducts,
        customers: createdCustomers,
      },
    };
  } catch (err) {
    console.error('Starter seed failed:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to populate starter data.',
    };
  }
}
