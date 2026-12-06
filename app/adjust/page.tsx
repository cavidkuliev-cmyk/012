import Shell from "@/components/Shell";
import AdjustForm from "@/components/Adjust";
import { prisma } from "@/lib/db";
import { requireAdmin, userShops } from "@/lib/auth";
import { run } from "@/lib/action";
import { ADJUST_REASONS, adjustTo } from "@/lib/stock";
import { AppError } from "@/lib/errors";

async function post(fd: FormData) {
  "use server";
  await run("/adjust", async () => {
    const u = await requireAdmin();
    const actual = String(fd.get("actual")).replace(",", ".");
    if (actual === "" || Number.isNaN(Number(actual))) throw new AppError("Укажите количество");
    await prisma.$transaction((tx) => adjustTo(tx, { productId: String(fd.get("productId")), shopId: String(fd.get("shopId")), actual, reason: String(fd.get("reason")), comment: String(fd.get("comment") ?? "").trim() || undefined, userId: u.id }));
    return "/journal";
  });
}

export default async function AdjustPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await requireAdmin();
  const { error } = await searchParams;
  return <Shell error={error}><h1 className="mb-3 text-lg font-semibold">Корректировка остатка</h1><AdjustForm shops={await userShops(u)} action={post} reasons={ADJUST_REASONS} /></Shell>;
}
