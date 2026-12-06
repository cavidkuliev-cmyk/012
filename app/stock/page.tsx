import Link from "next/link";
import Shell from "@/components/Shell";
import { requireUser, userShops } from "@/lib/auth";
import { stockRows } from "@/lib/stockReport";
import { fmtMoney, fmtQty } from "@/lib/i18n";

export default async function StockPage() {
  const u = await requireUser();
  const admin = u.role === "admin";
  const rows = await stockRows((await userShops(u)).map((s) => s.id));
  const totSupply = rows.reduce((a, r) => a + Number(r.qty) * Number(r.supply), 0);
  const totRetail = rows.reduce((a, r) => a + Number(r.qty) * Number(r.retail), 0);
  return (
    <Shell>
      <div className="mb-3 flex items-center justify-between"><h1 className="text-lg font-semibold">Остатки</h1>{admin && <Link className="btn-sec" href="/api/stock/export">Скачать .xlsx</Link>}</div>
      <div className="card overflow-x-auto p-0"><table className="w-full">
        <thead><tr className="border-b"><th className="th">Товар</th><th className="th">Магазин</th><th className="th text-right">Остаток</th>{admin && <><th className="th text-right">Себестоимость остатка</th></>}<th className="th text-right">Розничная стоимость</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b last:border-0"><td className="td">{r.name}<span className="ml-2 text-xs text-slate-500">{r.sku}</span></td><td className="td">{r.shop}</td><td className="td text-right">{fmtQty(r.qty)}</td>
          {admin && <td className="td text-right">{fmtMoney(Number(r.qty) * Number(r.supply))}</td>}<td className="td text-right">{fmtMoney(Number(r.qty) * Number(r.retail))}</td></tr>)}</tbody>
        <tfoot><tr className="border-t font-medium"><td className="td" colSpan={2}>Итого</td><td className="td text-right">{fmtQty(rows.reduce((a, r) => a + Number(r.qty), 0))}</td>{admin && <td className="td text-right">{fmtMoney(totSupply)}</td>}<td className="td text-right">{fmtMoney(totRetail)}</td></tr></tfoot></table></div>
    </Shell>
  );
}
