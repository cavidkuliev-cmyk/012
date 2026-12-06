import { PrismaClient, Prisma } from "@prisma/client";
import type { BillzDump, BCategory, BOrder } from "./types";

type Movement = {
  ref: string;
  productBillzId: string;
  shopBillzId: string;
  at: Date;
  delta: number;
  type: "receipt" | "sale" | "sale_return" | "write_off";
  reason: string;
  saleBillzId?: string;
};

export type LoadReport = {
  shops: number;
  categories: number;
  units: number;
  brands: number;
  products: number;
  productsFromHistoryOnly: number;
  prices: number;
  customers: number;
  sales: number;
  returns: number;
  saleItems: number;
  movements: { receipt: number; sale: number; sale_return: number; write_off: number; initial_import: number };
  /** Товары, у которых сумма истории не совпала с текущим остатком BILLZ. */
  mismatches: { sku: string; name: string; shop: string; history: number; billz: number }[];
  duplicateBarcodes: { barcode: string; skus: string[] }[];
  skipped: string[];
};

const ORDER_OF: Record<Movement["type"], number> = { receipt: 0, sale_return: 1, sale: 2, write_off: 3 };
const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";
const id = (s: string | null | undefined) => (s && s !== EMPTY_UUID ? s : null);

/** Время в отчётах BILLZ — местное время компании без пояса ("2026-10-11 21:10:57"). */
export function localToUtc(s: string, tz = "+04:00"): Date {
  const d = new Date(`${s.trim().replace(" ", "T")}${tz}`);
  if (Number.isNaN(d.getTime())) throw new Error(`Непонятная дата BILLZ: ${s}`);
  return d;
}

function flattenCategories(list: BCategory[], parent: string | null = null, out: { id: string; name: string; parent: string | null }[] = []) {
  for (const c of list) {
    if (c.deleted_at) continue;
    out.push({ id: c.id, name: c.name, parent: id(c.parent_id) ?? parent });
    if (c.subRows?.length) flattenCategories(c.subRows, c.id, out);
  }
  return out;
}

const currency = (c: string | undefined) => (!c || c === "AZ" ? "AZN" : c);
const isReturnOrder = (o: BOrder) => o.order_type === "RETURN";

/**
 * Переносит выгрузку BILLZ в базу. Повторный запуск безопасен: всё сопоставляется по billz_id / billz_ref,
 * уже перенесённое не дублируется, начальный остаток ставится один раз.
 */
