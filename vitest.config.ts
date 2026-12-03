import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**"],
      // index.ts solo orquesta (red, mail, disco): se prueba corriéndolo, no con tests unitarios
      exclude: ["src/index.ts"],
      reporter: ["text", "json-summary"],
      // Si la cobertura baja de esto, el CI falla
      thresholds: { lines: 85, functions: 80, branches: 75 },
    },
  },
});
