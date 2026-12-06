import { NextResponse } from "next/server";
import { currentUser, userShops } from "@/lib/auth";
import { searchProducts } from "@/lib/products";

export async function GET(req: Request) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const shops = await userShops(u);
  const shop = shops.find((s) => s.id === sp.get("shop"));
  if (!shop) return NextResponse.json({ error: "shop" }, { status: 403 });
  const q = sp.get("q") ?? "";
  const { rows } = await searchProducts({ q, shopId: shop.id });
  const exact = rows.filter((p) => p.barcode === q);
  const out = (exact.length ? exact : rows).slice(0, 20).map((p) => ({
    id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, unit: p.unit.shortName, fractional: p.unit.isFractional,
    price: p.prices[0]?.retailPrice.toString() ?? null, supply: u.role === "admin" ? p.prices[0]?.supplyPrice.toString() ?? null : null,
    stock: p.stock[0]?.quantity.toString() ?? "0",
  }));
  return NextResponse.json({ items: out });
}
