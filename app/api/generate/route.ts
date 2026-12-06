import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { generateSku, nextInternalBarcode } from "@/lib/barcode";

export async function GET(req: Request) {
  const u = await currentUser();
  if (!u || u.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const kind = new URL(req.url).searchParams.get("kind");
  return NextResponse.json({ value: kind === "sku" ? await generateSku() : await nextInternalBarcode() });
}
