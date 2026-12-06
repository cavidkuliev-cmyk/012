import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { logoutAction } from "@/app/login/actions";

export default async function Shell({ children, error }: { children: React.ReactNode; error?: string }) {
  const u = await requireUser();
  const links: [string, string, boolean][] = [
    ["/", t.nav.home, true], ["/sell", t.nav.sell, true], ["/sales", t.nav.sales, true], ["/products", t.nav.products, true],
    ["/stock", t.nav.stock, true], ["/receipt", t.nav.receipt, false], ["/adjust", t.nav.adjust, false], ["/journal", t.nav.journal, false],
    ["/catalog", t.nav.catalog, false], ["/users", t.nav.users, false], ["/settings", t.nav.settings, false],
  ];
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
          {links.filter(([, , all]) => all || u.role === "admin").map(([h, l]) => (
            <Link key={h} href={h} className="py-1 text-slate-700 hover:text-black">{l}</Link>
          ))}
          <form action={logoutAction} className="ml-auto"><button className="text-slate-500">{u.name} · {t.nav.logout}</button></form>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl p-4">
        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {children}
      </main>
    </div>
  );
}
