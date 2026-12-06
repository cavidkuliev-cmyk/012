import { prisma } from "./db";

export function ean13CheckDigit(d12: string) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1);
  return String((10 - (s % 10)) % 10);
}

/** Внутренний EAN-13 с префиксом 200–299: следующий после максимального существующего. */
export async function nextInternalBarcode(): Promise<string> {
  const rows = await prisma.$queryRaw<{ b: string | null }[]>`
    SELECT max(barcode) AS b FROM (
      SELECT barcode FROM products WHERE barcode ~ '^2[0-9]{12}$'
      UNION ALL SELECT barcode FROM product_barcodes WHERE barcode ~ '^2[0-9]{12}$') t`;
  const last = rows[0]?.b;
  const n = last ? BigInt(last.slice(0, 12)) + 1n : 200000000000n;
  const d12 = n.toString().padStart(12, "0");
  return d12 + ean13CheckDigit(d12);
}

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
/** Артикул как в BILLZ: 3 буквы + дефис + 5 цифр, например TKV-48842. */
export async function generateSku(): Promise<string> {
  for (;;) {
    const l = Array.from({ length: 3 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
    const sku = `${l}-${String(Math.floor(Math.random() * 100000)).padStart(5, "0")}`;
    if (!(await prisma.product.findUnique({ where: { sku } }))) return sku;
  }
}
