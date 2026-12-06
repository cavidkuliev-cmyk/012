import Shell from "@/components/Shell";
import ReceiptForm from "@/components/Receipt";
import { prisma } from "@/lib/db";
import { requireAdmin, userShops } from "@/lib/auth";
import { run } from "@/lib/action";
import { receipt } from "@/lib/stock";
import { AppError } from "@/lib/errors";

async function post(fd: FormData) {
  "use server";
  await run("/receipt", async () => {
    const u = await requireAdmin();
    const items = JSON.parse(String(fd.get("items") ?? "[]"));
    await prisma.$transaction((tx) => receipt(tx, { shopId: String(fd.get("shopId")), userId: u.id, items }));
    return "/stock";
  });
}

export default async function ReceiptPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await requireAdmin();
  const { error } = await searchParams;
  const shops = await userShops(u);
  if (!shops.length) throw new AppError("Нет магазинов");
  return <Shell error={error}><h1 className="mb-3 text-lg font-semibold">Приход товара</h1><ReceiptForm shops={shops} action={post} /></Shell>;
}
