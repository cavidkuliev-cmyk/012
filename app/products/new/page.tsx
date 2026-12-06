import Shell from "@/components/Shell";
import ProductForm from "@/components/ProductForm";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { saveProductAction } from "../actions";

export default async function NewProduct({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { error } = await searchParams;
  const [units, categories, brands, shops] = await Promise.all([
    prisma.unit.findMany({ orderBy: { name: "asc" } }), prisma.category.findMany({ orderBy: { name: "asc" } }),
    prisma.brand.findMany({ orderBy: { name: "asc" } }), prisma.shop.findMany({ where: { isActive: true } }),
  ]);
  const unit = [...units].sort((a, b) => (a.name === "Штука" ? -1 : b.name === "Штука" ? 1 : 0));
  return <Shell error={error}><h1 className="mb-3 text-lg font-semibold">Новый товар</h1>
    <ProductForm action={saveProductAction} units={unit} categories={categories} brands={brands} shops={shops} /></Shell>;
}
