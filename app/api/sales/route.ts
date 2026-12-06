import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { createSale } from "@/lib/sales";
import { AppError, InsufficientStockError } from "@/lib/errors";
import { prisma } from "@/lib/db";

const body = z.object({
  shopId: z.string().uuid(),
  items: z.array(z.object({ productId: z.string().uuid(), quantity: z.string().regex(/^\d+(\.\d{1,3})?$/), price: z.string().regex(/^\d+(\.\d{1,2})?$/).optional() })).min(1),
  discount: z.object({ type: z.enum(["percent", "amount"]), value: z.string().regex(/^\d+(\.\d{1,2})?$/) }).nullable().optional(),
  note: z.string().max(500).optional(),
  idempotencyKey: z.string().min(8).max(100),
});

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "Нужно войти" }, { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Неверные данные" }, { status: 400 });
  try {
    const sale = await createSale({ ...parsed.data, user: { id: u.id, role: u.role } });
    const stock = await prisma.stock.findMany({ where: { shopId: sale.shopId, productId: { in: sale.items.map((i) => i.productId) } } });
    return NextResponse.json({ id: sale.id, number: sale.number, total: sale.total.toString(), stock: stock.map((s) => ({ productId: s.productId, quantity: s.quantity.toString() })) });
  } catch (e) {
    if (e instanceof InsufficientStockError) return NextResponse.json({ error: e.message, lines: e.lines }, { status: 409 });
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
