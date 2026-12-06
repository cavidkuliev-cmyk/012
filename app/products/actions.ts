"use server";
import { prisma, D } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { run } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { receipt } from "@/lib/stock";
import { generateSku, nextInternalBarcode } from "@/lib/barcode";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const n = (fd: FormData, k: string) => (s(fd, k) === "" ? null : s(fd, k).replace(",", "."));

export async function saveProductAction(fd: FormData) {
  const id = s(fd, "id");
  const back = id ? `/products/${id}/edit` : "/products/new";
  await run(back, async () => {
    const admin = await requireAdmin();
    const name = s(fd, "name");
    let sku = s(fd, "sku");
    let barcode = s(fd, "barcode");
    if (!name) throw new AppError("Укажите название");
    if (!sku) sku = await generateSku();
    if (!barcode) barcode = await nextInternalBarcode();
    const unitId = s(fd, "unitId");
    if (!unitId) throw new AppError("Выберите единицу измерения");
    const supply = n(fd, "supplyPrice");
    const retail = n(fd, "retailPrice");
    if (supply === null || retail === null) throw new AppError("Укажите цену прихода и цену продажи");
    if (D(retail).isNegative() || D(supply).isNegative()) throw new AppError("Цена не может быть отрицательной");

    const dupe = await prisma.product.findFirst({ where: { OR: [{ sku }, { barcode }], NOT: id ? { id } : undefined } });
    if (dupe) throw new AppError(`Артикул или штрихкод уже есть у товара «${dupe.name}» (/products/${dupe.id})`);

    // категория может быть создана прямо из формы
    let categoryId: string | null = s(fd, "categoryId") || null;
    const newCat = s(fd, "newCategory");
    if (newCat) {
      const c = await prisma.category.findFirst({ where: { name: newCat } });
      categoryId = (c ?? (await prisma.category.create({ data: { name: newCat } }))).id;
    }
    const data = {
      name, sku, barcode, description: s(fd, "description") || null, categoryId, brandId: s(fd, "brandId") || null, unitId,
      imageUrl: s(fd, "imageUrl") || null, lowStockLimit: D(n(fd, "lowStockLimit") ?? 2),
    };
    const shopId = s(fd, "shopId");
    const initial = n(fd, "initialQty");
    const productId = await prisma.$transaction(async (tx) => {
      const p = id ? await tx.product.update({ where: { id }, data }) : await tx.product.create({ data });
      const shops = shopId ? [shopId] : [];
      for (const sh of shops.length ? shops : (await tx.shop.findMany({ where: { isActive: true } })).map((x) => x.id)) {
        await tx.shopPrice.upsert({
          where: { productId_shopId: { productId: p.id, shopId: sh } },
          update: { retailPrice: D(retail), supplyPrice: D(supply) },
          create: { productId: p.id, shopId: sh, retailPrice: D(retail), supplyPrice: D(supply) },
        });
      }
      if (!id && initial && D(initial).gt(0) && shopId) {
        await receipt(tx, { shopId, userId: admin.id, items: [{ productId: p.id, quantity: initial }], reason: "Начальный приход" });
      }
      return p.id;
    });
    return `/products/${productId}`;
  });
}

export async function archiveProductAction(fd: FormData) {
  const id = s(fd, "id");
  await run(`/products/${id}`, async () => {
    await requireAdmin();
    const archived = s(fd, "archived") === "1";
    await prisma.product.update({ where: { id }, data: { isArchived: archived } });
  });
}

/** Удалить можно только товар без движений (Ф-6). */
export async function deleteProductAction(fd: FormData) {
  const id = s(fd, "id");
  await run(`/products/${id}`, async () => {
    await requireAdmin();
    const moves = await prisma.stockMovement.count({ where: { productId: id } });
    const sold = await prisma.saleItem.count({ where: { productId: id } });
    if (moves || sold) throw new AppError("По товару были движения: удалить нельзя, отправьте его в архив");
    await prisma.$transaction([prisma.stock.deleteMany({ where: { productId: id } }), prisma.product.delete({ where: { id } })]);
    return "/products";
  });
}
