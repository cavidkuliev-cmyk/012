import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "../lib/db";
import { reset, fixture, qtyOf } from "./helpers";
import { createSale, cancelSale, distributeDiscount, computeDiscount } from "../lib/sales";
import { adjustTo } from "../lib/stock";
import { InsufficientStockError } from "../lib/errors";
import { D } from "../lib/db";

beforeEach(reset);

describe("приход и журнал", () => {
  it("приход 10 → остаток 10, одна запись receipt", async () => {
    const f = await fixture(10);
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(10);
    const m = await prisma.stockMovement.findMany({ where: { productId: f.a.id } });
    expect(m).toHaveLength(1);
    expect(m[0].type).toBe("receipt");
    expect(Number(m[0].quantityAfter)).toBe(10);
  });
  it("журнал нельзя изменить или удалить", async () => {
    const f = await fixture(10);
    await expect(prisma.stockMovement.deleteMany({ where: { productId: f.a.id } })).rejects.toThrow();
    await expect(prisma.stockMovement.updateMany({ where: { productId: f.a.id }, data: { reason: "x" } })).rejects.toThrow();
  });
});

describe("продажа и отмена", () => {
  it("10 банок, продажа 2 → 8; отмена → 10", async () => {
    const f = await fixture(10);
    const sale = await createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 2 }] });
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(8);
    expect(Number(sale.total)).toBe(200);
    await cancelSale(sale.id, f.admin);
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(10);
    await expect(cancelSale(sale.id, f.admin)).rejects.toThrow(/уже отменена/);
  });
  it("продавец не может отменять", async () => {
    const f = await fixture(10);
    const sale = await createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 1 }] });
    await expect(cancelSale(sale.id, f.seller)).rejects.toThrow();
  });
  it("нехватка остатка: вся продажа не проводится, возвращается список строк", async () => {
    const f = await fixture(10);
    const b = await f.mk("B");
    await expect(
      createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 2 }, { productId: b.id, quantity: 1 }] })
    ).rejects.toBeInstanceOf(InsufficientStockError);
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(10);
    expect(await prisma.sale.count()).toBe(0);
  });
  it("две одновременные продажи по 6 при остатке 10: проходит одна", async () => {
    const f = await fixture(10);
    const go = () => createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 6 }] });
    const r = await Promise.allSettled([go(), go()]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.filter((x) => x.status === "rejected")).toHaveLength(1);
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(4);
  });
  it("двойное нажатие с тем же ключом создаёт одну продажу", async () => {
    const f = await fixture(10);
    const go = () => createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 1 }], idempotencyKey: "k1" });
    const [x, y] = await Promise.all([go(), go()]);
    expect(x.id).toBe(y.id);
    expect(await prisma.sale.count()).toBe(1);
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(9);
  });
  it("продавец не может менять цену, владелец может", async () => {
    const f = await fixture(10);
    const s1 = await createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 1, price: 1 }] });
    expect(Number(s1.total)).toBe(100);
    const s2 = await createSale({ shopId: f.shop.id, user: f.admin, items: [{ productId: f.a.id, quantity: 1, price: 80 }] });
    expect(Number(s2.total)).toBe(80);
  });
  it("продавец видит только свои магазины", async () => {
    const f = await fixture(10);
    const other = await prisma.shop.create({ data: { name: "Other" } });
    await expect(createSale({ shopId: other.id, user: f.seller, items: [{ productId: f.a.id, quantity: 1 }] })).rejects.toThrow(/доступа/);
  });
  it("продажа сверх остатка разрешена только при настройке", async () => {
    const f = await fixture(1);
    await prisma.setting.create({ data: { key: "allow_negative_stock", value: "true" } });
    await createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 3 }] });
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(-2);
  });
});

describe("скидка", () => {
  it("проценты и AZN, распределение сходится до копейки", () => {
    expect(computeDiscount(D(200), { type: "percent", value: 15 }).toString()).toBe("30");
    expect(computeDiscount(D(200), { type: "amount", value: 25 }).toString()).toBe("25");
    expect(() => computeDiscount(D(200), { type: "amount", value: 300 })).toThrow();
    const parts = distributeDiscount([D("33.33"), D("33.33"), D("33.34")], D("10"));
    expect(parts.reduce((a, b) => a.plus(b), D(0)).toString()).toBe("10");
  });
  it("скидка пишется в sale_items и sales", async () => {
    const f = await fixture(10);
    const sale = await createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 2 }], discount: { type: "percent", value: 15 } });
    expect(Number(sale.subtotal)).toBe(200);
    expect(Number(sale.discountTotal)).toBe(30);
    expect(Number(sale.total)).toBe(170);
    expect(Number(sale.items[0].discount)).toBe(30);
    expect(Number(sale.items[0].total)).toBe(170);
  });
});

describe("корректировка", () => {
  it("считает delta до факта; брак → write_off; причина обязательна", async () => {
    const f = await fixture(10);
    await prisma.$transaction((tx) => adjustTo(tx, { productId: f.a.id, shopId: f.shop.id, actual: 12, reason: "Пересчёт", userId: f.admin.id }));
    expect(await qtyOf(f.a.id, f.shop.id)).toBe(12);
    await prisma.$transaction((tx) => adjustTo(tx, { productId: f.a.id, shopId: f.shop.id, actual: 11, reason: "Брак", comment: "битая", userId: f.admin.id }));
    const last = await prisma.stockMovement.findFirst({ orderBy: { createdAt: "desc" } });
    expect(last?.type).toBe("write_off");
    expect(Number(last?.delta)).toBe(-1);
    await expect(prisma.$transaction((tx) => adjustTo(tx, { productId: f.a.id, shopId: f.shop.id, actual: 5, reason: " ", userId: f.admin.id }))).rejects.toThrow(/Причина/);
  });
  it("сумма движений равна остатку", async () => {
    const f = await fixture(10);
    await createSale({ shopId: f.shop.id, user: f.seller, items: [{ productId: f.a.id, quantity: 3 }] });
    const agg = await prisma.stockMovement.aggregate({ _sum: { delta: true }, where: { productId: f.a.id } });
    expect(Number(agg._sum.delta)).toBe(await qtyOf(f.a.id, f.shop.id));
  });
});

import { ean13CheckDigit, nextInternalBarcode } from "../lib/barcode";
describe("штрихкоды", () => {
  it("EAN-13: контрольная цифра, следующий после максимального", async () => {
    expect(ean13CheckDigit("200000000098")).toBe("5"); // 2000000000985 из BILLZ
    const f = await fixture(0);
    await prisma.product.update({ where: { id: f.a.id }, data: { barcode: "2000000000985" } });
    expect(await nextInternalBarcode()).toBe("2000000000992");
  });
});
