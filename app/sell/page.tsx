import Shell from "@/components/Shell";
import Sell from "@/components/Sell";
import { requireUser, userShops } from "@/lib/auth";

export default async function SellPage() {
  const u = await requireUser();
  const shops = await userShops(u);
  return <Shell><h1 className="mb-3 text-lg font-semibold">Продажа</h1>
    {shops.length ? <Sell shops={shops.map((s) => ({ id: s.id, name: s.name }))} isAdmin={u.role === "admin"} /> : <p>Вам не назначен магазин. Обратитесь к владельцу.</p>}</Shell>;
}
