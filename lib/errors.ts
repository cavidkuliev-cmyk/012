export class AppError extends Error {
  constructor(message: string, public status = 400, public details?: unknown) {
    super(message);
  }
}
export class InsufficientStockError extends AppError {
  constructor(public lines: { productId: string; name: string; requested: string; available: string }[]) {
    super("Недостаточно остатка", 409, lines);
  }
}
