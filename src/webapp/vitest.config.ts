import { defineConfig } from "vitest/config";

import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
	resolve: {
		alias: {
			"@": resolve(__dirname, "./src"),
		},
	},
	test: {
		environment: "jsdom",
		include: ["src/**/*.test.{ts,tsx}", "lint/**/*.test.ts"],
		exclude: ["tests/e2e/**"],
		setupFiles: ["./src/vitest.setup.ts"],
		coverage: {
			provider: "v8",
			reporter: ["text", "text-summary", "cobertura", "html"],
			include: ["src/**/*.{ts,tsx}"],
			exclude: [
				"**/*.test.{ts,tsx}",
				"**/*.test-support.{ts,tsx}",
				"**/*.d.ts",
				"src/test-utils/**",
				"src/vitest.setup.ts",
				"src/lib/api/generated/**",
				"src/routeTree.gen.ts",
				"lint/**",
			],
		},
	},
});
