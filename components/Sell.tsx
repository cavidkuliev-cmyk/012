"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import ProductPicker, { Found } from "./ProductPicker";

type Line = Found & { qty: string; price: string };
const num = (v: string) => Number(String(v).replace(",", ".")) || 0;
const money = (v: number) => v.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Sell({ shops, isAdmin }: { shops: { id: string; name: string }[]; isAdmin: boolean }) {
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [dType, setDType] = useState<"percent" | "amount">("percent");
  const [dVal, setDVal] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [camera, setCamera] = useState(false);
  const discRef = useRef<HTMLInputElement>(null);

  const subtotal = lines.reduce((a, l) => a + num(l.qty) * num(l.price), 0);
  const discount = Math.min(subtotal, dType === "percent" ? (subtotal * num(dVal)) / 100 : num(dVal));
  const total = subtotal - discount;

  const add = (p: Found) => {
    if (!p.price) { setMsg({ ok: false, text: `У товара «${p.name}» нет цены` }); return; }
    setMsg(null);
    setLines((ls) => (ls.some((l) => l.id === p.id) ? ls.map((l) => (l.id === p.id ? { ...l, qty: String(num(l.qty) + 1) } : l)) : [...ls, { ...p, qty: "1", price: p.price! }]));
  };
  const upd = (id: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const submit = useCallback(async () => {
    if (busy || !lines.length) return;
    setBusy(true); setMsg(null);
    const r = await fetch("/api/sales", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shopId, idempotencyKey: key, note: note || undefined,
        items: lines.map((l) => ({ productId: l.id, quantity: String(num(l.qty)), ...(isAdmin ? { price: num(l.price).toFixed(2) } : {}) })),
        discount: num(dVal) > 0 ? { type: dType, value: String(num(dVal)) } : null,
      }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) {
      setMsg({ ok: true, text: `Продажа №${j.number} проведена. Новые остатки: ${lines.map((l) => `${l.name} — ${Number(j.stock.find((s: { productId: string }) => s.productId === l.id)?.quantity ?? 0)}`).join("; ")}` });
      setLines([]); setDVal(""); setNote(""); setKey(crypto.randomUUID());
    } else if (r.status === 409 && j.lines) {
      setMsg({ ok: false, text: `Не хватает остатка: ${j.lines.map((x: { name: string; available: string; requested: string }) => `${x.name} (в наличии ${Number(x.available)}, нужно ${Number(x.requested)})`).join("; ")}` });
    } else setMsg({ ok: false, text: j.error ?? "Ошибка" });
  }, [busy, lines, shopId, key, note, dVal, dType, isAdmin]);

  // горячие клавиши: / — поиск, K — скидка, L — продать
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || e.ctrlKey || e.metaKey) return;
      if (e.key === "/") { e.preventDefault(); document.getElementById("picker")?.focus(); }
      else if (e.key.toLowerCase() === "k" || e.key.toLowerCase() === "л") { e.preventDefault(); discRef.current?.focus(); }
      else if (e.key.toLowerCase() === "l" || e.key.toLowerCase() === "д") { e.preventDefault(); submit(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [submit]);

  return (
    <div className="space-y-3">
      {shops.length > 1 && <select value={shopId} onChange={(e) => { setShopId(e.target.value); setLines([]); }} className="inp max-w-xs">{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      <div className="flex gap-2"><div className="flex-1"><ProductPicker shopId={shopId} onPick={add} autoFocus /></div><button className="btn-sec" onClick={() => setCamera(true)}>Камера</button></div>
      {camera && <Camera onCode={async (code) => { setCamera(false); const r = await fetch(`/api/products/search?shop=${shopId}&q=${encodeURIComponent(code)}`); const j = await r.json(); if (j.items?.[0]) add(j.items[0]); else setMsg({ ok: false, text: `Штрихкод ${code} не найден` }); }} onClose={() => setCamera(false)} />}
      {msg && <div className={`rounded-lg border p-3 text-sm ${msg.ok ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-800"}`}>{msg.text}</div>}
      <div className="card space-y-2">
        {!lines.length && <p className="text-sm text-slate-500">Корзина пуста. Найдите товар или отсканируйте штрихкод.</p>}
        {lines.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-2 border-b pb-2 last:border-0">
            <div className="min-w-0 flex-1 text-sm"><div className="truncate font-medium">{l.name}</div><div className="text-xs text-slate-500">в наличии {Number(l.stock)} {l.unit}</div></div>
            <div className="flex items-center gap-1">
              <button className="btn-sec px-3" onClick={() => upd(l.id, { qty: String(Math.max(0, num(l.qty) - 1)) })}>−</button>
              <input value={l.qty} onChange={(e) => upd(l.id, { qty: e.target.value })} className="inp w-16 text-center" inputMode="decimal" />
              <button className="btn-sec px-3" onClick={() => upd(l.id, { qty: String(num(l.qty) + 1) })}>+</button>
            </div>
            <input value={l.price} onChange={(e) => upd(l.id, { price: e.target.value })} disabled={!isAdmin} className="inp w-24 text-right disabled:bg-slate-100" inputMode="decimal" />
            <div className="w-24 text-right text-sm">{money(num(l.qty) * num(l.price))} ₼</div>
            <button className="text-slate-400" onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}>×</button>
          </div>
        ))}
      </div>
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Скидка</span>
          <input ref={discRef} value={dVal} onChange={(e) => setDVal(e.target.value)} className="inp w-24" inputMode="decimal" placeholder="0" />
          <div className="flex overflow-hidden rounded-lg border">{(["percent", "amount"] as const).map((t) => <button key={t} className={`px-3 py-2 text-sm ${dType === t ? "bg-slate-900 text-white" : ""}`} onClick={() => setDType(t)}>{t === "percent" ? "%" : "AZN"}</button>)}</div>
          {[15, 30, 50, 75].map((p) => <button key={p} className="btn-sec px-3" onClick={() => { setDType("percent"); setDVal(String(p)); }}>{p}%</button>)}
        </div>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Заметка к чеку" className="inp" />
        <div className="space-y-1 text-sm"><div className="flex justify-between"><span>Подытог</span><span>{money(subtotal)} ₼</span></div><div className="flex justify-between"><span>Скидка</span><span>−{money(discount)} ₼</span></div>
          <div className="flex justify-between text-lg font-semibold"><span>Итого</span><span>{money(total)} ₼</span></div></div>
        <button className="btn w-full py-3 text-base" disabled={busy || !lines.length || lines.some((l) => num(l.qty) <= 0)} onClick={submit}>Продать</button>
        <p className="hidden text-xs text-slate-400 md:block">Горячие клавиши: / — поиск, K — скидка, L — продать</p>
      </div>
    </div>
  );
}

function Camera({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    (async () => {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      const ctl = await reader.decodeFromVideoDevice(undefined, video.current!, (res) => { if (res) { ctl.stop(); onCode(res.getText()); } });
      stop = () => ctl.stop();
    })().catch(() => onClose());
    return () => stop?.();
  }, [onCode, onClose]);
  return <div className="card"><video ref={video} className="w-full rounded-lg" /><button className="btn-sec mt-2" onClick={onClose}>Закрыть</button></div>;
}
