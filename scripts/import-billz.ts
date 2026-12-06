/**
 * Перенос данных из BILLZ.
 *
 *   npm run import:billz                       выгрузить из BILLZ в ./billz-dump и загрузить в базу
 *   npm run import:billz -- --fetch-only       только выгрузить (нужен доступ к api-admin.billz.ai)
 *   npm run import:billz -- --from-dump        загрузить в базу ранее сделанную выгрузку
 *   --dump-dir <папка>   где лежит выгрузка (по умолчанию ./billz-dump)
 *   --since 2019-01-01   с какой даты искать историю
 *
 * Нужны DATABASE_URL и BILLZ_SECRET_TOKEN (в .env). Повторный запуск безопасен.
 */
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { BillzClient } from "../lib/billz/client";
import { fetchDump, readDump, saveDump } from "../lib/billz/fetch";
import { loadDump, type LoadReport } from "../lib/billz/load";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string, def: string) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : def; };

async function loadEnv() {
  try {
    for (const line of (await fs.readFile(".env", "utf8")).split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
    }
  } catch { /* .env необязателен */ }
}

function summary(r: LoadReport) {
  const m = r.movements;
  return [
    `Магазины: ${r.shops}, категории: ${r.categories}, единицы: ${r.units}, бренды: ${r.brands}`,
    `Товары: ${r.products} (+ ${r.productsFromHistoryOnly} удалённых в BILLZ, перенесены в архив ради истории), цены: ${r.prices}`,
    `Клиенты: ${r.customers}`,
    `Чеки: ${r.sales} продаж, ${r.returns} возвратов, строк: ${r.saleItems}`,
    `История движений: приходы ${m.receipt}, продажи ${m.sale}, возвраты ${m.sale_return}, списания ${m.write_off}; начальных остатков ${m.initial_import}`,
    `Расхождений истории с остатком BILLZ: ${r.mismatches.length}`,
    ...r.mismatches.map((x) => `  ${x.sku} ${x.name} [${x.shop}]: по истории ${x.history}, в BILLZ ${x.billz}`),
    `Общие штрихкоды у разных товаров: ${r.duplicateBarcodes.map((b) => `${b.barcode} (${b.skus.join(", ")})`).join("; ") || "нет"}`,
    `Пропущено: ${r.skipped.length}`,
    ...r.skipped.map((s) => `  ${s}`),
  ].join("\n");
}

async function main() {
  await loadEnv();
  const dir = path.resolve(opt("--dump-dir", "billz-dump"));
  const log = (s: string) => console.log(`[${new Date().toLocaleTimeString()}] ${s}`);

  let dump;
  if (flag("--from-dump")) {
    dump = await readDump(dir);
    log(`выгрузка от ${dump.fetchedAt} прочитана из ${dir}`);
  } else {
    const client = new BillzClient(process.env.BILLZ_SECRET_TOKEN ?? "", process.env.BILLZ_API_URL || undefined, 550, log);
    dump = await fetchDump(client, { since: new Date(opt("--since", "2019-01-01")), log });
    await saveDump(dir, dump);
    log(`выгрузка сохранена в ${dir}`);
    if (flag("--fetch-only")) return;
  }

  const prisma = new PrismaClient();
  const run = await prisma.importRun.create({ data: {} });
  const lines: string[] = [];
  try {
    const report = await loadDump(prisma, dump, { tz: process.env.BILLZ_TZ || "+04:00", log: (s) => { lines.push(s); log(s); } });
    const text = summary(report);
    console.log(`\n${text}`);
    await fs.writeFile(path.join(dir, "import-report.txt"), text);
    await prisma.importRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), status: "done", stats: report as object, log: lines.join("\n") } });
  } catch (e) {
    await prisma.importRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), status: "failed", log: [...lines, String(e)].join("\n") } });
    throw e;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
