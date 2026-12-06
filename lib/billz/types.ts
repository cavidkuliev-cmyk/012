/** Поля ответов BILLZ, которые использует импорт (проверены на реальном аккаунте). */

export type BShop = { id: string; name: string; address?: string; deleted_at?: string | null };

export type BCategory = { id: string; name: string; parent_id: string; subRows?: BCategory[] | null; deleted_at?: string | null };

export type BProduct = {
  id: string;
  parent_id: string;
  name: string;
  sku: string;
  barcode: string;
  description: string;
  is_variative: boolean;
  brand_id: string;
  brand_name: string;
  main_image_url_full?: string;
  categories: { id: string; name: string; parent_id: string }[] | null;
  measurement_unit: { id: string; name: string; short_name: string } | null;
  shop_measurement_values: { shop_id: string; active_measurement_value: number }[] | null;
  shop_prices: { shop_id: string; retail_price: number; retail_currency: string; supply_price: number }[] | null;
  product_attributes?: { attribute_name?: string; attribute_value?: string; name?: string; value?: string }[] | null;
  supply_price?: number;
};

export type BClient = {
  id: string;
  first_name: string;
  last_name: string;
  middle_name?: string;
  birth_date?: string;
  balance?: number;
  phone_numbers: string[] | null;
};

/** Строка отчёта «Транзакции»: по одной на чек. Время — местное (Баку). */
export type BTransaction = { order_id: string; date: string; order_type: string; shop_id: string };

/** Полная карточка чека: GET /v2/order/{id}. */
export type BOrder = {
  id: string;
  order_number: string;
  order_type: string; // SALE | RETURN | EXCHANGE
  deleted: boolean;
  customer_id: string;
  sold_at: string; // UTC, ISO
  parent_id?: string;
  order_detail: {
    shop_id: string;
    comment?: string;
    total_price: number;
    user?: { id: string; name: string } | null;
    order_items: {
      id: string;
      product_id: string;
      measurement_value: number;
      returned_measurement_value?: number;
      is_returned?: boolean;
      price: number;
      sale_price: number;
      total_price: number;
      discount_amount?: number;
      product?: { name?: string; sku?: string; barcode?: string } | null;
    }[] | null;
  } | null;
};

/** Строка отчёта «Импорты»: товар × приход. Одна и та же пара может прийти в нескольких окнах дат. */
export type BImportRow = {
  date: string; // местное время
  import_id: number | string;
  external_import_id?: string;
  import_name: string;
  supplier_name?: string;
  shop_id: string;
  product_id: string;
  product_name?: string;
  product_sku?: string;
  product_barcode?: string;
  imported_qty: number;
  imported_supply_sum?: number;
};

/** Строка отчёта «Списания». */
export type BWriteOff = {
  write_off_id: string;
  write_off_external_id?: string;
  write_off_name?: string;
  write_off_reason?: string;
  created_at: string; // местное время
  created_by_name?: string;
  shop_id: string;
  product_id: string;
  product_name?: string;
  product_sku?: string;
  product_barcode?: string;
  written_off_measurement_value: number;
  description?: string;
};

export type BillzDump = {
  fetchedAt: string;
  shops: BShop[];
  products: BProduct[];
  categories: BCategory[];
  clients: BClient[];
  transactions: BTransaction[];
  importRows: BImportRow[];
  writeOffs: BWriteOff[];
  orders: BOrder[];
};
