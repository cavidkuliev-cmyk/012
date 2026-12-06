import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "../lib/db";
import { loadDump, localToUtc } from "../lib/billz/load";
import { dateWindows } from "../lib/billz/client";
import type { BillzDump, BProduct } from "../lib/billz/types";
import { reset, qtyOf } from "./helpers";

const SHOP = "0492e240-b53c-4ff5-a983-86d294a0e312";
const P1 = "11111111-1111-1111-1111-111111111111";
const P2 = "22222222-2222-2222-2222-222222222222";
const GONE = "99999999-9999-9999-9999-999999999999";
const CUST = "c0000000-0000-0000-0000-000000000001";

const product = (id: string, sku: string, barcode: string, stock: number, cat?: string): BProduct => ({
  id, parent_id: "", name: `Товар ${sku}`, sku, barcode, description: "", is_variative: false, brand_id: "", brand_name: "",
  categories: cat ? [{ id: cat, name: "Протеин", parent_id: "cat-root" }] : [],
  measurement_unit: { id: "u1", name: "Штука", short_name: "шт" },
  shop_measurement_values: [{ shop_id: SHOP, active_measurement_value: stock }],
  shop_prices: [{ shop_id: SHOP, retail_price: 60, retail_currency: "AZ", supply_price: 40 }],
});

const order = (oid: string, type: string, soldAt: string, items: { id: string; product_id: string; qty: number; price: number; name?: string }[], customer = "") => ({
  id: oid, order_number: oid.slice(-4), order_type: type, deleted: false, customer_id: customer, sold_at: soldAt,
  order_detail: {
    shop_id: SHOP, total_price: items.reduce((s, i) => s + i.qty * i.price, 0), user: { id: "u", name: "Кассир" },
    order_items: items.map((i) => ({ id: i.id, product_id: i.product_id, measurement_value: i.qty, price: i.price, sale_price: i.price, total_price: i.qty * i.price, product: i.name ? { name: i.name, sku: "OLD-1", barcode: "4600000000001" } : null })),
  },
});

function dump(): BillzDump {
  return {
    fetchedAt: "2026-12-06T10:00:00Z",
    shops: [{ id: SHOP, name: "Store javid" }],
    categories: [{ id: "cat-root", name: "Спортпит", parent_id: "", subRows: [{ id: "cat-child", name: "Протеин", parent_id: "cat-root" }] }],
    // P1: пришло 10, продано 3, возврат 1, списано 2 → 6. P2: тот же штрихкод, пришло 1 и в BILLZ 5 (расхождение).
    products: [product(P1, "ZTN-1", "2000000001302", 6, "cat-child"), product(P2, "ZTN-2", "2000000001302", 5)],
    clients: [{ id: CUST, first_name: "Али", last_name: "Мамедов", phone_numbers: ["+994501112233"], birth_date: "1990-05-01T00:00:00Z", balance: 3 }],
    transactions: [],
    importRows: [
      { date: "2026-01-10 10:00:00", import_id: 1, import_name: "Product Import 1", shop_id: SHOP, product_id: P1, imported_qty: 10 },
      // та же пара пришла и в другом окне дат, но уже без количества прихода
      { date: "2026-01-10 10:00:00", import_id: 1, import_name: "Product Import 1", shop_id: SHOP, product_id: P1, imported_qty: 0 },
      { date: "2026-01-11 10:00:00", import_id: 2, import_name: "Add stock import - 2", shop_id: SHOP, product_id: P2, imported_qty: 1 },
    ],
    writeOffs: [
      { write_off_id: "w1", write_off_external_id: "1000237", write_off_reason: "Списание с каталога", created_at: "2026-03-01 12:00:00", created_by_name: "Protein Az", shop_id: SHOP, product_id: P1, written_off_measurement_value: 2 },
    ],
    orders: [
      order("o-0001", "SALE", "2026-02-01T08:00:00Z", [{ id: "i1", product_id: P1, qty: 3, price: 60 }, { id: "i2", product_id: GONE, qty: 1, price: 40, name: "Старый товар" }], CUST),
      order("o-0002", "RETURN", "2026-02-02T08:00:00Z", [{ id: "i3", product_id: P1, qty: 1, price: 60 }]),
    ],
  };
}

