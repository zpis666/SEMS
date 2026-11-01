// Playwright 配置（SDS 12.6 FT-01~FT-10；任务书 F3 第 1 节）
// 后端需先手动启动（8080，总计划第 3 节），由 globalSetup 检查；Vite（5173）由 webServer 启动，已在运行则复用。
import { defineConfig } from '@playwright/test'

const BASE_URL = 'http://127.0.0.1:5173'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  // 三端共用同一数据库，串行执行，避免用例互相干扰（任务书 F3 第 1 节）
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // 登录与取袋限流（C-14）时单个用例可能等待 65 秒，超时放宽
  timeout: 300_000,
  expect: { timeout: 10_000 },
  globalSetup: './e2e/global-setup.js',
  reporter: [['list']],
  outputDir: './test-results',
  use: {
    baseURL: BASE_URL,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    deviceScaleFactor: 1,
    // 操作与导航设上限，失败时给出具体定位信息，而不是挂到整体超时
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
    },
    {
      name: 'mobile',
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
