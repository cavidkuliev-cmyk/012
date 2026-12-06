"use client";
import { useEffect, useRef, useState } from "react";

export type Found = { id: string; name: string; sku: string; barcode: string; unit: string; fractional: boolean; price: string | null; supply: string | null; stock: string };

export default function ProductPicker({ shopId, onPick, autoFocus }: { shopId: string; onPick: (p: Found) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Found[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!q.trim()) { setItems([]); return; }
    const h = setTimeout(async () => {
      const r = await fetch(`/api/products/search?shop=${shopId}&q=${encodeURIComponent(q)}`);
      if (r.ok) setItems((await r.json()).items);
    }, 150);
    return () => clearTimeout(h);
  }, [q, shopId]);
  const pick = (p: Found) => { onPick(p); setQ(""); setItems([]); ref.current?.focus(); };
  return (
    <div className="relative">
      <input ref={ref} id="picker" value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} placeholder="Название, артикул или штрихкод (сканер + Enter)" className="inp"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const exact = items.find((i) => i.barcode === q.trim()) ?? (items.length === 1 ? items[0] : null); if (exact) pick(exact); } }} />
      {items.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-white shadow">
          {items.map((p) => (
            <li key={p.id}><button type="button" onClick={() => pick(p)} className="flex w-full justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-100">
              <span>{p.name}<span className="ml-2 text-xs text-slate-500">{p.sku}</span></span><span className="whitespace-nowrap text-slate-600">{p.price ?? "—"} ₼ · {Number(p.stock)} {p.unit}</span></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
