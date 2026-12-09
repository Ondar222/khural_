import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import prettier from "eslint-config-prettier";

export default [
  {
    ignores: ["dist/**", ".next/**", "node_modules/**", "public/**", "_tmp_*"],
  },
  js.configs.recommended,
  prettier,
  {
    files: ["**/*.{js,jsx,cjs}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.es2021,
      },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      react,
      "react-hooks": reactHooks,
    },
    settings: {
      react: { version: "detect" },
    },
    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // Keep lint useful but non-blocking for now (project has legacy code).
      "no-unused-vars": "warn",
      "no-empty": ["warn", { allowEmptyCatch: true }],
      "no-irregular-whitespace": "warn",
      "no-constant-binary-expression": "warn",
      "no-constant-condition": "warn",
      "react/no-unescaped-entities": "off",
      "react-hooks/rules-of-hooks": "warn",
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
    },
  },
  {
    // Node-скрипты (сборка/импорт данных) и серверный код Next.js используют
    // Node.js API (process, console, fetch, setTimeout и т.д.). Мерджим с браузерными
    // глобалами, т.к. клиентские компоненты Next.js живут в app/ и src/.
    files: [
      "**/*.cjs",
      "**/*.mjs",
      "scripts/**/*.js",
      "scripts/**/*.mjs",
      "src/server/**/*.{js,jsx}",
      "src/env.js",
      "app/**/*.{js,jsx}",
      "next.config.mjs",
      "eslint.config.js",
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2021,
        ...globals.node,
      },
    },
  },
];
