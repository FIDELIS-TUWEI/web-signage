import base from "@pulse/eslint-config/base";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  ...base,
  reactHooks.configs.flat["recommended-latest"] ?? reactHooks.configs["recommended-latest"],
  { ignores: [] },
];
