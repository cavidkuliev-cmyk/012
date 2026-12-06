// Telegram-бот: остаток товара и продажа со скидкой.
// Продажа идёт через ту же функцию createSale, что и касса в программе: та же проверка остатка,
// та же скидка и те же записи в журнале движений.
import { randomUUID } from "crypto";
import { prisma, D } from "../lib/db";
import { createSale, computeDiscount, Discount } from "../lib/sales";
import { searchProducts } from "../lib/products";
import { getAllowNegative } from "../lib/stock";
import { AppError, InsufficientStockError } from "../lib/errors";
import { Telegram, TgCallback, TgMessage, Keyboard } from "./telegram";
import { parseAllowedIds, parseQty, parseDiscount, describeDiscount, esc, fmtMoney, fmtQty } from "./logic";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim();
const ALLOWED = parseAllowedIds(process.env.TELEGRAM_ALLOWED_IDS);
const tg = new Telegram(TOKEN ?? "");

type SaleDraft = { productId: string; shopId: string; name: string; unit: string; fractional: boolean; price: string; stock: string; qty?: string; discount?: Discount; key?: string };
type State = { step: "idle" } | ({ step: "qty" | "discount" | "confirm" } & SaleDraft);
const states = new Map<number, State>();
const done = new Map<string, number>(); // ключ продажи → номер, чтобы повторное нажатие не пробивало второй раз

const HELP =
  "Напишите название, артикул или штрихкод товара — покажу остаток.\n" +
  "В карточке товара есть кнопка <b>Продать</b>: выберите количество и скидку, затем подтвердите.\n\n" +
  "Скидку можно написать так: <code>10%</code> — процент, <code>5</code> — сумма в манатах, <code>0</code> — без скидки.\n" +
  "/cancel — отменить начатую продажу.";

const activeShops = () => prisma.shop.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });

/** Пользователь программы, от имени которого бот пробивает продажи: владелец из ADMIN_PHONE. */
async function botUser() {
  const phone = (process.env.ADMIN_PHONE ?? "").replace(/[^\d+]/g, "");
  const u =
    (phone && (await prisma.user.findFirst({ where: { phone, isActive: true, role: "admin" } }))) ||
    (await prisma.user.findFirst({ where: { isActive: true, role: "admin" }, orderBy: { createdAt: "asc" } }));
  if (!u) throw new AppError("В программе нет активного владельца");
  return u;
}

async function search(chatId: number, q: string) {
  const shops = await activeShops();
  if (!shops.length) return tg.send(chatId, "В программе нет активных магазинов.");
  const { rows, total } = await searchProducts({ q, shopId: shops[0].id });
  const exact = rows.filter((p) => p.barcode === q || p.sku.toLowerCase() === q.toLowerCase());
  const found = exact.length ? exact : rows;
  if (!found.length) {
    // штрихкод может быть дополнительным — searchProducts его тоже ищет, так что здесь точно ничего нет
    return tg.send(chatId, `Ничего не нашёл по запросу «${esc(q)}».`);
  }
  if (found.length === 1) return card(chatId, found[0].id);
  const list = found.slice(0, 10);
  const kb: Keyboard = list.map((p) => [{ text: `${p.name} — ${fmtQty(p.stock[0]?.quantity ?? 0)} ${p.unit.shortName}`.slice(0, 60), callback_data: `p:${p.id}` }]);
  const more = (exact.length ? exact.length : total) > list.length ? `\nПоказаны первые ${list.length} из ${exact.length || total}, уточните запрос.` : "";
  return tg.send(chatId, `Нашёл несколько товаров, выберите:${more}`, kb);
}

