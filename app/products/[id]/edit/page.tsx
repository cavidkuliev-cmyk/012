import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import ProductForm from "@/components/ProductForm";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { saveProductAction } from "../../actions";

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const { error } = await searchParams;
  const p = await prisma.product.findUnique({ where: { id }, include: { prices: true } });
  if (!p) notFound();
  const [units, categories, brands, shops] = await Promise.all([
    prisma.unit.findMany(), prisma.category.findMany({ orderBy: { name: "asc" } }), prisma.brand.findMany({ orderBy: { name: "asc" } }), prisma.shop.findMany({ where: { isActive: true } }),
  ]);
  const pr = p.prices[0];
  return <Shell error={error}><h1 className="mb-3 text-lg font-semibold">Редактирование: {p.name}</h1>
    <ProductForm action={saveProductAction} units={units} categories={categories} brands={brands} shops={shops}
      product={{ id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, description: p.description, categoryId: p.categoryId, brandId: p.brandId, unitId: p.unitId, imageUrl: p.imageUrl, lowStockLimit: p.lowStockLimit.toString(), supply: pr?.supplyPrice.toString() ?? "", retail: pr?.retailPrice.toString() ?? "" }} /></Shell>;
}
