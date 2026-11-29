import nextVitals from "eslint-config-next/core-web-vitals";
import base from "@signage/eslint-config/base";

// Shared base last so the typescript-eslint parser wins over Next's default parser.
export default [...nextVitals, ...base, { ignores: [".next/**", "next-env.d.ts"] }];
