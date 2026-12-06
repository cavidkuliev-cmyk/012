import Link from "next/link";
import Shell from "@/components/Shell";
import { prisma } from "@/lib/db";
import { requireUser, userShops } from "@/lib/auth";
import { searchProducts, PAGE_SIZE } from "@/lib/products";
import { fmtMoney, fmtQty } from "@/lib/i18n";

type SP = { q?: string; category?: string; brand?: string; shop?: string; stock?: string; low?: string; sort?: string; page?: string; archived?: string; error?: string };

export default async function Products({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const u = await requireUser();
  const shops = await userShops(u);
  const shop = shops.find((s) => s.id === sp.shop) ?? shops[0];
  const [cats, brands] = await Promise.all([prisma.category.findMany({ orderBy: { name: "asc" } }), prisma.brand.findMany({ orderBy: { name: "asc" } })]);
  const page = Math.max(1, Number(sp.page ?? 1));
  const { rows, total } = shop
    ? await searchProducts({ q: sp.q, categoryId: sp.category, brandId: sp.brand, shopId: shop.id, onlyInStock: sp.stock === "1", lowStock: sp.low === "1", sort: sp.sort === "stock" ? "stock" : "name", page, archived: sp.archived === "1" })
    : { rows: [], total: 0 };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (o: Record<string, string | number>) => new URLSearchParams({ ...(sp as Record<string, string>), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) }).toString();
  return (
    <Shell error={sp.error}>
      <div className="mb-3 flex items-center justify-between"><h1 className="text-lg font-semibold">Товары <span className="text-sm font-normal text-slate-500">({total})</span></h1>
        {u.role === "admin" && <Link href="/products/new" className="btn">+ Товар</Link>}</div>
      <form className="card mb-3 grid gap-2 sm:grid-cols-6">
        <input name="q" defaultValue={sp.q} placeholder="Название, артикул или штрихкод" className="inp sm:col-span-2" autoFocus />
        {shops.length > 1 && <select name="shop" defaultValue={shop?.id} className="inp">{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <select name="category" defaultValue={sp.category ?? ""} className="inp"><option value="">Все категории</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select name="brand" defaultValue={sp.brand ?? ""} className="inp"><option value="">Все бренды</option>{brands.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select name="sort" defaultValue={sp.sort ?? "name"} className="inp"><option value="name">По названию</option><option value="stock">По остатку</option></select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="stock" value="1" defaultChecked={sp.stock === "1"} />только с остатком</label>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="low" value="1" defaultChecked={sp.low === "1"} />заканчивается</label>
        {u.role === "admin" && <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={sp.archived === "1"} />архив</label>}
        <button className="btn">Найти</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead><tr className="border-b"><th className="th"></th><th className="th">Название</th><th className="th">SKU</th><th className="th">Штрихкод</th><th className="th">Категория</th><th className="th text-right">Цена</th><th className="th text-right">Остаток</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-b last:border-0 hover:bg-slate-50">
                <td className="td w-12">{p.imageUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.imageUrl} alt="" className="h-9 w-9 rounded object-cover" />}</td>
                <td className="td"><Link href={`/products/${p.id}`} className="font-medium">{p.name}</Link></td>
                <td className="td">{p.sku}</td><td className="td">{p.barcode}</td><td className="td">{p.category?.name}</td>
                <td className="td text-right">{p.prices[0] ? fmtMoney(p.prices[0].retailPrice) : "—"}</td>
                <td className={`td text-right ${Number(p.stock[0]?.quantity ?? 0) <= Number(p.lowStockLimit) ? "text-red-700" : ""}`}>{fmtQty(p.stock[0]?.quantity ?? 0)} {p.unit.shortName}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="td text-center text-slate-500">Ничего не найдено</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3 text-sm">
        {page > 1 && <Link className="btn-sec" href={`/products?${qs({ page: page - 1 })}`}>←</Link>}
        <span>Стр. {page} из {pages}</span>
        {page < pages && <Link className="btn-sec" href={`/products?${qs({ page: page + 1 })}`}>→</Link>}
      </div>
    </Shell>
  );
}
