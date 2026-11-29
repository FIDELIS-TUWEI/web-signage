import base from "@pulse/eslint-config/base";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  ...base,
  reactHooks.configs.flat["recommended-latest"] ?? reactHooks.configs["recommended-latest"],
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { Buffer: "readonly", console: "readonly", process: "readonly" } },
  },
  {
    ignores: [
      "dist/**",
      "android/**",
      ".expo/**",
      "*.config.js",
      "babel.config.js",
      "metro.config.js",
      "jest.config.js",
      "plugins/**",
      "modules/*/android/**",
    ],
  },
];
