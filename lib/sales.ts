import { prisma, D, Tx, Prisma } from "./db";
import { AppError, InsufficientStockError } from "./errors";
import { applyMovement, getAllowNegative, lockStock } from "./stock";

export type Discount = { type: "percent" | "amount"; value: Prisma.Decimal.Value } | null;
export type SaleInput = {
  shopId: string;
  user: { id: string; role: "admin" | "seller" };
  items: { productId: string; quantity: Prisma.Decimal.Value; price?: Prisma.Decimal.Value }[];
  discount?: Discount;
  note?: string;
  idempotencyKey?: string;
};

const r2 = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/** Распределяет скидку пропорционально сумме строк; остаток округления уходит в последнюю строку. */
export function distributeDiscount(lineTotals: Prisma.Decimal[], discountTotal: Prisma.Decimal): Prisma.Decimal[] {
  const sum = lineTotals.reduce((a, b) => a.plus(b), D(0));
  if (sum.isZero() || discountTotal.isZero()) return lineTotals.map(() => D(0));
  const out: Prisma.Decimal[] = [];
  let used = D(0);
  lineTotals.forEach((lt, i) => {
    if (i === lineTotals.length - 1) out.push(discountTotal.minus(used));
    else {
      const part = r2(discountTotal.times(lt).div(sum));
      out.push(part);
      used = used.plus(part);
    }
  });
  return out;
}

export function computeDiscount(subtotal: Prisma.Decimal, d: Discount | undefined): Prisma.Decimal {
  if (!d) return D(0);
  const v = D(d.value);
  if (v.isNegative()) throw new AppError("Скидка не может быть отрицательной");
  const amount = d.type === "percent" ? r2(subtotal.times(v).div(100)) : r2(v);
  if (d.type === "percent" && v.gt(100)) throw new AppError("Скидка не может быть больше 100%");
  if (amount.gt(subtotal)) throw new AppError("Скидка больше суммы чека");
  return amount;
}

export async function assertShopAccess(tx: Tx, user: { id: string; role: string }, shopId: string) {
  if (user.role === "admin") return;
  const link = await tx.userShop.findUnique({ where: { userId_shopId: { userId: user.id, shopId } } });
  if (!link) throw new AppError("Нет доступа к магазину", 403);
}

export async function createSale(input: SaleInput) {
  if (input.idempotencyKey) {
    const existing = await prisma.sale.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: { items: true } });
    if (existing) return existing;
  }
  if (!input.items.length) throw new AppError("Корзина пуста");
  try {
    return await prisma.$transaction(async (tx) => {
      await assertShopAccess(tx, input.user, input.shopId);
      const allowNegative = await getAllowNegative(tx);

      // схлопываем дубли и сортируем для единого порядка блокировок
      const merged = new Map<string, { quantity: Prisma.Decimal; price?: Prisma.Decimal.Value }>();
      for (const it of input.items) {
        const q = D(it.quantity);
        if (q.lte(0)) throw new AppError("Количество должно быть больше нуля");
        const prev = merged.get(it.productId);
        merged.set(it.productId, { quantity: (prev?.quantity ?? D(0)).plus(q), price: it.price ?? prev?.price });
      }
      const ids = [...merged.keys()].sort();
      const products = await tx.product.findMany({ where: { id: { in: ids } }, include: { prices: { where: { shopId: input.shopId } } } });
      if (products.length !== ids.length) throw new AppError("Товар не найден", 404);
      const byId = new Map(products.map((p) => [p.id, p]));

      // блокируем остатки и проверяем наличие (Ф-8)
      const shortages: ConstructorParameters<typeof InsufficientStockError>[0] = [];
      for (const id of ids) {
        const p = byId.get(id)!;
        if (p.isArchived) throw new AppError(`Товар в архиве: ${p.name}`);
        const available = await lockStock(tx, id, input.shopId);
        const need = merged.get(id)!.quantity;
        if (!allowNegative && available.lt(need)) {
          shortages.push({ productId: id, name: p.name, requested: need.toString(), available: available.toString() });
        }
      }
      if (shortages.length) throw new InsufficientStockError(shortages);

      const lines = ids.map((id) => {
        const m = merged.get(id)!;
        const base = byId.get(id)!.prices[0]?.retailPrice;
        let price = base ? D(base) : null;
        if (m.price !== undefined && input.user.role === "admin") price = D(m.price);
        if (!price) throw new AppError(`Нет цены у товара ${byId.get(id)!.name}`);
        return { productId: id, quantity: m.quantity, price, gross: r2(price.times(m.quantity)) };
      });
      const subtotal = lines.reduce((a, l) => a.plus(l.gross), D(0));
      const discountTotal = computeDiscount(subtotal, input.discount);
      const parts = distributeDiscount(lines.map((l) => l.gross), discountTotal);

      const sale = await tx.sale.create({
        data: {
          shopId: input.shopId,
          userId: input.user.id,
          subtotal,
          discountTotal,
          total: subtotal.minus(discountTotal),
          note: input.note || null,
          idempotencyKey: input.idempotencyKey ?? null,
          items: {
            create: lines.map((l, i) => ({
              productId: l.productId,
              quantity: l.quantity,
              price: l.price,
              discount: parts[i],
              total: l.gross.minus(parts[i]),
            })),
          },
        },
        include: { items: true },
      });
      for (const l of lines) {
        await applyMovement(tx, {
          productId: l.productId,
          shopId: input.shopId,
          delta: l.quantity.negated(),
          type: "sale",
          reason: `Продажа №${sale.number}`,
          refSaleId: sale.id,
          userId: input.user.id,
          allowNegative,
        });
      }
      return sale;
    });
  } catch (e) {
    // двойной клик: параллельный запрос с тем же ключом успел раньше
    if (input.idempotencyKey && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const existing = await prisma.sale.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: { items: true } });
      if (existing) return existing;
    }
    throw e;
  }
}

/** Отмена продажи целиком (Ф-11), только владелец. */
export async function cancelSale(saleId: string, user: { id: string; role: string }) {
  if (user.role !== "admin") throw new AppError("Только владелец может отменять продажи", 403);
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ status: string }[]>`SELECT status::text FROM sales WHERE id = ${saleId}::uuid FOR UPDATE`;
    if (!locked.length) throw new AppError("Продажа не найдена", 404);
    if (locked[0].status === "cancelled") throw new AppError("Продажа уже отменена", 409);
    const sale = await tx.sale.findUniqueOrThrow({ where: { id: saleId }, include: { items: true } });
    if (sale.source === "billz_import") throw new AppError("Архивные продажи из BILLZ отменять нельзя", 409);
    const items = [...sale.items].sort((a, b) => a.productId.localeCompare(b.productId));
    for (const it of items) {
      await applyMovement(tx, {
        productId: it.productId,
        shopId: sale.shopId,
        delta: it.quantity,
        type: "sale_cancel",
        reason: `Отмена продажи №${sale.number}`,
        refSaleId: sale.id,
        userId: user.id,
      });
    }
    return tx.sale.update({ where: { id: saleId }, data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: user.id } });
  });
}
