import Shell from "@/components/Shell";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { createSellerAction, resetPasswordAction, toggleActiveAction } from "./actions";

export default async function Users({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { error } = await searchParams;
  const [users, shops] = await Promise.all([prisma.user.findMany({ include: { shops: { include: { shop: true } } }, orderBy: { createdAt: "asc" } }), prisma.shop.findMany()]);
  return (
    <Shell error={error}>
      <h1 className="mb-3 text-lg font-semibold">Пользователи</h1>
      <div className="card mb-4 overflow-x-auto p-0"><table className="w-full">
        <thead><tr className="border-b"><th className="th">Имя</th><th className="th">Телефон</th><th className="th">Роль</th><th className="th">Магазины</th><th className="th">Новый пароль</th><th className="th"></th></tr></thead>
        <tbody>{users.map((u) => (
          <tr key={u.id} className="border-b last:border-0"><td className="td">{u.name}{!u.isActive && " (отключён)"}</td><td className="td">{u.phone}</td><td className="td">{u.role === "admin" ? "Владелец" : "Продавец"}</td>
            <td className="td">{u.shops.map((s) => s.shop.name).join(", ")}</td>
            <td className="td"><form action={resetPasswordAction} className="flex gap-1"><input type="hidden" name="id" value={u.id} /><input name="password" placeholder="пароль" className="inp w-32" /><button className="btn-sec">Сбросить</button></form></td>
            <td className="td"><form action={toggleActiveAction}><input type="hidden" name="id" value={u.id} /><button className="btn-sec">{u.isActive ? "Отключить" : "Включить"}</button></form></td></tr>))}</tbody></table></div>
      <form action={createSellerAction} className="card grid gap-3 sm:grid-cols-4">
        <h2 className="font-medium sm:col-span-4">Новый продавец</h2>
        <input name="name" placeholder="Имя" className="inp" required /><input name="phone" placeholder="Телефон" className="inp" required /><input name="password" placeholder="Пароль" className="inp" required />
        <div className="text-sm">{shops.map((s) => <label key={s.id} className="mr-3"><input type="checkbox" name="shopIds" value={s.id} defaultChecked /> {s.name}</label>)}</div>
        <button className="btn sm:col-span-4 sm:w-40">Создать</button>
      </form>
    </Shell>
  );
}
