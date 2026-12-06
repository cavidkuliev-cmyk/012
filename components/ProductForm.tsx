"use client";
import { useState } from "react";

type Opt = { id: string; name: string };
export default function ProductForm(props: {
  action: (fd: FormData) => Promise<void>;
  units: Opt[]; categories: Opt[]; brands: Opt[]; shops: Opt[];
  product?: { id: string; name: string; sku: string; barcode: string; description: string | null; categoryId: string | null; brandId: string | null; unitId: string; imageUrl: string | null; lowStockLimit: string; supply: string; retail: string };
  sku?: string; barcode?: string;
}) {
  const p = props.product;
  const [supply, setSupply] = useState(p?.supply ?? "");
  const [retail, setRetail] = useState(p?.retail ?? "");
  const [markup, setMarkup] = useState(() => (p && Number(p.supply) ? String(((Number(p.retail) / Number(p.supply) - 1) * 100).toFixed(2)) : ""));
  const [sku, setSku] = useState(p?.sku ?? "");
  const [barcode, setBarcode] = useState(p?.barcode ?? "");
  const num = (v: string) => Number(v.replace(",", "."));

  const onSupply = (v: string) => { setSupply(v); if (markup !== "" && v) setRetail((num(v) * (1 + num(markup) / 100)).toFixed(2)); };
  const onMarkup = (v: string) => { setMarkup(v); if (supply && v !== "") setRetail((num(supply) * (1 + num(v) / 100)).toFixed(2)); };
  const onRetail = (v: string) => { setRetail(v); if (supply && num(supply) > 0 && v) setMarkup(((num(v) / num(supply) - 1) * 100).toFixed(2)); };

  const gen = async (kind: "sku" | "barcode") => {
    const r = await fetch(`/api/generate?kind=${kind}`);
    const j = await r.json();
    kind === "sku" ? setSku(j.value) : setBarcode(j.value);
  };
  return (
    <form action={props.action} className="space-y-4">
      {p && <input type="hidden" name="id" value={p.id} />}
      <section className="card grid gap-3 sm:grid-cols-2">
        <h2 className="sm:col-span-2 font-medium">Основные</h2>
        <div className="sm:col-span-2"><label className="lbl">Название *</label><input name="name" defaultValue={p?.name} className="inp" required /></div>
        <div><label className="lbl">Артикул (SKU) *</label>
          <div className="flex gap-2"><input name="sku" value={sku} onChange={(e) => setSku(e.target.value)} className="inp" /><button type="button" className="btn-sec" onClick={() => gen("sku")}>Генерировать</button></div></div>
        <div><label className="lbl">Штрихкод *</label>
          <div className="flex gap-2"><input name="barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} className="inp" /><button type="button" className="btn-sec" onClick={() => gen("barcode")}>Генерировать</button></div></div>
        <div><label className="lbl">Единица измерения *</label>
          <select name="unitId" defaultValue={p?.unitId} className="inp">{props.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
        <div><label className="lbl">Категория</label>
          <select name="categoryId" defaultValue={p?.categoryId ?? ""} className="inp"><option value="">—</option>{props.categories.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          <input name="newCategory" placeholder="или новая категория" className="inp mt-1" /></div>
        <div><label className="lbl">Бренд</label>
          <select name="brandId" defaultValue={p?.brandId ?? ""} className="inp"><option value="">—</option>{props.brands.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
        <div><label className="lbl">Порог «заканчивается»</label><input name="lowStockLimit" defaultValue={p?.lowStockLimit ?? "2"} className="inp" inputMode="decimal" /></div>
        <div className="sm:col-span-2"><label className="lbl">Ссылка на фото</label><input name="imageUrl" defaultValue={p?.imageUrl ?? ""} className="inp" /></div>
        <div className="sm:col-span-2"><label className="lbl">Описание</label><textarea name="description" defaultValue={p?.description ?? ""} className="inp" rows={2} /></div>
      </section>
      <section className="card grid gap-3 sm:grid-cols-3">
        <h2 className="sm:col-span-3 font-medium">Цены</h2>
        <div><label className="lbl">Цена прихода *</label><input name="supplyPrice" value={supply} onChange={(e) => onSupply(e.target.value)} className="inp" inputMode="decimal" required /></div>
        <div><label className="lbl">Наценка %</label><input value={markup} onChange={(e) => onMarkup(e.target.value)} className="inp" inputMode="decimal" /></div>
        <div><label className="lbl">Цена продажи *</label><input name="retailPrice" value={retail} onChange={(e) => onRetail(e.target.value)} className="inp" inputMode="decimal" required /></div>
      </section>
      <section className="card grid gap-3 sm:grid-cols-2">
        <h2 className="sm:col-span-2 font-medium">Остатки</h2>
        <div><label className="lbl">Магазин</label>
          <select name="shopId" className="inp">{props.shops.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
        {!p && <div><label className="lbl">Начальное количество</label><input name="initialQty" className="inp" inputMode="decimal" /></div>}
        {p && <p className="text-sm text-slate-500 sm:col-span-2">Цены применяются к выбранному магазину. Остаток меняется через «Приход» и «Корректировку».</p>}
      </section>
      <button className="btn">Сохранить</button>
    </form>
  );
}
