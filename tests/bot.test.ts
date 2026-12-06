import { describe, it, expect } from "vitest";
import { parseAllowedIds, parseQty, parseDiscount } from "../bot/logic";

describe("бот: разбор ввода", () => {
  it("разрешённые ID", () => {
    expect([...parseAllowedIds("123, 456;789 abc")]).toEqual([123, 456, 789]);
    expect(parseAllowedIds(undefined).size).toBe(0);
  });
  it("количество", () => {
    expect(parseQty("2", false)).toBe("2");
    expect(parseQty("1,5", false)).toBeNull();
    expect(parseQty("1,5", true)).toBe("1.5");
    expect(parseQty("0", true)).toBeNull();
    expect(parseQty("-1", false)).toBeNull();
    expect(parseQty("abc", false)).toBeNull();
  });
  it("скидка", () => {
    expect(parseDiscount("0")).toBeNull();
    expect(parseDiscount("нет")).toBeNull();
    expect(parseDiscount("10%")).toEqual({ type: "percent", value: "10" });
    expect(parseDiscount("12,5 %")).toEqual({ type: "percent", value: "12.5" });
    expect(parseDiscount("5")).toEqual({ type: "amount", value: "5" });
    expect(parseDiscount("3.50 azn")).toEqual({ type: "amount", value: "3.50" });
    expect(parseDiscount("много")).toBeUndefined();
  });
});
