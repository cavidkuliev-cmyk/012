import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const phone = (process.env.ADMIN_PHONE ?? "").replace(/[^\d+]/g, "");
  const password = process.env.ADMIN_PASSWORD;
  if (!phone || !password) throw new Error("Задайте ADMIN_PHONE и ADMIN_PASSWORD");
  await prisma.user.upsert({
    where: { phone },
    update: {},
    create: { name: "Владелец", phone, role: "admin", passwordHash: await argon2.hash(password) },
  });
  if (!(await prisma.shop.count())) await prisma.shop.create({ data: { name: process.env.SHOP_NAME ?? "Магазин" } });
  if (!(await prisma.unit.count())) {
    await prisma.unit.createMany({
      data: [
        { name: "Штука", shortName: "шт" },
        { name: "Килограмм", shortName: "кг", isFractional: true },
        { name: "Литр", shortName: "л", isFractional: true },
      ],
    });
  }
}
main().finally(() => prisma.$disconnect());
