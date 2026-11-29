import pluginVue from "eslint-plugin-vue";
import {
  defineConfigWithVueTs,
  vueTsConfigs,
} from "@vue/eslint-config-typescript";
import prettier from "eslint-config-prettier";
import prettierPlugin from "eslint-plugin-prettier";

export default defineConfigWithVueTs(
  {
    ignores: ["dist/**", "node_modules/**", "public/hls/**"],
  },
  pluginVue.configs["flat/strongly-recommended"],
  vueTsConfigs.recommended,
  vueTsConfigs.eslintRecommended,
  prettier,
  {
    plugins: { prettier: prettierPlugin },
    rules: {
      "prettier/prettier": ["warn", { trailingComma: "es5" }],
      "vue/multi-word-component-names": "off",
      "vue/no-multiple-template-root": "off",
    },
  }
);
