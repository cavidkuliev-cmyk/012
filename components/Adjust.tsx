"use client";
import { useState } from "react";
import ProductPicker, { Found } from "./ProductPicker";

export default function AdjustForm({ shops, action, reasons }: { shops: { id: string; name: string }[]; action: (fd: FormData) => Promise<void>; reasons: readonly string[] }) {
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const [p, setP] = useState<Found | null>(null);
  return (
    <form action={action} className="card max-w-xl space-y-3">
      <input type="hidden" name="shopId" value={shopId} /><input type="hidden" name="productId" value={p?.id ?? ""} />
      {shops.length > 1 && <select value={shopId} onChange={(e) => { setShopId(e.target.value); setP(null); }} className="inp">{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      <ProductPicker shopId={shopId} onPick={setP} autoFocus />
      {p && <p className="text-sm">Выбран: <b>{p.name}</b>. Сейчас в системе: <b>{Number(p.stock)} {p.unit}</b></p>}
      <div><label className="lbl">Фактическое количество</label><input name="actual" className="inp" inputMode="decimal" required /></div>
      <div><label className="lbl">Причина *</label><select name="reason" className="inp">{reasons.map((r) => <option key={r}>{r}</option>)}</select></div>
      <div><label className="lbl">Комментарий</label><input name="comment" className="inp" /></div>
      <button className="btn" disabled={!p}>Сохранить</button>
    </form>
  );
}
