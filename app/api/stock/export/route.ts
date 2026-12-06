import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { currentUser, userShops } from "@/lib/auth";
import { stockRows } from "@/lib/stockReport";

export async function GET() {
  const u = await currentUser();
  if (!u || u.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const rows = await stockRows((await userShops(u)).map((s) => s.id));
  const data = rows.map((r) => ({
    Товар: r.name, Артикул: r.sku, Штрихкод: r.barcode, Магазин: r.shop, Остаток: Number(r.qty),
    "Себестоимость остатка": Math.round(Number(r.qty) * Number(r.supply) * 100) / 100,
    "Розничная стоимость": Math.round(Number(r.qty) * Number(r.retail) * 100) / 100,
  }));
  data.push({ Товар: "ИТОГО", Артикул: "", Штрихкод: "", Магазин: "", Остаток: data.reduce((a, r) => a + r.Остаток, 0),
    "Себестоимость остатка": Math.round(data.reduce((a, r) => a + r["Себестоимость остатка"], 0) * 100) / 100,
    "Розничная стоимость": Math.round(data.reduce((a, r) => a + r["Розничная стоимость"], 0) * 100) / 100 });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "Остатки");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new NextResponse(buf, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="stock.xlsx"' } });
}
