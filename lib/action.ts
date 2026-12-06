import { redirect } from "next/navigation";
import { AppError } from "./errors";

/** Выполняет действие формы; ошибка бизнес-логики возвращается на страницу как ?error=. */
export async function run(backTo: string, fn: () => Promise<string | void>) {
  let target: string | void;
  try {
    target = await fn();
  } catch (e) {
    if (e instanceof AppError) {
      const sep = backTo.includes("?") ? "&" : "?";
      redirect(`${backTo}${sep}error=${encodeURIComponent(e.message)}`);
    }
    throw e;
  }
  redirect(target || backTo);
}
