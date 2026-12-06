import Shell from "@/components/Shell";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { addRefAction, deleteRefAction, renameRefAction } from "./actions";

function Block({ kind, title, items, extra }: { kind: string; title: string; items: { id: string; name: string }[]; extra?: React.ReactNode }) {
  return (
    <section className="card">
      <h2 className="mb-2 font-medium">{title}</h2>
      <ul className="mb-3 space-y-1">
        {items.map((i) => (
          <li key={i.id} className="flex gap-2">
            <form action={renameRefAction} className="flex flex-1 gap-2"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={i.id} /><input name="name" defaultValue={i.name} className="inp" /><button className="btn-sec">OK</button></form>
            <form action={deleteRefAction}><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={i.id} /><button className="btn-sec text-red-700">×</button></form>
          </li>
        ))}
      </ul>
      <form action={addRefAction} className="flex flex-wrap gap-2"><input type="hidden" name="kind" value={kind} /><input name="name" placeholder="Новая" className="inp flex-1" />{extra}<button className="btn">Добавить</button></form>
    </section>
  );
}

export default async function Catalog({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { error } = await searchParams;
  const [c, b, u] = await Promise.all([prisma.category.findMany({ orderBy: { name: "asc" } }), prisma.brand.findMany({ orderBy: { name: "asc" } }), prisma.unit.findMany({ orderBy: { name: "asc" } })]);
  return (
    <Shell error={error}>
      <h1 className="mb-3 text-lg font-semibold">Справочники</h1>
      <div className="grid gap-4 md:grid-cols-3">
        <Block kind="category" title="Категории" items={c} />
        <Block kind="brand" title="Бренды" items={b} />
        <Block kind="unit" title="Единицы измерения" items={u} extra={<><input name="shortName" placeholder="кратко" className="inp w-24" /><label className="flex items-center gap-1 text-sm"><input type="checkbox" name="isFractional" />дробная</label></>} />
      </div>
    </Shell>
  );
}
