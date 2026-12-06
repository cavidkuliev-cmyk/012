import { prisma, D, Prisma } from "./db";

export type ProductFilter = { q?: string; categoryId?: string; brandId?: string; shopId: string; onlyInStock?: boolean; lowStock?: boolean; sort?: "name" | "stock"; page?: number; archived?: boolean };
export const PAGE_SIZE = 50;

/** Поиск по названию, SKU и штрихкоду (в т.ч. дополнительным) одной строкой. */
export async function searchProducts(f: ProductFilter) {
  const where: Prisma.ProductWhereInput = { isArchived: f.archived ?? false };
  const q = f.q?.trim();
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { sku: { contains: q, mode: "insensitive" } },
      { barcode: q },
      { extraBarcodes: { some: { barcode: q } } },
    ];
  }
  if (f.categoryId) where.categoryId = f.categoryId;
  if (f.brandId) where.brandId = f.brandId;
  if (f.onlyInStock) where.stock = { some: { shopId: f.shopId, quantity: { gt: 0 } } };
  const include = { category: true, prices: { where: { shopId: f.shopId } }, stock: { where: { shopId: f.shopId } }, unit: true } as const;

  if (f.lowStock || f.sort === "stock") {
    // фильтр «заканчивается» и сортировка по остатку считаются в SQL
    const ids = await prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM products p LEFT JOIN stock s ON s.product_id = p.id AND s.shop_id = ${f.shopId}::uuid
      WHERE p.is_archived = ${f.archived ?? false}
        AND (${!f.lowStock} OR COALESCE(s.quantity, 0) <= p.low_stock_limit)
      ORDER BY COALESCE(s.quantity, 0) ASC, p.name ASC`;
    const allowed = new Set(ids.map((r) => r.id));
    const rows = await prisma.product.findMany({ where: { AND: [where, { id: { in: [...allowed] } }] }, include });
    const order = new Map(ids.map((r, i) => [r.id, i]));
    rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const page = f.page ?? 1;
    return { rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: rows.length };
  }
  const [rows, total] = await Promise.all([
    prisma.product.findMany({ where, include, orderBy: { name: "asc" }, skip: ((f.page ?? 1) - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.product.count({ where }),
  ]);
  return { rows, total };
}

export const markup = (supply: Prisma.Decimal.Value, retail: Prisma.Decimal.Value) =>
  D(supply).isZero() ? null : D(retail).div(supply).minus(1).times(100).toDecimalPlaces(2);
