import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'

// flat config；未引入 @eslint/js（任务书未列该依赖），核心规则逐条显式声明
export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'playwright-report/**', 'test-results/**'],
  },
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.{js,mjs,cjs,vue}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': 'error',
      'no-undef': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      // SDS 10.1、2.7：禁止 v-html（XSS 防护，7.1.5 残余风险依赖此约束）
      'vue/no-v-html': 'error',
      // 管理端页面名以 PG 编号区分，单词组件名不强制
      'vue/multi-word-component-names': 'off',
    },
  },
]