async function card(chatId: number, productId: string) {
  const shops = await activeShops();
  const p = await prisma.product.findUnique({
    where: { id: productId },
    include: { unit: true, category: true, extraBarcodes: true, stock: true, prices: true },
  });
  if (!p) return tg.send(chatId, "Товар не найден.");
  const barcodes = [p.barcode, ...p.extraBarcodes.map((b) => b.barcode)].filter(Boolean);
  const lines = [`<b>${esc(p.name)}</b>`, `Артикул: <code>${esc(p.sku)}</code>`];
  if (barcodes.length) lines.push(`Штрихкод: <code>${esc(barcodes.join(", "))}</code>`);
  if (p.category) lines.push(`Категория: ${esc(p.category.name)}`);
  if (p.isArchived) lines.push("⚠️ Товар в архиве");
  for (const s of shops) {
    const qty = p.stock.find((x) => x.shopId === s.id)?.quantity ?? 0;
    const price = p.prices.find((x) => x.shopId === s.id)?.retailPrice;
    const low = D(qty).lte(p.lowStockLimit) ? " ⚠️ заканчивается" : "";
    const where = shops.length > 1 ? `${esc(s.name)}: ` : "";
    lines.push(`${where}Остаток: <b>${fmtQty(qty)} ${esc(p.unit.shortName)}</b>${low}`);
    lines.push(`${where}Цена: ${price ? fmtMoney(price) : "не задана"}`);
  }
  const kb: Keyboard = p.isArchived ? [] : [[{ text: "🛒 Продать", callback_data: `s:${p.id}` }, { text: "📋 Движения", callback_data: `h:${p.id}` }]];
  return tg.send(chatId, lines.join("\n"), kb.length ? kb : undefined);
}

