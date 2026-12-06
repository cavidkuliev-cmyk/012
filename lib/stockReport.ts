import { prisma } from "./db";

export async function stockRows(shopIds: string[]) {
  return prisma.$queryRaw<{ name: string; sku: string; barcode: string; shop: string; qty: string; supply: string; retail: string }[]>`
    SELECT p.name, p.sku, p.barcode, sh.name AS shop, s.quantity::text AS qty,
           COALESCE(pr.supply_price, 0)::text AS supply, COALESCE(pr.retail_price, 0)::text AS retail
    FROM stock s JOIN products p ON p.id = s.product_id JOIN shops sh ON sh.id = s.shop_id
    LEFT JOIN shop_prices pr ON pr.product_id = s.product_id AND pr.shop_id = s.shop_id
    WHERE s.shop_id = ANY(${shopIds}::uuid[]) AND p.is_archived = false
    ORDER BY sh.name, p.name`;
}
