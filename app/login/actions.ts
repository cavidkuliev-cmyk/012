"use server";
import { login, logout } from "@/lib/auth";
import { run } from "@/lib/action";
import { redirect } from "next/navigation";

export async function loginAction(fd: FormData) {
  await run("/login", async () => {
    await login(String(fd.get("phone")), String(fd.get("password")));
    return "/";
  });
}
export async function logoutAction() {
  await logout();
  redirect("/login");
}
