import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// GitHub Pages serves project sites from /<repo>/. Locally we want /.
const base = process.env.GITHUB_ACTIONS ? "/wahi/" : "/";

export default defineConfig({
  base,
  plugins: [react()],
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
