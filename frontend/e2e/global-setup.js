// 运行前检查：后端必须已在 127.0.0.1:8080 运行（总计划第 3 节，不由 Playwright 启动）。
// 不通过时直接给出明确提示，避免每个用例各自超时。
const HEALTH_URL = 'http://127.0.0.1:8080/api/health'

export default async function globalSetup() {
  let res
  try {
    res = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(5000) })
  } catch {
    throw new Error('后端未运行：请先在 backend\\ 下执行 .\\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=dev"（8080）')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok || body?.status !== 'UP') {
    throw new Error(`后端健康检查未通过（HTTP ${res.status}）`)
  }
}
