import Shell from "@/components/Shell";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { run } from "@/lib/action";

async function save(fd: FormData) {
  "use server";
  await run("/settings", async () => {
    await requireAdmin();
    const value = fd.get("allowNegative") === "on" ? "true" : "false";
    await prisma.setting.upsert({ where: { key: "allow_negative_stock" }, update: { value }, create: { key: "allow_negative_stock", value } });
  });
}

export default async function Settings() {
  await requireAdmin();
  const s = await prisma.setting.findUnique({ where: { key: "allow_negative_stock" } });
  return <Shell><h1 className="mb-3 text-lg font-semibold">Настройки</h1>
    <form action={save} className="card max-w-md space-y-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="allowNegative" defaultChecked={s?.value === "true"} /> Разрешить продажу сверх остатка (остаток может уйти в минус)</label>
      <button className="btn">Сохранить</button></form></Shell>;
}
