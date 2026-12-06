import Link from "next/link";
import Shell from "@/components/Shell";
import { prisma } from "@/lib/db";
import { requireUser, userShops } from "@/lib/auth";
import { fmtMoney, fmtQty } from "@/lib/i18n";

export default async function Home() {
  const u = await requireUser();
  const shops = await userShops(u);
  const low = u.role === "admin" && shops.length
    ? await prisma.$queryRaw<{ id: string; name: string; qty: string; shop: string }[]>`
        SELECT p.id, p.name, COALESCE(s.quantity,0)::text AS qty, sh.name AS shop FROM products p
        CROSS JOIN shops sh LEFT JOIN stock s ON s.product_id = p.id AND s.shop_id = sh.id
        WHERE p.is_archived = false AND sh.is_active AND COALESCE(s.quantity,0) <= p.low_stock_limit AND EXISTS (SELECT 1 FROM stock x WHERE x.product_id = p.id)
        ORDER BY s.quantity ASC NULLS FIRST, p.name LIMIT 30` : [];
  const day = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const today = await prisma.sale.aggregate({ where: { status: "completed", soldAt: { gte: new Date(`${day}T00:00:00+04:00`) }, ...(u.role === "admin" ? {} : { userId: u.id }) }, _count: true, _sum: { total: true } });
  return (
    <Shell>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Link href="/sell" className="btn py-6 text-base">Новая продажа</Link>
        <div className="card">Сегодня чеков: <b>{today._count}</b><br />Сумма: <b>{fmtMoney(today._sum.total ?? 0)}</b></div>
      </div>
      {u.role === "admin" && <section className="card"><h2 className="mb-2 font-medium">Заканчивается</h2>
        {low.length ? <ul className="space-y-1 text-sm">{low.map((p) => <li key={p.id + p.shop} className="flex justify-between"><Link href={`/products/${p.id}`}>{p.name}</Link><span className="text-red-700">{fmtQty(p.qty)}</span></li>)}</ul> : <p className="text-sm text-slate-500">Всё в порядке</p>}</section>}
    </Shell>
  );
}