describe("импорт из BILLZ", () => {
  beforeEach(reset);

  it("переносит справочники, товары как есть, клиентов, чеки и всю историю движений", async () => {
    await prisma.shop.create({ data: { name: "Магазин" } }); // магазин из seed
    const r = await loadDump(prisma, dump());

    const shops = await prisma.shop.findMany();
    expect(shops).toHaveLength(1);
    expect(shops[0]).toMatchObject({ name: "Store javid", billzId: SHOP });

    const child = await prisma.category.findUnique({ where: { billzId: "cat-child" }, include: { parent: true } });
    expect(child?.parent?.name).toBe("Спортпит");

    const p1 = await prisma.product.findUniqueOrThrow({ where: { billzId: P1 }, include: { prices: true, category: true } });
    expect(p1).toMatchObject({ sku: "ZTN-1", barcode: "2000000001302" });
    expect(p1.category?.name).toBe("Протеин");
    expect(Number(p1.prices[0].retailPrice)).toBe(60);
    expect(p1.prices[0].currency).toBe("AZN");
    const p2 = await prisma.product.findUniqueOrThrow({ where: { billzId: P2 } });
    expect(p2.barcode).toBe("2000000001302"); // общий штрихкод сохранён
    expect(r.duplicateBarcodes).toEqual([{ barcode: "2000000001302", skus: ["ZTN-1", "ZTN-2"] }]);

    const gone = await prisma.product.findUniqueOrThrow({ where: { billzId: GONE } });
    expect(gone).toMatchObject({ name: "Старый товар", isArchived: true });

    const cust = await prisma.customer.findUniqueOrThrow({ where: { billzId: CUST } });
    expect(cust.phones).toEqual(["+994501112233"]);

    const sale = await prisma.sale.findUniqueOrThrow({ where: { billzId: "o-0001" }, include: { items: true } });
    expect(sale).toMatchObject({ source: "billz_import", customerId: cust.id });
    expect(Number(sale.total)).toBe(220);
    expect(sale.items).toHaveLength(2);
    const ret = await prisma.sale.findUniqueOrThrow({ where: { billzId: "o-0002" } });
    expect(Number(ret.total)).toBe(-60);

    // история P1 по времени, с остатком после каждой операции
    const hist = await prisma.stockMovement.findMany({ where: { productId: p1.id }, orderBy: [{ createdAt: "asc" }] });
    expect(hist.map((h) => [h.type, Number(h.delta), Number(h.quantityAfter), h.isArchive])).toEqual([
      ["receipt", 10, 10, true],
      ["sale", -3, 7, true],
      ["sale_return", 1, 8, true],
      ["write_off", -2, 6, true],
      ["initial_import", 6, 6, false],
    ]);
    expect(hist[0].createdAt.toISOString()).toBe("2026-01-10T06:00:00.000Z"); // местное время Баку → UTC
    expect(hist[1].refSaleId).toBe(sale.id);

    expect(await qtyOf(p1.id, shops[0].id)).toBe(6);
    expect(await qtyOf(p2.id, shops[0].id)).toBe(5);
    expect(r.mismatches).toEqual([
      { sku: "ZTN-2", name: "Товар ZTN-2", shop: "Store javid", history: 1, billz: 5 },
      // удалённый товар продан без прихода в истории
      { sku: "OLD-1", name: "Старый товар", shop: "Store javid", history: -1, billz: 0 },
    ]);
    expect(r.movements).toMatchObject({ receipt: 2, sale: 2, sale_return: 1, write_off: 1 });
  });

  it("повторный запуск ничего не дублирует и не меняет остатки", async () => {
    await loadDump(prisma, dump());
    const before = { m: await prisma.stockMovement.count(), s: await prisma.sale.count(), p: await prisma.product.count(), c: await prisma.customer.count() };
    await loadDump(prisma, dump());
    expect({ m: await prisma.stockMovement.count(), s: await prisma.sale.count(), p: await prisma.product.count(), c: await prisma.customer.count() }).toEqual(before);
    const p1 = await prisma.product.findUniqueOrThrow({ where: { billzId: P1 } });
    const shop = await prisma.shop.findUniqueOrThrow({ where: { billzId: SHOP } });
    expect(await qtyOf(p1.id, shop.id)).toBe(6);
  });

  it("окна дат не длиннее 365 дней и покрывают весь период", () => {
    const w = dateWindows(new Date("2024-01-01"), new Date("2026-12-06"));
    expect(w[0]).toEqual(["2025-12-07", "2026-12-06"]);
    expect(w.at(-1)![0]).toBe("2024-01-01");
    for (const [a, b] of w) expect((Date.parse(b) - Date.parse(a)) / 86_400_000).toBeLessThanOrEqual(364);
  });

  it("время BILLZ считается местным (+04:00)", () => {
    expect(localToUtc("2025-12-30 11:52:55").toISOString()).toBe("2025-12-30T07:52:55.000Z");
  });
});
