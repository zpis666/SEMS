// D-SEC-01 复现：匿名（无令牌）请求被拒（1001）后，审计行的 user_id 是否被记到同一工作线程上残留的已认证用户名下。
// 机制：AuthInterceptor 认证通过后即 CurrentUser.set，随后可能因 1006/2001/5001 抛出；preHandle 抛异常时该拦截器的
// afterCompletion 不会执行，ThreadLocal 残留，下一个落在同一线程的匿名请求被审计成该用户。
//
// 用法（安全测试实例 8082、Redis 库 1，已启动；仓库根目录）：
//   node tests/api/security/repro/d-sec-01-anon-audit-owner.mjs --mode=concurrent   # 并发：40 次 2001 + 40 次匿名，3 轮（可稳定复现）
//   node tests/api/security/repro/d-sec-01-anon-audit-owner.mjs --mode=sequential   # 顺序交替 10 次（很少复现，作对照）
//   --wait=65  开头等待 65 秒，用于紧接着跑完安全套件时避开验证码限流窗口（默认 0）
// 期望（SDS 7.6.3）：匿名拒绝的审计 user_id 为空。退出码：0 = 未复现，1 = 复现（缺陷存在）。
process.env.SEMS_BASE_URL ??= 'http://127.0.0.1:8082'
process.env.SEMS_REDIS_DB ??= '1'

const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const mode = arg('mode', 'concurrent')
const wait = Number(arg('wait', '0'))
if (wait > 0) await new Promise((r) => setTimeout(r, wait * 1000))

const { request } = await import('../../lib/client.mjs')
const { getAccount } = await import('../../lib/accounts.mjs')
const { registerUser, tokenFor, rq } = await import('../cases/context.mjs')

const user = await registerUser('repro')
const sec = getAccount('sec-admin')
const admin = await tokenFor(sec.phone, sec.password)
const first = await rq('GET', '/audit-logs', { token: admin.token, query: { pageNum: 1, pageSize: 1 } })
const mark = first.data?.records?.[0]?.id ?? 0

const rounds = mode === 'concurrent' ? 3 : 10
const width = mode === 'concurrent' ? 40 : 1
for (let r = 0; r < rounds; r += 1) {
  // 普通用户调平台接口 → 2001（拦截器已 set 当前用户）；紧接着匿名请求 → 1001
  await Promise.all(Array.from({ length: width }, () => request('POST', '/stations', { token: user.token, body: {} })))
  await Promise.all(Array.from({ length: width }, () => request('GET', '/bags', {})))
}
await new Promise((r) => setTimeout(r, 3000)) // 审计异步写入

const rows = []
for (let p = 1; p <= 5; p += 1) {
  const page = await rq('GET', '/audit-logs', { token: admin.token, query: { result: 'DENIED', pageNum: p, pageSize: 100 } })
  rows.push(...(page.data?.records ?? []))
  if (p * 100 >= (page.data?.total ?? 0)) break
}
const anon = rows.filter((x) => x.id > mark && x.requestUri === '/api/v1/bags' && x.errorCode === 1001)
const misowned = anon.filter((x) => x.userId != null)
console.log(`模式 ${mode}：匿名 1001 审计 ${anon.length} 条，user_id 非空 ${misowned.length} 条，归属 user_id：${[...new Set(misowned.map((x) => x.userId))].join(',') || '无'}（发起 2001 的用户 id：${user.id}）`)
process.exitCode = misowned.length > 0 ? 1 : 0
