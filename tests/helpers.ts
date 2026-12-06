import { prisma } from "../lib/db";

export async function reset() {
  await prisma.$executeRawUnsafe(`ALTER TABLE stock_movements DISABLE TRIGGER stock_movements_no_update_delete`);
  await prisma.$executeRawUnsafe(
    `TRUNCATE sale_items, sales, stock_movements, stock, shop_prices, product_barcodes, products, units, categories, brands, user_shops, sessions, users, shops, settings, customers RESTART IDENTITY CASCADE`
  );
  await prisma.$executeRawUnsafe(`ALTER TABLE stock_movements ENABLE TRIGGER stock_movements_no_update_delete`);
}

export async function fixture(qty = 10, price = 100) {
  const shop = await prisma.shop.create({ data: { name: "Store" } });
  const unit = await prisma.unit.create({ data: { name: "Штука", shortName: "шт" } });
  const admin = await prisma.user.create({ data: { name: "Owner", phone: "+994500000001", role: "admin" } });
  const seller = await prisma.user.create({ data: { name: "Seller", phone: "+994500000002", role: "seller", shops: { create: { shopId: shop.id } } } });
  const mk = async (n: string, p = price) =>
    prisma.product.create({
      data: { name: n, sku: `SKU-${n}`, barcode: `200000000${n.padEnd(4, "0")}`, unitId: unit.id, prices: { create: { shopId: shop.id, retailPrice: p, supplyPrice: 50 } } },
    });
  const a = await mk("A");
  if (qty) {
    const { receipt } = await import("../lib/stock");
    await prisma.$transaction((tx) => receipt(tx, { shopId: shop.id, userId: admin.id, items: [{ productId: a.id, quantity: qty }] }));
  }
  return { shop, unit, admin, seller, a, mk };
}

export const qtyOf = async (productId: string, shopId: string) =>
  Number((await prisma.stock.findUnique({ where: { productId_shopId: { productId, shopId } } }))?.quantity ?? 0);
