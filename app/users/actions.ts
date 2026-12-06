"use server";
import { prisma } from "@/lib/db";
import { requireAdmin, hashPassword, normalizePhone } from "@/lib/auth";
import { run } from "@/lib/action";
import { AppError } from "@/lib/errors";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function createSellerAction(fd: FormData) {
  await run("/users", async () => {
    await requireAdmin();
    const phone = normalizePhone(s(fd, "phone")), password = s(fd, "password"), name = s(fd, "name");
    if (!name || !phone || password.length < 6) throw new AppError("Укажите имя, телефон и пароль (от 6 символов)");
    if (await prisma.user.findUnique({ where: { phone } })) throw new AppError("Пользователь с таким телефоном уже есть");
    const shopIds = fd.getAll("shopIds").map(String);
    await prisma.user.create({ data: { name, phone, role: "seller", passwordHash: await hashPassword(password), shops: { create: shopIds.map((shopId) => ({ shopId })) } } });
  });
}
export async function resetPasswordAction(fd: FormData) {
  await run("/users", async () => {
    await requireAdmin();
    const password = s(fd, "password");
    if (password.length < 6) throw new AppError("Пароль от 6 символов");
    await prisma.user.update({ where: { id: s(fd, "id") }, data: { passwordHash: await hashPassword(password) } });
    await prisma.session.deleteMany({ where: { userId: s(fd, "id") } });
  });
}
export async function toggleActiveAction(fd: FormData) {
  await run("/users", async () => {
    const admin = await requireAdmin();
    const id = s(fd, "id");
    if (id === admin.id) throw new AppError("Нельзя отключить себя");
    const u = await prisma.user.findUniqueOrThrow({ where: { id } });
    await prisma.user.update({ where: { id }, data: { isActive: !u.isActive } });
    await prisma.session.deleteMany({ where: { userId: id } });
  });
}
