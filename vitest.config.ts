import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://billz:billz@localhost:5432/billz_test" },
    fileParallelism: false,
    testTimeout: 20000,
  },
});
