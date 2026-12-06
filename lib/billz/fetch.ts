import { promises as fs } from "fs";
import path from "path";
import { BillzClient, dateWindows } from "./client";
import type { BillzDump, BOrder, BTransaction, BImportRow, BWriteOff, BShop } from "./types";

/**
 * Забирает из BILLZ всё, что нужно для переноса: справочники, товары, клиентов,
 * текущие остатки и полную историю (продажи/возвраты, приходы, списания) за всё время.
 */
export async function fetchDump(c: BillzClient, opts: { since: Date; log: (s: string) => void }): Promise<BillzDump> {
  const { log } = opts;
  const shops = await c.all<BShop>("/v1/shop", "shops");
  const shopIds = shops.map((s) => s.id).join(",");
  log(`магазины: ${shops.length}`);

  const products = await c.all<BillzDump["products"][number]>("/v2/products", "products", { include_empty_stocks: true });
  log(`товары: ${products.length}`);
  const categories = await c.all<BillzDump["categories"][number]>("/v2/category", "categories");
  log(`категории (верхний уровень): ${categories.length}`);
  const clients = await c.all<BillzDump["clients"][number]>("/v1/client", "clients");
  log(`клиенты: ${clients.length}`);

  const transactions: BTransaction[] = [];
  const importRows: BImportRow[] = [];
  const writeOffs: BWriteOff[] = [];
  for (const [start_date, end_date] of dateWindows(opts.since, new Date())) {
    const q = { start_date, end_date, shop_ids: shopIds };
    const t = await c.all<BTransaction>("/v1/transaction-report-table", "rows", q);
    const i = await c.all<BImportRow>("/v1/import-report-table", "rows", q);
    const w = await c.all<BWriteOff>("/v1/write-off-report-table", "Items", q);
    transactions.push(...t); importRows.push(...i); writeOffs.push(...w);
    log(`${start_date}…${end_date}: чеков ${t.length}, строк приходов ${i.length}, списаний ${w.length}`);
  }

  const orderIds = [...new Set(transactions.map((t) => t.order_id).filter(Boolean))];
  const orders: BOrder[] = [];
  for (const id of orderIds) {
    orders.push(await c.get<BOrder>(`/v2/order/${id}`));
    if (orders.length % 50 === 0) log(`детали чеков: ${orders.length}/${orderIds.length}`);
  }
  log(`детали чеков: ${orders.length}`);

  return { fetchedAt: new Date().toISOString(), shops, products, categories, clients, transactions, importRows, writeOffs, orders };
}

export async function saveDump(dir: string, d: BillzDump) {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "billz-dump.json"), JSON.stringify(d));
}

export async function readDump(dir: string): Promise<BillzDump> {
  return JSON.parse(await fs.readFile(path.join(dir, "billz-dump.json"), "utf8")) as BillzDump;
}
