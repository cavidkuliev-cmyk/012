import { loginAction } from "./actions";
import { t } from "@/lib/i18n";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form action={loginAction} className="card w-full max-w-sm space-y-3">
        <h1 className="text-lg font-semibold">{t.appName}</h1>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <div><label className="lbl">Телефон</label><input name="phone" className="inp" inputMode="tel" autoComplete="username" required /></div>
        <div><label className="lbl">Пароль</label><input name="password" type="password" className="inp" autoComplete="current-password" required /></div>
        <button className="btn w-full">Войти</button>
      </form>
    </div>
  );
}
