import Shell from "@/components/Shell";
import { prisma, Prisma } from "@/lib/db";
import { requireUser, userShops } from "@/lib/auth";
import { run } from "@/lib/action";
import { cancelSale } from "@/lib/sales";
import { fmtDate, fmtMoney } from "@/lib/i18n";

async function cancel(fd: FormData) {
  "use server";
  await run("/sales", async () => {
    const u = await requireUser();
    await cancelSale(String(fd.get("id")), u);
  });
}

type SP = { from?: string; to?: string; shop?: string; error?: string };
export default async function Sales({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const u = await requireUser();
  const admin = u.role === "admin";
  const shops = await userShops(u);
  const where: Prisma.SaleWhereInput = { shopId: { in: shops.map((s) => s.id) } };
  if (sp.shop) where.shopId = sp.shop;
  if (!admin) {
    // продавец видит свои продажи за сегодня (по Asia/Baku)
    const day = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
    where.userId = u.id;
    where.soldAt = { gte: new Date(`${day}T00:00:00+04:00`) };
  } else if (sp.from || sp.to) {
    where.soldAt = { ...(sp.from ? { gte: new Date(`${sp.from}T00:00:00+04:00`) } : {}), ...(sp.to ? { lte: new Date(`${sp.to}T23:59:59.999+04:00`) } : {}) };
  }
  const [sales, agg, users] = await Promise.all([
    prisma.sale.findMany({ where, orderBy: { soldAt: "desc" }, take: 200, include: { items: { include: { product: true } } } }),
    prisma.sale.aggregate({ where: { ...where, status: "completed" }, _count: true, _sum: { total: true } }),
    prisma.user.findMany(),
  ]);
  const un = new Map(users.map((x) => [x.id, x.name])), sn = new Map(shops.map((x) => [x.id, x.name]));
  return (
    <Shell error={sp.error}>
      <h1 className="mb-3 text-lg font-semibold">{admin ? "Продажи" : "Мои продажи за сегодня"}</h1>
      {admin && <form className="card mb-3 flex flex-wrap gap-2"><input type="date" name="from" defaultValue={sp.from} className="inp w-40" /><input type="date" name="to" defaultValue={sp.to} className="inp w-40" />
        {shops.length > 1 && <select name="shop" defaultValue={sp.shop ?? ""} className="inp w-48"><option value="">Все магазины</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}<button className="btn">Показать</button></form>}
      <p className="mb-2 text-sm">Чеков: <b>{agg._count}</b> · Сумма: <b>{fmtMoney(agg._sum.total ?? 0)}</b></p>
      <div className="card overflow-x-auto p-0"><table className="w-full">
        <thead><tr className="border-b"><th className="th">№</th><th className="th">Дата</th><th className="th">Магазин</th><th className="th">Продавец</th><th className="th">Состав</th><th className="th text-right">Сумма</th><th className="th">Статус</th>{admin && <th className="th"></th>}</tr></thead>
        <tbody>{sales.map((s) => <tr key={s.id} className={`border-b last:border-0 ${s.status === "cancelled" ? "text-slate-400" : ""}`}>
          <td className="td">{s.number}</td><td className="td">{fmtDate(s.soldAt)}</td><td className="td">{sn.get(s.shopId)}</td><td className="td">{s.userId ? un.get(s.userId) : ""}</td>
          <td className="td text-xs">{s.items.map((i) => `${i.product.name} ×${Number(i.quantity)}`).join(", ")}{s.note ? ` · ${s.note}` : ""}</td>
          <td className="td text-right">{fmtMoney(s.total)}</td><td className="td">{s.status === "cancelled" ? "отменена" : s.source === "billz_import" ? "BILLZ" : "проведена"}</td>
          {admin && <td className="td">{s.status === "completed" && s.source === "manual" && <form action={cancel}><input type="hidden" name="id" value={s.id} /><button className="btn-sec">Отменить</button></form>}</td>}</tr>)}</tbody></table></div>
    </Shell>
  );
}
