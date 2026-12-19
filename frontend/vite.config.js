import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 开发期代理到本机后端（8080）；生产由 Nginx 反代，见 SDS 11.4
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: false,
      },
      '/ws': {
        target: 'ws://127.0.0.1:8080',
        ws: true,
      },
    },
  },
  build: {
    // Element Plus 按基线全量引入（入口引入完整样式），独立分包约 1MB，属预期
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      output: {
        // 大型依赖独立分包，便于缓存与按需分析
        manualChunks(id) {
          if (id.includes('/node_modules/element-plus/') || id.includes('/node_modules/@element-plus/')) {
            return 'element-plus'
          }
          if (id.includes('/node_modules/echarts/') || id.includes('/node_modules/zrender/')) {
            return 'echarts'
          }
          // GSAP 核心与常用插件（utils/gsap.js 引入的那几个）单独分包；
          // 其余场景插件由 motionScene.js 动态 import，自然落在各自的路由分包里
          if (id.includes('/node_modules/gsap/')) {
            const file = id.slice(id.lastIndexOf('/') + 1)
            const core = ['gsap-core', 'CSSPlugin', 'CustomEase', 'Flip', 'Observer', 'ScrollToPlugin', 'ScrollTrigger']
            if (core.some((name) => file === `${name}.js` || file === `${name}.min.js`)) return 'gsap'
          }
          return undefined
        },
      },
    },
  },
  // Vitest 配置写在同一文件（SDS 12.2 UT-FE）
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.js'],
  },
})
