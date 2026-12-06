// Все тексты интерфейса вынесены сюда, чтобы позже добавить узбекский.
export const t = {
  appName: "Склад и продажи",
  nav: { home: "Главная", sell: "Продажа", sales: "Продажи", products: "Товары", stock: "Остатки", receipt: "Приход", adjust: "Корректировка", journal: "Журнал", catalog: "Справочники", users: "Пользователи", settings: "Настройки", logout: "Выйти" },
  movementType: { sale: "Продажа", sale_cancel: "Отмена продажи", receipt: "Приход", adjustment: "Корректировка", write_off: "Списание", initial_import: "Начальный остаток", sale_return: "Возврат" } as Record<string, string>,
};
export const fmtMoney = (v: unknown) => Number(v).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₼";
export const fmtQty = (v: unknown) => Number(v).toLocaleString("ru-RU", { maximumFractionDigits: 3 });
export const fmtDate = (d: Date) => d.toLocaleString("ru-RU", { timeZone: "Asia/Baku" });