async function history(chatId: number, productId: string) {
  const p = await prisma.product.findUnique({ where: { id: productId }, include: { unit: true } });
  if (!p) return tg.send(chatId, "Товар не найден.");
  const rows = await prisma.stockMovement.findMany({ where: { productId }, orderBy: { createdAt: "desc" }, take: 10 });
  if (!rows.length) return tg.send(chatId, `По товару «${esc(p.name)}» движений нет.`);
  const { t } = await import("../lib/i18n");
  const text = rows
    .map((m) => {
      const when = m.createdAt.toLocaleString("ru-RU", { timeZone: "Asia/Baku", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
      const sign = Number(m.delta) > 0 ? "+" : "";
      return `${when} ${t.movementType[m.type] ?? m.type} ${sign}${fmtQty(m.delta)} → ${fmtQty(m.quantityAfter)}${m.reason ? ` (${esc(m.reason)})` : ""}`;
    })
    .join("\n");
  return tg.send(chatId, `<b>${esc(p.name)}</b>, последние движения:\n${text}`);
}

async function startSale(chatId: number, productId: string, shopIdx?: number) {
  const shops = await activeShops();
  if (shops.length > 1 && shopIdx === undefined) {
    return tg.send(chatId, "Из какого магазина продаём?", shops.map((s, i) => [{ text: s.name, callback_data: `ss:${i}:${productId}` }]));
  }
  const shop = shops[shopIdx ?? 0];
  if (!shop) return tg.send(chatId, "Магазин не найден.");
  const p = await prisma.product.findUnique({
    where: { id: productId },
    include: { unit: true, prices: { where: { shopId: shop.id } }, stock: { where: { shopId: shop.id } } },
  });
  if (!p) return tg.send(chatId, "Товар не найден.");
  if (p.isArchived) return tg.send(chatId, "Товар в архиве, продать нельзя.");
  const price = p.prices[0]?.retailPrice;
  if (!price) return tg.send(chatId, `У товара «${esc(p.name)}» нет цены — задайте её в программе.`);
  const stock = p.stock[0]?.quantity ?? D(0);
  states.set(chatId, { step: "qty", productId, shopId: shop.id, name: p.name, unit: p.unit.shortName, fractional: p.unit.isFractional, price: price.toString(), stock: stock.toString() });
  const quick = ["1", "2", "3", "5"].map((q) => ({ text: q, callback_data: `q:${q}` }));
  return tg.send(
    chatId,
    `Продажа: <b>${esc(p.name)}</b>\nЦена ${fmtMoney(price)}, в наличии ${fmtQty(stock)} ${esc(p.unit.shortName)}.\n\nСколько продаём? Нажмите или напишите число.`,
    [quick, [{ text: "Отмена", callback_data: "x" }]]
  );
}

async function setQty(chatId: number, text: string) {
  const st = states.get(chatId);
  if (!st || st.step !== "qty") return;
  const qty = parseQty(text, st.fractional);
  if (!qty) return tg.send(chatId, st.fractional ? "Напишите количество числом, например 1 или 0,5." : "Напишите целое количество, например 1 или 2.");
  const allowNegative = await getAllowNegative(prisma);
  if (!allowNegative && D(qty).gt(st.stock)) {
    return tg.send(chatId, `В наличии только ${fmtQty(st.stock)} ${esc(st.unit)}. Напишите количество поменьше или /cancel.`);
  }
  states.set(chatId, { ...st, step: "discount", qty });
  const quick = ["5%", "10%", "15%", "20%"].map((d) => ({ text: d, callback_data: `d:${d}` }));
  return tg.send(chatId, `Количество: ${fmtQty(qty)} ${esc(st.unit)}.\n\nСкидка? Нажмите кнопку или напишите: <code>10%</code> — процент, <code>5</code> — сумма в манатах.`, [
    [{ text: "Без скидки", callback_data: "d:0" }],
    quick,
    [{ text: "Отмена", callback_data: "x" }],
  ]);
}

async function setDiscount(chatId: number, text: string) {
  const st = states.get(chatId);
  if (!st || st.step !== "discount" || !st.qty) return;
  const discount = parseDiscount(text);
  if (discount === undefined) return tg.send(chatId, "Не понял скидку. Пример: <code>10%</code>, <code>5</code> или <code>0</code>.");
  const subtotal = D(st.price).times(st.qty).toDecimalPlaces(2);
  let disc;
  try {
    disc = computeDiscount(subtotal, discount);
  } catch (e) {
    if (e instanceof AppError) return tg.send(chatId, `${esc(e.message)}. Напишите другую скидку.`);
    throw e;
  }
  const key = `tg-${randomUUID()}`;
  states.set(chatId, { ...st, step: "confirm", discount, key });
  const lines = [
    `<b>Проверьте продажу</b>`,
    `${esc(st.name)}`,
    `${fmtQty(st.qty)} ${esc(st.unit)} × ${fmtMoney(st.price)} = ${fmtMoney(subtotal)}`,
    `Скидка: ${describeDiscount(discount)}${disc.isZero() ? "" : ` (−${fmtMoney(disc)})`}`,
    `<b>Итого: ${fmtMoney(subtotal.minus(disc))}</b>`,
  ];
  return tg.send(chatId, lines.join("\n"), [[{ text: "✅ Пробить", callback_data: `ok:${key}` }, { text: "Отмена", callback_data: "x" }]]);
}

async function confirm(chatId: number, key: string) {
  if (done.has(key)) return tg.send(chatId, `Эта продажа уже пробита (№${done.get(key)}).`);
  const st = states.get(chatId);
  if (!st || st.step !== "confirm" || st.key !== key || !st.qty) return tg.send(chatId, "Эта продажа устарела. Найдите товар и начните заново.");
  const user = await botUser();
  try {
    const sale = await createSale({
      shopId: st.shopId,
      user: { id: user.id, role: user.role },
      items: [{ productId: st.productId, quantity: st.qty }],
      discount: st.discount ?? null,
      note: "Telegram",
      idempotencyKey: key,
    });
    done.set(key, sale.number);
    states.set(chatId, { step: "idle" });
    const left = await prisma.stock.findUnique({ where: { productId_shopId: { productId: st.productId, shopId: st.shopId } } });
    const disc = D(sale.discountTotal);
    return tg.send(
      chatId,
      `✅ Продажа №${sale.number} пробита.\n${esc(st.name)}: ${fmtQty(st.qty)} ${esc(st.unit)}\n` +
        `Сумма ${fmtMoney(sale.subtotal)}${disc.isZero() ? "" : `, скидка ${fmtMoney(disc)}`}, итого <b>${fmtMoney(sale.total)}</b>.\n` +
        `Остаток теперь: <b>${fmtQty(left?.quantity ?? 0)} ${esc(st.unit)}</b>.`
    );
  } catch (e) {
    states.set(chatId, { step: "idle" });
    if (e instanceof InsufficientStockError) {
      const l = e.lines[0];
      return tg.send(chatId, `Не хватает остатка: в наличии ${fmtQty(l.available)}, нужно ${fmtQty(l.requested)}. Продажа не пробита.`);
    }
    if (e instanceof AppError) return tg.send(chatId, `Продажа не пробита: ${esc(e.message)}`);
    throw e;
  }
}

async function onMessage(m: TgMessage) {
  const chatId = m.chat.id;
  const text = m.text?.trim();
  if (!text) return tg.send(chatId, "Пришлите название, артикул или штрихкод текстом.");
  if (text === "/start" || text === "/help") return tg.send(chatId, HELP);
  if (text === "/cancel") {
    states.set(chatId, { step: "idle" });
    return tg.send(chatId, "Отменено.");
  }
  const st = states.get(chatId);
  if (st?.step === "qty") return setQty(chatId, text);
  if (st?.step === "discount") return setDiscount(chatId, text);
  if (st?.step === "confirm") states.set(chatId, { step: "idle" }); // начали новый поиск — черновик продажи сбрасываем
  return search(chatId, text);
}

async function onCallback(c: TgCallback) {
  const chatId = c.message?.chat.id;
  const data = c.data ?? "";
  await tg.answer(c.id);
  if (!chatId || !c.message) return;
  const [cmd, a, b] = data.split(":");
  if (cmd === "p") return card(chatId, a);
  if (cmd === "h") return history(chatId, a);
  if (cmd === "s") return startSale(chatId, a);
  if (cmd === "ss") return startSale(chatId, b, Number(a));
  if (cmd === "q") { await tg.dropButtons(chatId, c.message.message_id); return setQty(chatId, a); }
  if (cmd === "d") { await tg.dropButtons(chatId, c.message.message_id); return setDiscount(chatId, a); }
  if (cmd === "ok") { await tg.dropButtons(chatId, c.message.message_id); return confirm(chatId, data.slice(3)); }
  if (cmd === "x") {
    await tg.dropButtons(chatId, c.message.message_id);
    states.set(chatId, { step: "idle" });
    return tg.send(chatId, "Отменено.");
  }
}

async function handle(u: { message?: TgMessage; callback_query?: TgCallback }) {
  const from = u.message?.from ?? u.callback_query?.from;
  const chatId = u.message?.chat.id ?? u.callback_query?.message?.chat.id;
  if (!from || !chatId) return;
  if (!ALLOWED.has(from.id)) {
    console.log(`Отказ в доступе: Telegram ID ${from.id} (@${from.username ?? "-"})`);
    if (u.callback_query) await tg.answer(u.callback_query.id, "Нет доступа");
    return tg.send(chatId, `Нет доступа. Ваш Telegram ID: <code>${from.id}</code>`);
  }
  try {
    if (u.message) await onMessage(u.message);
    else if (u.callback_query) await onCallback(u.callback_query);
  } catch (e) {
    console.error(e);
    await tg.send(chatId, "Что-то пошло не так, попробуйте ещё раз.").catch(() => {});
  }
}

async function main() {
  if (!TOKEN) {
    console.log("TELEGRAM_BOT_TOKEN не задан — бот выключен.");
    setInterval(() => {}, 1 << 30); // не выходим, чтобы Docker не перезапускал контейнер по кругу
    return;
  }
  if (!ALLOWED.size) console.log("TELEGRAM_ALLOWED_IDS пуст — бот будет только сообщать людям их Telegram ID.");
  const me = await tg.call<{ username: string }>("getMe");
  console.log(`Бот @${me.username} запущен, разрешённые ID: ${[...ALLOWED].join(", ") || "нет"}`);
  let offset = 0;
  let stop = false;
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stop = true; prisma.$disconnect().finally(() => process.exit(0)); });
  while (!stop) {
    try {
      const updates = await tg.getUpdates(offset);
      for (const u of updates) {
        offset = u.update_id + 1;
        await handle(u);
      }
    } catch (e) {
      console.error(String(e));
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

main();
