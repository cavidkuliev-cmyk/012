-- Шаг 6: импорт из BILLZ

-- Возвраты покупателей из истории BILLZ
ALTER TYPE "MovementType" ADD VALUE 'sale_return';

-- Штрихкоды переносятся как есть, а в BILLZ у разных товаров бывает один штрихкод
DROP INDEX "products_barcode_key";
CREATE INDEX "products_barcode_idx" ON "products"("barcode");

-- Ссылка на исходную операцию BILLZ: повторный импорт не дублирует историю
ALTER TABLE "stock_movements" ADD COLUMN "billz_ref" TEXT;
CREATE UNIQUE INDEX "stock_movements_billz_ref_key" ON "stock_movements"("billz_ref");
