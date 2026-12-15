import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

function asList(config) {
  if (!config) return [];
  return Array.isArray(config) ? config : [config];
}

const eslintConfig = defineConfig([
  ...asList(nextVitals),
  ...asList(nextTs),
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
