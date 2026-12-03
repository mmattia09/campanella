import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Server modules import "server-only", which throws outside React Server Components.
      "server-only": fileURLToPath(new URL("./src/lib/__tests__/stubs/empty.ts", import.meta.url)),
    },
  },
  test: { include: ["src/**/*.test.ts"], env: { TZ: "UTC", AUTH_SECRET: "test-secret-test-secret-test-secret-123", BASE_URL: "https://campanella.example.com" } },
});
