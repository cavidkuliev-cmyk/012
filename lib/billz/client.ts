/** Клиент публичного API BILLZ 2.0 (https://docs.billz.io/en/reference/api/). */

export const BILLZ_PLATFORM_ID = "7d4a4c38-dd84-4902-b744-0488b80a4c01";

export class BillzClient {
  private token: string | null = null;
  private lastCall = 0;

  constructor(
    private secretToken: string,
    private baseUrl = "https://api-admin.billz.ai",
    /** BILLZ пускает ~2 запроса в секунду с одного IP. */
    private minIntervalMs = 550,
    private log: (s: string) => void = () => {}
  ) {
    if (!secretToken) throw new Error("Не задан BILLZ_SECRET_TOKEN");
  }

  private async throttle() {
    const wait = this.lastCall + this.minIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.lastCall = Date.now();
  }

  async login() {
    await this.throttle();
    const res = await fetch(`${this.baseUrl}/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "platform-id": BILLZ_PLATFORM_ID },
      body: JSON.stringify({ secret_token: this.secretToken }),
    });
    const body = (await res.json().catch(() => null)) as { data?: { access_token?: string } } | null;
    if (!res.ok || !body?.data?.access_token) throw new Error(`BILLZ: вход не удался (HTTP ${res.status})`);
    this.token = body.data.access_token;
  }

  async get<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    if (!this.token) await this.login();
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
    const url = `${this.baseUrl}${path}${qs.size ? `?${qs}` : ""}`;
    for (let attempt = 1; ; attempt++) {
      await this.throttle();
      const res = await fetch(url, { headers: { Authorization: `Bearer ${this.token}`, "platform-id": BILLZ_PLATFORM_ID } });
      if (res.ok) return (await res.json()) as T;
      const text = await res.text().catch(() => "");
      if (res.status === 401 && attempt <= 2) { await this.login(); continue; }
      if ((res.status === 429 || res.status >= 500) && attempt <= 5) {
        this.log(`BILLZ ${res.status} на ${path}, повтор ${attempt}`);
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      throw new Error(`BILLZ ${res.status} ${path}: ${text.slice(0, 300)}`);
    }
  }

  /** Все страницы списочного метода. `key` — имя массива в ответе (у разных методов оно разное). */
  async all<T>(path: string, key: string, params: Record<string, string | number | boolean | undefined> = {}, limit = 100): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; ; page++) {
      const body = await this.get<Record<string, unknown>>(path, { ...params, page, limit });
      const rows = ((body[key] as T[] | null) ?? []).filter(Boolean);
      out.push(...rows);
      const total = Number(body.count ?? body.rows_count ?? 0);
      if (rows.length < limit || (total && out.length >= total)) break;
    }
    return out;
  }
}

/** Окна дат не длиннее `maxDays` (отчёты BILLZ ограничены 365 днями), от `to` назад до `from`. */
export function dateWindows(from: Date, to: Date, maxDays = 365): [string, string][] {
  const day = 86_400_000;
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const out: [string, string][] = [];
  let end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  const start0 = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  while (end >= start0) {
    let start = new Date(end.getTime() - (maxDays - 1) * day);
    if (start < start0) start = start0;
    out.push([fmt(start), fmt(end)]);
    end = new Date(start.getTime() - day);
  }
  return out;
}
