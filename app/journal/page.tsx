import Shell from "@/components/Shell";
import { prisma, Prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { fmtDate, fmtQty, t } from "@/lib/i18n";

type SP = { q?: string; shop?: string; type?: string; user?: string; from?: string; to?: string; page?: string };
const SIZE = 100;

export default async function Journal({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const where: Prisma.StockMovementWhereInput = {};
  if (sp.q) where.product = { OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { sku: { contains: sp.q, mode: "insensitive" } }, { barcode: sp.q }] };
  if (sp.shop) where.shopId = sp.shop;
  if (sp.type) where.type = sp.type as never;
  if (sp.user) where.userId = sp.user;
  if (sp.from || sp.to) where.createdAt = { ...(sp.from ? { gte: new Date(`${sp.from}T00:00:00+04:00`) } : {}), ...(sp.to ? { lte: new Date(`${sp.to}T23:59:59.999+04:00`) } : {}) };
  const page = Math.max(1, Number(sp.page ?? 1));
  const [rows, total, shops, users] = await Promise.all([
    prisma.stockMovement.findMany({ where, include: { product: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * SIZE, take: SIZE }),
    prisma.stockMovement.count({ where }), prisma.shop.findMany(), prisma.user.findMany(),
  ]);
  const un = new Map(users.map((u) => [u.id, u.name])), sn = new Map(shops.map((s) => [s.id, s.name]));
  const link = (p: number) => `/journal?${new URLSearchParams({ ...(sp as Record<string, string>), page: String(p) })}`;
  return (
    <Shell>
      <h1 className="mb-3 text-lg font-semibold">Журнал движений <span className="text-sm font-normal text-slate-500">({total})</span></h1>
      <form className="card mb-3 grid gap-2 sm:grid-cols-6">
        <input name="q" defaultValue={sp.q} placeholder="Товар" className="inp" />
        <select name="shop" defaultValue={sp.shop ?? ""} className="inp"><option value="">Все магазины</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select name="type" defaultValue={sp.type ?? ""} className="inp"><option value="">Все типы</option>{Object.entries(t.movementType).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="user" defaultValue={sp.user ?? ""} className="inp"><option value="">Все пользователи</option>{users.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <input type="date" name="from" defaultValue={sp.from} className="inp" /><input type="date" name="to" defaultValue={sp.to} className="inp" />
        <button className="btn">Применить</button>
      </form>
      <div className="card overflow-x-auto p-0"><table className="w-full">
        <thead><tr className="border-b"><th className="th">Когда</th><th className="th">Товар</th><th className="th">Магазин</th><th className="th">Тип</th><th className="th text-right">Δ</th><th className="th text-right">После</th><th className="th">Кто</th><th className="th">Причина</th></tr></thead>
        <tbody>{rows.map((h) => <tr key={h.id} className={`border-b last:border-0 ${h.isArchive ? "text-slate-400" : ""}`}><td className="td">{fmtDate(h.createdAt)}</td><td className="td">{h.product.name}</td><td className="td">{sn.get(h.shopId)}</td><td className="td">{t.movementType[h.type]}</td>
          <td className="td text-right">{Number(h.delta) > 0 ? "+" : ""}{fmtQty(h.delta)}</td><td className="td text-right">{fmtQty(h.quantityAfter)}</td><td className="td">{h.userId ? un.get(h.userId) : ""}</td><td className="td">{h.reason}</td></tr>)}</tbody></table></div>
      <div className="mt-3 flex gap-3 text-sm">{page > 1 && <a className="btn-sec" href={link(page - 1)}>←</a>}{page * SIZE < total && <a className="btn-sec" href={link(page + 1)}>→</a>}</div>
    </Shell>
  );
}
