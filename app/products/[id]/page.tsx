import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtMoney, fmtQty, t } from "@/lib/i18n";
import { archiveProductAction, deleteProductAction } from "../actions";

export default async function ProductCard({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; all?: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const p = await prisma.product.findUnique({ where: { id }, include: { category: true, brand: true, unit: true, prices: { include: { shop: true } }, stock: { include: { shop: true } } } });
  if (!p) notFound();
  const admin = u.role === "admin";
  const history = await prisma.stockMovement.findMany({ where: { productId: id }, orderBy: { createdAt: "desc" }, take: sp.all ? 1000 : 100 });
  const users = await prisma.user.findMany({ where: { id: { in: history.map((h) => h.userId).filter(Boolean) as string[] } } });
  const uname = new Map(users.map((x) => [x.id, x.name]));
  const price = (shopId: string) => p.prices.find((x) => x.shopId === shopId);
  return (
    <Shell error={sp.error}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold">{p.name}</h1>{p.isArchived && <span className="rounded bg-slate-200 px-2 text-xs">архив</span>}
        {admin && <div className="ml-auto flex gap-2">
          <Link href={`/products/${p.id}/edit`} className="btn-sec">Изменить</Link>
          <form action={archiveProductAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="archived" value={p.isArchived ? "0" : "1"} /><button className="btn-sec">{p.isArchived ? "Из архива" : "В архив"}</button></form>
          <form action={deleteProductAction}><input type="hidden" name="id" value={p.id} /><button className="btn-sec text-red-700">Удалить</button></form>
        </div>}
      </div>
      <div className="card mb-3 grid gap-2 text-sm sm:grid-cols-3">
        <div>SKU: <b>{p.sku}</b></div><div>Штрихкод: <b>{p.barcode}</b></div><div>Ед.: <b>{p.unit.name}</b></div>
        <div>Категория: <b>{p.category?.name ?? "—"}</b></div><div>Бренд: <b>{p.brand?.name ?? "—"}</b></div><div>Порог: <b>{fmtQty(p.lowStockLimit)}</b></div>
        {p.description && <div className="sm:col-span-3">{p.description}</div>}
      </div>
      <div className="card mb-3 overflow-x-auto p-0"><table className="w-full">
        <thead><tr className="border-b"><th className="th">Магазин</th><th className="th text-right">Остаток</th><th className="th text-right">Цена продажи</th>{admin && <th className="th text-right">Себестоимость</th>}</tr></thead>
        <tbody>{p.stock.map((s) => <tr key={s.shopId} className="border-b last:border-0"><td className="td">{s.shop.name}</td><td className="td text-right">{fmtQty(s.quantity)}</td>
          <td className="td text-right">{price(s.shopId) ? fmtMoney(price(s.shopId)!.retailPrice) : "—"}</td>{admin && <td className="td text-right">{price(s.shopId) ? fmtMoney(price(s.shopId)!.supplyPrice) : "—"}</td>}</tr>)}</tbody></table></div>
      <h2 className="mb-2 font-medium">История движений</h2>
      <div className="card overflow-x-auto p-0"><table className="w-full">
        <thead><tr className="border-b"><th className="th">Когда</th><th className="th">Тип</th><th className="th text-right">Δ</th><th className="th text-right">Остаток</th><th className="th">Кто</th><th className="th">Причина</th></tr></thead>
        <tbody>{history.map((h) => <tr key={h.id} className={`border-b last:border-0 ${h.isArchive ? "text-slate-400" : ""}`}><td className="td">{fmtDate(h.createdAt)}</td><td className="td">{t.movementType[h.type]}</td>
          <td className="td text-right">{Number(h.delta) > 0 ? "+" : ""}{fmtQty(h.delta)}</td><td className="td text-right">{fmtQty(h.quantityAfter)}</td><td className="td">{h.userId ? uname.get(h.userId) : ""}</td><td className="td">{h.reason}</td></tr>)}</tbody></table></div>
      {history.length >= 100 && !sp.all && <Link className="btn-sec mt-3" href={`/products/${p.id}?all=1`}>Показать больше</Link>}
    </Shell>
  );
}