export async function loadDump(prisma: PrismaClient, d: BillzDump, opts: { tz?: string; log?: (s: string) => void } = {}): Promise<LoadReport> {
  const tz = opts.tz ?? "+04:00";
  const log = opts.log ?? (() => {});
  const r: LoadReport = {
    shops: 0, categories: 0, units: 0, brands: 0, products: 0, productsFromHistoryOnly: 0, prices: 0, customers: 0,
    sales: 0, returns: 0, saleItems: 0,
    movements: { receipt: 0, sale: 0, sale_return: 0, write_off: 0, initial_import: 0 },
    mismatches: [], duplicateBarcodes: [], skipped: [],
  };

  // ---------- Магазины ----------
  const shopMap = new Map<string, string>(); // billzId -> id
  const unbound = await prisma.shop.findMany({ where: { billzId: null } });
  for (const s of d.shops.filter((s) => !s.deleted_at)) {
    let row = await prisma.shop.findUnique({ where: { billzId: s.id } });
    if (!row) {
      // Магазин, созданный при установке (seed), привязываем к единственному магазину BILLZ, иначе ищем по имени.
      const adopt = unbound.find((u) => u.name === s.name) ?? (d.shops.length === 1 && unbound.length === 1 ? unbound[0] : undefined);
      row = adopt
        ? await prisma.shop.update({ where: { id: adopt.id }, data: { billzId: s.id, name: s.name, address: s.address || adopt.address } })
        : await prisma.shop.create({ data: { billzId: s.id, name: s.name, address: s.address || null } });
    }
    shopMap.set(s.id, row.id);
    r.shops++;
  }

  // ---------- Категории (дерево, родители раньше детей) ----------
  const catMap = new Map<string, string>();
  for (const c of flattenCategories(d.categories)) {
    const parentId = c.parent ? catMap.get(c.parent) ?? null : null;
    const row = await prisma.category.upsert({ where: { billzId: c.id }, update: { name: c.name, parentId }, create: { billzId: c.id, name: c.name, parentId } });
    catMap.set(c.id, row.id);
    r.categories++;
  }
  // Категории, которые есть у товаров, но не пришли деревом
  for (const p of d.products) for (const c of p.categories ?? []) {
    if (catMap.has(c.id)) continue;
    const row = await prisma.category.upsert({ where: { billzId: c.id }, update: {}, create: { billzId: c.id, name: c.name } });
    catMap.set(c.id, row.id);
    r.categories++;
  }

  // ---------- Единицы и бренды ----------
  const unitMap = new Map<string, string>();
  for (const p of d.products) {
    const u = p.measurement_unit;
    if (!u || unitMap.has(u.id)) continue;
    let row = await prisma.unit.findUnique({ where: { billzId: u.id } });
    if (!row) {
      const same = await prisma.unit.findFirst({ where: { billzId: null, OR: [{ name: u.name }, { shortName: u.short_name }] } });
      row = same
        ? await prisma.unit.update({ where: { id: same.id }, data: { billzId: u.id } })
        : await prisma.unit.create({ data: { billzId: u.id, name: u.name, shortName: u.short_name || u.name } });
    }
    unitMap.set(u.id, row.id);
    r.units++;
  }
  let defaultUnit = await prisma.unit.findFirst({ orderBy: { name: "asc" }, where: { isFractional: false } });
  if (!defaultUnit) defaultUnit = await prisma.unit.create({ data: { name: "Штука", shortName: "шт" } });

  const brandMap = new Map<string, string>();
  for (const p of d.products) {
    if (!p.brand_id || brandMap.has(p.brand_id)) continue;
    const row = await prisma.brand.upsert({ where: { billzId: p.brand_id }, update: { name: p.brand_name }, create: { billzId: p.brand_id, name: p.brand_name || "—" } });
    brandMap.set(p.brand_id, row.id);
    r.brands++;
  }

  // ---------- Товары: артикулы и штрихкоды как есть ----------
  const prodMap = new Map<string, string>();
  const prodInfo = new Map<string, { sku: string; name: string }>();
  for (const p of d.products.filter((p) => !p.parent_id)) await upsertProduct(p);
  for (const p of d.products.filter((p) => p.parent_id)) await upsertProduct(p); // вариации после родителей

  async function upsertProduct(p: BillzDump["products"][number]) {
    const attrs: Record<string, string> = {};
    for (const a of p.product_attributes ?? []) {
      const k = a.attribute_name ?? a.name; const v = a.attribute_value ?? a.value;
      if (k) attrs[k] = v ?? "";
    }
    const data = {
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      description: stripEmptyHtml(p.description),
      categoryId: p.categories?.[0] ? catMap.get(p.categories[0].id) ?? null : null,
      brandId: p.brand_id ? brandMap.get(p.brand_id) ?? null : null,
      unitId: (p.measurement_unit && unitMap.get(p.measurement_unit.id)) || defaultUnit!.id,
      parentId: p.parent_id ? prodMap.get(p.parent_id) ?? null : null,
      isVariative: p.is_variative,
      attributes: attrs,
      imageUrl: p.main_image_url_full || null,
    };
    let row = await prisma.product.findUnique({ where: { billzId: p.id } });
    if (!row) {
      // Товар, заведённый вручную до импорта с тем же артикулом, становится этим товаром BILLZ.
      const bySku = await prisma.product.findUnique({ where: { sku: p.sku } });
      if (bySku && bySku.billzId) {
        r.skipped.push(`Товар ${p.name}: артикул ${p.sku} уже занят другим товаром BILLZ`);
        return;
      }
      row = bySku
        ? await prisma.product.update({ where: { id: bySku.id }, data: { ...data, billzId: p.id } })
        : await prisma.product.create({ data: { ...data, billzId: p.id } });
    } else {
      row = await prisma.product.update({ where: { id: row.id }, data });
    }
    prodMap.set(p.id, row.id);
    prodInfo.set(p.id, { sku: row.sku, name: row.name });
    r.products++;
    for (const sp of p.shop_prices ?? []) {
      const shopId = shopMap.get(sp.shop_id);
      if (!shopId) continue;
      const v = { retailPrice: sp.retail_price ?? 0, supplyPrice: sp.supply_price || p.supply_price || 0, currency: currency(sp.retail_currency) };
      await prisma.shopPrice.upsert({ where: { productId_shopId: { productId: row.id, shopId } }, update: v, create: { productId: row.id, shopId, ...v } });
      r.prices++;
    }
  }

  const byBarcode = new Map<string, string[]>();
  for (const p of d.products) byBarcode.set(p.barcode, [...(byBarcode.get(p.barcode) ?? []), p.sku]);
  r.duplicateBarcodes = [...byBarcode].filter(([, s]) => s.length > 1).map(([barcode, skus]) => ({ barcode, skus }));

  /** Товар, удалённый в BILLZ, но встречающийся в истории: заводим в архиве, чтобы история не потерялась. */
  async function ensureHistoryProduct(billzId: string, hint: { name?: string; sku?: string; barcode?: string }) {
    const known = prodMap.get(billzId);
    if (known) return known;
    const existing = await prisma.product.findUnique({ where: { billzId } });
    if (existing) { prodMap.set(billzId, existing.id); prodInfo.set(billzId, existing); return existing.id; }
    let sku = hint.sku || `BILLZ-${billzId.slice(0, 8)}`;
    if (await prisma.product.findUnique({ where: { sku } })) sku = `${sku}-${billzId.slice(0, 4)}`;
    const row = await prisma.product.create({
      data: { billzId, name: hint.name || `Удалённый товар BILLZ ${billzId.slice(0, 8)}`, sku, barcode: hint.barcode || sku, unitId: defaultUnit!.id, isArchived: true },
    });
    prodMap.set(billzId, row.id);
    prodInfo.set(billzId, row);
    r.productsFromHistoryOnly++;
    return row.id;
  }

  // ---------- Клиенты ----------
  const custMap = new Map<string, string>();
  for (const c of d.clients) {
    const birth = c.birth_date && !c.birth_date.startsWith("0001") ? new Date(c.birth_date.slice(0, 10)) : null;
    const data = {
      firstName: [c.first_name, c.middle_name].filter(Boolean).join(" ") || null,
      lastName: c.last_name || null,
      phones: (c.phone_numbers ?? []).filter(Boolean),
      birthDate: birth && !Number.isNaN(birth.getTime()) ? birth : null,
      balance: c.balance ?? 0,
    };
    const row = await prisma.customer.upsert({ where: { billzId: c.id }, update: data, create: { billzId: c.id, ...data } });
    custMap.set(c.id, row.id);
    r.customers++;
  }

  // ---------- Продажи и возвраты ----------
  const movements: Movement[] = [];
  const saleMap = new Map<string, string>();
  const orders = [...new Map(d.orders.map((o) => [o.id, o])).values()].sort((a, b) => a.sold_at.localeCompare(b.sold_at));
  for (const o of orders) {
    const det = o.order_detail;
    if (o.deleted || !det) { r.skipped.push(`Чек ${o.order_number}: удалён в BILLZ`); continue; }
    const shopId = shopMap.get(det.shop_id);
    if (!shopId) { r.skipped.push(`Чек ${o.order_number}: неизвестный магазин`); continue; }
    const ret = isReturnOrder(o);
    const sign = ret ? -1 : 1;
    const soldAt = new Date(o.sold_at);
    const items: Prisma.SaleItemCreateManySaleInput[] = [];
    let subtotal = 0, discount = 0, total = 0;
    for (const it of det.order_items ?? []) {
      const productId = await ensureHistoryProduct(it.product_id, it.product ?? {});
      const qty = Math.abs(it.measurement_value);
      const itemReturn = ret || !!it.is_returned;
      const s = itemReturn ? -1 : 1;
      const lineTotal = Math.abs(it.total_price);
      const lineDiscount = Math.abs(it.discount_amount ?? 0);
      items.push({ productId, quantity: s * qty, price: it.sale_price || it.price, discount: s * lineDiscount, total: s * lineTotal });
      subtotal += s * (lineTotal + lineDiscount); discount += s * lineDiscount; total += s * lineTotal;
      movements.push({
        ref: `ord:${o.id}:${it.id}`, productBillzId: it.product_id, shopBillzId: det.shop_id, at: soldAt,
        delta: itemReturn ? qty : -qty, type: itemReturn ? "sale_return" : "sale",
        reason: `${itemReturn ? "Возврат" : "Продажа"} BILLZ №${o.order_number}`, saleBillzId: o.id,
      });
    }
    const existing = await prisma.sale.findUnique({ where: { billzId: o.id } });
    if (existing) { saleMap.set(o.id, existing.id); continue; }
    const seller = det.user?.name ? ` · ${det.user.name}` : "";
    const sale = await prisma.sale.create({
      data: {
        billzId: o.id, shopId, customerId: id(o.customer_id) ? custMap.get(o.customer_id) ?? null : null,
        subtotal: round2(subtotal), discountTotal: round2(discount), total: round2(total || sign * Math.abs(det.total_price)),
        source: "billz_import", soldAt,
        note: `${ret ? "Возврат" : "Чек"} BILLZ №${o.order_number}${seller}${det.comment ? ` · ${det.comment}` : ""}`,
        items: { createMany: { data: items } },
      },
    });
    saleMap.set(o.id, sale.id);
    if (ret) r.returns++; else r.sales++;
    r.saleItems += items.length;
  }

  // ---------- Приходы (импорты, в т.ч. правка остатка в карточке) ----------
  const imports = new Map<string, { row: BillzDump["importRows"][number]; qty: number }>();
  for (const row of d.importRows) {
    const key = `${row.import_id}:${row.product_id}`;
    const cur = imports.get(key);
    // Одна пара «приход × товар» приходит в каждом окне дат, где по ней было движение; количество прихода — в одной из них.
    if (!cur) imports.set(key, { row, qty: row.imported_qty || 0 });
    else cur.qty = Math.max(cur.qty, row.imported_qty || 0);
  }
  for (const [key, { row, qty }] of imports) {
    if (qty <= 0) continue;
    await ensureHistoryProduct(row.product_id, { name: row.product_name, sku: row.product_sku, barcode: row.product_barcode });
    const name = row.import_name || `Приход ${row.external_import_id ?? ""}`;
    movements.push({
      ref: `imp:${key}`, productBillzId: row.product_id, shopBillzId: row.shop_id, at: localToUtc(row.date, tz), delta: qty, type: "receipt",
      reason: `BILLZ: ${name}${row.supplier_name ? ` · ${row.supplier_name}` : ""}`,
    });
  }

  // ---------- Списания ----------
  const wos = new Map<string, BillzDump["writeOffs"][number]>();
  for (const w of d.writeOffs) wos.set(`${w.write_off_id}:${w.product_id}`, w);
  for (const [key, w] of wos) {
    await ensureHistoryProduct(w.product_id, { name: w.product_name, sku: w.product_sku, barcode: w.product_barcode });
    const reason = [w.write_off_reason, w.description].filter(Boolean).join(": ") || "Списание";
    movements.push({
      ref: `wo:${key}`, productBillzId: w.product_id, shopBillzId: w.shop_id, at: localToUtc(w.created_at, tz),
      delta: -Math.abs(w.written_off_measurement_value), type: "write_off",
      reason: `BILLZ: ${reason}${w.write_off_external_id ? ` №${w.write_off_external_id}` : ""}${w.created_by_name ? ` · ${w.created_by_name}` : ""}`,
    });
  }

  // ---------- Журнал: вся история как архивные записи с балансом после каждой операции ----------
  movements.sort((a, b) => a.at.getTime() - b.at.getTime() || ORDER_OF[a.type] - ORDER_OF[b.type] || a.ref.localeCompare(b.ref));
  const balance = new Map<string, number>();
  const rows: Prisma.StockMovementCreateManyInput[] = [];
  for (const m of movements) {
    const productId = prodMap.get(m.productBillzId);
    const shopId = shopMap.get(m.shopBillzId);
    if (!productId || !shopId) { r.skipped.push(`Движение ${m.ref}: нет товара или магазина`); continue; }
    const k = `${m.productBillzId}|${m.shopBillzId}`;
    const after = round3((balance.get(k) ?? 0) + m.delta);
    balance.set(k, after);
    rows.push({
      productId, shopId, delta: m.delta, quantityAfter: after, type: m.type, reason: m.reason,
      refSaleId: m.saleBillzId ? saleMap.get(m.saleBillzId) ?? null : null,
      isArchive: true, createdAt: m.at, billzRef: m.ref,
    });
  }
  for (let i = 0; i < rows.length; i += 500) {
    const res = await prisma.stockMovement.createMany({ data: rows.slice(i, i + 500), skipDuplicates: true });
    log(`журнал: записано ${res.count} из ${Math.min(rows.length - i, 500)}`);
  }
  for (const row of rows) r.movements[row.type as keyof LoadReport["movements"]]++;

  // ---------- Текущие остатки: начальный остаток = остаток BILLZ на момент выгрузки ----------
  const fetchedAt = new Date(d.fetchedAt);
  const current = new Map<string, number>();
  for (const p of d.products) for (const sv of p.shop_measurement_values ?? []) current.set(`${p.id}|${sv.shop_id}`, sv.active_measurement_value ?? 0);
  const keys = new Set([...current.keys(), ...balance.keys()]);
  const shopName = new Map(d.shops.map((s) => [s.id, s.name]));
  for (const k of keys) {
    const [pb, sb] = k.split("|");
    const productId = prodMap.get(pb); const shopId = shopMap.get(sb);
    if (!productId || !shopId) continue;
    const billzQty = current.get(k) ?? 0;
    const hist = balance.get(k) ?? 0;
    if (Math.abs(billzQty - hist) > 1e-6) {
      const p = prodInfo.get(pb);
      r.mismatches.push({ sku: p?.sku ?? pb, name: p?.name ?? pb, shop: shopName.get(sb) ?? sb, history: hist, billz: billzQty });
    }
    const ref = `init:${pb}:${sb}`;
    await prisma.$transaction(async (tx) => {
      if (await tx.stockMovement.findUnique({ where: { billzRef: ref } })) return;
      await tx.$executeRaw`INSERT INTO stock (product_id, shop_id, quantity) VALUES (${productId}::uuid, ${shopId}::uuid, 0) ON CONFLICT DO NOTHING`;
      const [{ quantity }] = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
        SELECT quantity FROM stock WHERE product_id = ${productId}::uuid AND shop_id = ${shopId}::uuid FOR UPDATE`;
      const after = new Prisma.Decimal(quantity).plus(billzQty);
      await tx.stock.update({ where: { productId_shopId: { productId, shopId } }, data: { quantity: after } });
      await tx.stockMovement.create({
        data: { productId, shopId, delta: billzQty, quantityAfter: after, type: "initial_import", reason: "Остаток BILLZ на момент переноса", createdAt: fetchedAt, billzRef: ref },
      });
      r.movements.initial_import++;
    });
  }
  return r;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
function stripEmptyHtml(s: string | undefined) {
  if (!s) return null;
  const text = s.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  return text ? s : null;
}
