"use client";
import { useState } from "react";
import ProductPicker, { Found } from "./ProductPicker";

export default function ReceiptForm({ shops, action }: { shops: { id: string; name: string }[]; action: (fd: FormData) => Promise<void> }) {
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const [rows, setRows] = useState<(Found & { qty: string; supplyNew: string })[]>([]);
  const add = (p: Found) => setRows((r) => (r.some((x) => x.id === p.id) ? r : [...r, { ...p, qty: "1", supplyNew: "" }]));
  const upd = (i: number, k: "qty" | "supplyNew", v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="shopId" value={shopId} />
      <input type="hidden" name="items" value={JSON.stringify(rows.map((r) => ({ productId: r.id, quantity: r.qty.replace(",", "."), supplyPrice: r.supplyNew ? r.supplyNew.replace(",", ".") : undefined })))} />
      {shops.length > 1 && <select value={shopId} onChange={(e) => { setShopId(e.target.value); setRows([]); }} className="inp max-w-xs">{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      <ProductPicker shopId={shopId} onPick={add} autoFocus />
      <div className="card overflow-x-auto p-0"><table className="w-full">
        <thead><tr className="border-b"><th className="th">Товар</th><th className="th">Сейчас</th><th className="th">Количество</th><th className="th">Новая себестоимость (необяз.)</th><th className="th"></th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id} className="border-b last:border-0"><td className="td">{r.name}</td><td className="td">{Number(r.stock)} {r.unit}</td>
          <td className="td"><input value={r.qty} onChange={(e) => upd(i, "qty", e.target.value)} className="inp w-24" inputMode="decimal" /></td>
          <td className="td"><input value={r.supplyNew} placeholder={r.supply ?? ""} onChange={(e) => upd(i, "supplyNew", e.target.value)} className="inp w-28" inputMode="decimal" /></td>
          <td className="td"><button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>×</button></td></tr>)}</tbody></table></div>
      <button className="btn" disabled={!rows.length}>Провести приход</button>
    </form>
  );
}
