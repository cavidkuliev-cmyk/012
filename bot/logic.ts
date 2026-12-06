// Чистые функции бота (без Telegram и базы) — чтобы их было легко проверить тестами.
import type { Discount } from "../lib/sales";

/** Список разрешённых Telegram ID из строки вида "123, 456". */
export function parseAllowedIds(raw: string | undefined): Set<number> {
  return new Set(
    (raw ?? "")
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s))
      .map(Number)
  );
}

/** Количество: "2", "1,5", "0.250". Дробное — только для весовых/литровых единиц. */
export function parseQty(text: string, fractional: boolean): string | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  if (Number(s) <= 0) return null;
  if (!fractional && s.includes(".") && Number(s) % 1 !== 0) return null;
  return String(Number(s));
}

/**
 * Скидка: "0"/"нет"/"-" — без скидки; "10%" — процент; "5" или "5 azn"/"5₼"/"5 ман" — сумма в манатах.
 * Возвращает undefined, если не удалось разобрать.
 */
export function parseDiscount(text: string): Discount | undefined {
  const s = text.trim().toLowerCase().replace(",", ".").replace(/\s+/g, "");
  if (["0", "0%", "нет", "-", "без", "безскидки", "no"].includes(s)) return null;
  const pct = s.match(/^(\d+(\.\d{1,2})?)%$/);
  if (pct) return Number(pct[1]) === 0 ? null : { type: "percent", value: pct[1] };
  const amt = s.match(/^(\d+(\.\d{1,2})?)(azn|₼|ман|манат|m)?$/);
  if (amt) return Number(amt[1]) === 0 ? null : { type: "amount", value: amt[1] };
  return undefined;
}

export function describeDiscount(d: Discount): string {
  if (!d) return "без скидки";
  return d.type === "percent" ? `${Number(d.value)}%` : `${fmtMoney(d.value)}`;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const fmtMoney = (v: unknown) => Number(v).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₼";
export const fmtQty = (v: unknown) => Number(v).toLocaleString("ru-RU", { maximumFractionDigits: 3 });
