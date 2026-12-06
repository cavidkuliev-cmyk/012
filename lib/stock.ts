import { D, Tx, Prisma } from "./db";
import { AppError } from "./errors";

export type MovementInput = {
  productId: string;
  shopId: string;
  delta: Prisma.Decimal.Value;
  type: "sale" | "sale_cancel" | "receipt" | "adjustment" | "write_off" | "initial_import";
  reason?: string | null;
  refSaleId?: string | null;
  userId?: string | null;
  allowNegative?: boolean;
  isArchive?: boolean;
};

/** Блокирует строку stock (SELECT ... FOR UPDATE), создавая её при отсутствии. Возвращает текущий остаток. */
export async function lockStock(tx: Tx, productId: string, shopId: string): Promise<Prisma.Decimal> {
  await tx.$executeRaw`INSERT INTO stock (product_id, shop_id, quantity) VALUES (${productId}::uuid, ${shopId}::uuid, 0) ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
    SELECT quantity FROM stock WHERE product_id = ${productId}::uuid AND shop_id = ${shopId}::uuid FOR UPDATE`;
  return D(rows[0].quantity);
}

export async function getAllowNegative(tx: Tx): Promise<boolean> {
  const s = await tx.setting.findUnique({ where: { key: "allow_negative_stock" } });
  return s?.value === "true";
}

/** Единственный способ изменить остаток: запись в журнале + обновление stock в той же транзакции. */
export async function applyMovement(tx: Tx, m: MovementInput) {
  const delta = D(m.delta);
  const current = await lockStock(tx, m.productId, m.shopId);
  const after = current.plus(delta);
  if (!m.isArchive && after.isNegative() && delta.isNegative() && !m.allowNegative) {
    throw new AppError("Остаток не может стать отрицательным", 409);
  }
  if (!m.isArchive) {
    await tx.stock.update({
      where: { productId_shopId: { productId: m.productId, shopId: m.shopId } },
      data: { quantity: after },
    });
  }
  return tx.stockMovement.create({
    data: {
      productId: m.productId,
      shopId: m.shopId,
      delta,
      quantityAfter: after,
      type: m.type,
      reason: m.reason ?? null,
      refSaleId: m.refSaleId ?? null,
      userId: m.userId ?? null,
      isArchive: m.isArchive ?? false,
    },
  });
}

/** Приход (Ф-12). */
export async function receipt(
  tx: Tx,
  p: { shopId: string; userId: string; items: { productId: string; quantity: Prisma.Decimal.Value; supplyPrice?: Prisma.Decimal.Value }[]; reason?: string }
) {
  if (!p.items.length) throw new AppError("Пустой приход");
  const items = [...p.items].sort((a, b) => a.productId.localeCompare(b.productId));
  for (const it of items) {
    if (D(it.quantity).lte(0)) throw new AppError("Количество должно быть больше нуля");
    await applyMovement(tx, { productId: it.productId, shopId: p.shopId, delta: it.quantity, type: "receipt", reason: p.reason ?? "Приход", userId: p.userId });
    if (it.supplyPrice !== undefined) {
      await tx.shopPrice.updateMany({ where: { productId: it.productId, shopId: p.shopId }, data: { supplyPrice: D(it.supplyPrice) } });
    }
  }
}

export const ADJUST_REASONS = ["Пересчёт", "Брак", "Потеря", "Другое"] as const;

/** Корректировка до фактического количества (Ф-13). Отрицательная delta пишется как write_off для брака/потери, иначе adjustment. */
export async function adjustTo(
  tx: Tx,
  p: { productId: string; shopId: string; actual: Prisma.Decimal.Value; reason: string; comment?: string; userId: string }
) {
  if (!p.reason.trim()) throw new AppError("Причина обязательна");
  if (p.reason === "Другое" && !p.comment?.trim()) throw new AppError("Для причины «Другое» нужен комментарий");
  if (D(p.actual).isNegative()) throw new AppError("Фактическое количество не может быть отрицательным");
  const current = await lockStock(tx, p.productId, p.shopId);
  const delta = D(p.actual).minus(current);
  if (delta.isZero()) return null;
  const isWriteOff = delta.isNegative() && (p.reason === "Брак" || p.reason === "Потеря");
  return applyMovement(tx, {
    productId: p.productId,
    shopId: p.shopId,
    delta,
    type: isWriteOff ? "write_off" : "adjustment",
    reason: p.comment ? `${p.reason}: ${p.comment}` : p.reason,
    userId: p.userId,
  });
}
