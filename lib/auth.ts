import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "crypto";
import argon2 from "argon2";
import { prisma } from "./db";
import { AppError } from "./errors";

const COOKIE = "session";
const DAYS = 30;

export const hashPassword = (p: string) => argon2.hash(p);

export function normalizePhone(p: string) {
  return p.replace(/[^\d+]/g, "");
}

export async function login(phone: string, password: string) {
  const user = await prisma.user.findUnique({ where: { phone: normalizePhone(phone) } });
  if (!user || !user.isActive || !user.passwordHash || !(await argon2.verify(user.passwordHash, password))) {
    throw new AppError("Неверный телефон или пароль", 401);
  }
  const id = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + DAYS * 864e5);
  await prisma.session.create({ data: { id, userId: user.id, expiresAt } });
  (await cookies()).set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", expires: expiresAt, path: "/" });
}

export async function logout() {
  const c = await cookies();
  const id = c.get(COOKIE)?.value;
  if (id) await prisma.session.deleteMany({ where: { id } });
  c.delete(COOKIE);
}

export async function currentUser() {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) return null;
  const s = await prisma.session.findUnique({ where: { id }, include: { user: { include: { shops: true } } } });
  if (!s || s.expiresAt < new Date() || !s.user.isActive) return null;
  return s.user;
}

export async function requireUser() {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/");
  return u;
}

/** Магазины, доступные пользователю. */
export async function userShops(u: { id: string; role: string }) {
  return prisma.shop.findMany({
    where: { isActive: true, ...(u.role === "admin" ? {} : { users: { some: { userId: u.id } } }) },
    orderBy: { name: "asc" },
  });
}
