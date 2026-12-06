import "./globals.css";
import { t } from "@/lib/i18n";
export const metadata = { title: t.appName };
export const viewport = { width: "device-width", initialScale: 1 };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="ru"><body className="text-slate-900">{children}</body></html>;
}
