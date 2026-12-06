"use server";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { run } from "@/lib/action";
import { AppError } from "@/lib/errors";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function addRefAction(fd: FormData) {
  await run("/catalog", async () => {
    await requireAdmin();
    const kind = s(fd, "kind"), name = s(fd, "name");
    if (!name) throw new AppError("Укажите название");
    if (kind === "category") await prisma.category.create({ data: { name, parentId: s(fd, "parentId") || null } });
    else if (kind === "brand") await prisma.brand.create({ data: { name } });
    else if (kind === "unit") await prisma.unit.create({ data: { name, shortName: s(fd, "shortName") || name, isFractional: fd.get("isFractional") === "on" } });
  });
}
export async function renameRefAction(fd: FormData) {
  await run("/catalog", async () => {
    await requireAdmin();
    const kind = s(fd, "kind"), id = s(fd, "id"), name = s(fd, "name");
    if (!name) throw new AppError("Укажите название");
    if (kind === "category") await prisma.category.update({ where: { id }, data: { name } });
    else if (kind === "brand") await prisma.brand.update({ where: { id }, data: { name } });
    else if (kind === "unit") await prisma.unit.update({ where: { id }, data: { name } });
  });
}
export async function deleteRefAction(fd: FormData) {
  await run("/catalog", async () => {
    await requireAdmin();
    const kind = s(fd, "kind"), id = s(fd, "id");
    try {
      if (kind === "category") await prisma.category.delete({ where: { id } });
      else if (kind === "brand") await prisma.brand.delete({ where: { id } });
      else if (kind === "unit") await prisma.unit.delete({ where: { id } });
    } catch {
      throw new AppError("Нельзя удалить: запись используется");
    }
  });
}
