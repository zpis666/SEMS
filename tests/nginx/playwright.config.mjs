// T4 闭环冒烟的 Playwright 配置（经 Nginx：https://localhost:18443，仅本拓扑忽略自签证书）。
// 依赖取自 frontend/node_modules（tests/nginx 不另建依赖树），故以相对路径引用同一份 @playwright/test。
// 由 verify.mjs 调用：node frontend/node_modules/playwright/cli.js test -c tests/nginx/playwright.config.mjs
import { defineConfig } from '../../frontend/node_modules/@playwright/test/index.mjs'

export default defineConfig({
  testDir: '.',
  testMatch: 'smoke.spec.mjs',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // 登录与取袋限流（C-22 与 C-14）时单个用例可能等待 65 秒，超时放宽
  timeout: 900_000,
  expect: { timeout: 15_000 },
  outputDir: process.env.SEMS_NGX_PW_OUT ?? '../evidence/nginx/playwright-output',
  reporter: [
    ['list'],
    ['json', { outputFile: process.env.SEMS_NGX_PW_JSON ?? '../evidence/nginx/playwright-results.json' }],
  ],
  use: {
    baseURL: process.env.SEMS_NGX_BASE_URL ?? 'https://localhost:18443',
    ignoreHTTPSErrors: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    deviceScaleFactor: 1,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    // 截图由 smoke.spec.mjs 自行落盘到 文档/测试附件；trace 含请求头与口令输入，关闭以免入证据
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
})
