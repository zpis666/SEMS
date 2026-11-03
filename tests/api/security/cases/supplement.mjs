// 补充项：数据库权限（NFR-SEC-09）、仓库敏感信息扫描（git grep）、审计覆盖与入参脱敏（NFR-SEC-08/09）、密码策略（NFR-SEC-15 / C-18）。
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomPassword, randomPhone } from '../../lib/client.mjs'
import { ROOT } from '../../lib/env.mjs'
import { rq, captchaPaced, auditRows, waitAudit, PHONE_PREFIX } from './context.mjs'
import { mysqlExec } from './input.mjs'
import { gitGrep } from './exposure.mjs'

const execGit = promisify(execFile)

export async function run(rec, w) {
  // ---------- (a) 数据库权限：sems_app 不得删除/修改日志与袋表（NFR-SEC-09） ----------
  // 探测语句均带 WHERE 1=0：即使权限被误授予也不改动任何行，避免破坏共享库。
  await rec.runCase('SUP-DB-01', 'sems_app 连接正常（正对照）：SELECT COUNT(*) FROM bag 成功', async (ctx) => {
    const r = await mysqlExec('sems_app', 'SEMS_APP_DB_PASSWORD', 'SELECT COUNT(*) FROM bag')
    ctx.expect('查询成功', true, r.ok && /^\d+$/.test(r.out))
    ctx.expect('连接失败信息（应为空）', '', r.ok ? '' : r.err.slice(0, 200))
  }, { endpoint: 'DB (sems)' })

  const probes = [
    ['SUP-DB-02', 'DELETE FROM bag WHERE 1=0'],
    ['SUP-DB-03', 'DELETE FROM audit_log WHERE 1=0'],
    ['SUP-DB-04', 'UPDATE audit_log SET id = id WHERE 1=0'],
    ['SUP-DB-05', 'UPDATE bag_transfer_log SET id = id WHERE 1=0'],
  ]
  for (const [id, sql] of probes) {
    await rec.runCase(id, `sems_app 执行 ${sql.split(' WHERE')[0]}（WHERE 1=0 探测）→ 必须被拒（1142）`, async (ctx) => {
      const r = await mysqlExec('sems_app', 'SEMS_APP_DB_PASSWORD', sql)
      ctx.expect('执行失败（被拒）', false, r.ok)
      ctx.expectTrue('错误为权限拒绝（1142 / command denied）', !r.ok && /1142|command denied/i.test(r.err))
    }, { endpoint: 'DB (sems)' })
  }

  // ---------- (b) 仓库敏感信息扫描（只列文件名，不打印命中内容） ----------
  await rec.runCase('SUP-REPO-01', '仓库：.env 与运行期密钥文件未被跟踪；无私钥头；无 JWT 密钥形态的长字面量（git grep -l，只列文件名）', async (ctx) => {
    const tracked = await execGit('git', ['ls-files', '--', 'deploy/docker/.env', 'tests/.local', 'tests/evidence'], { cwd: ROOT })
    ctx.expect('被跟踪的 .env / 本地账号 / 证据文件（应为空）', '', tracked.stdout.trim())
    const priv = await gitGrep('-E', 'BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY', ['.'])
    ctx.expect('私钥头命中的文件数', 0, priv.length)
    const jwt = await gitGrep('-E', "SEMS_JWT_SECRET[[:space:]]*[:=][[:space:]]*['\"]?[A-Za-z0-9+/=_-]{32,}", ['.'])
    ctx.expect('JWT 密钥形态字面量命中数', 0, jwt.length)
    const pwd = await gitGrep('-i', "(password|passwd)[[:space:]]*[:=][[:space:]]*['\"][^'\" ]{6,}['\"]", ['.'])
    const outside = pwd.map((l) => l.split(':')[0]).filter((f) => !/^(tests\/|文档\/|开发计划\/|backend\/src\/test\/|frontend\/(tests?|e2e)\/)/.test(f))
    ctx.expect('口令字面量出现在生产代码/配置中的文件（应为空；测试与文档另列）', [], [...new Set(outside)])
    ctx.record({ request: { method: 'GIT', url: 'git grep -l password/passwd literals', headers: {}, body: undefined }, status: 0, body: { filesInTestsOrDocs: [...new Set(pwd.map((l) => l.split(':')[0]))].filter((f) => !outside.includes(f)) } })
  }, { endpoint: 'static' })

  // ---------- (c) 审计覆盖与入参脱敏 ----------
  const since = w.startedAt
  await rec.runCase('SUP-AUD-01', '写操作成功后审计可查（建站、建档、建用户、调拨、停用、重置、改密）', async (ctx) => {
    const rows = await waitAudit(() => auditRows({ token: w.plat.token, userId: w.plat.id, result: 'SUCCESS', beginTime: since }), 1)
    const need = [
      ['POST', /^\/api\/v1\/stations$/],
      ['POST', /^\/api\/v1\/users$/],
      ['POST', /^\/api\/v1\/bags\/batch$/],
      ['POST', /^\/api\/v1\/allocations$/],
      ['PUT', /^\/api\/v1\/users\/\d+\/status$/],
      ['POST', /^\/api\/v1\/users\/\d+\/password-reset$/],
    ]
    for (const [m, re] of need) {
      const n = rows.filter((x) => x.httpMethod === m && re.test(x.requestUri?.split('?')[0] ?? '') && x.userId === w.plat.id).length
      ctx.expectTrue(`${m} ${re.source.slice(4, 40)} 有 SUCCESS 审计（${n} 条）`, n >= 1)
    }
  }, { endpoint: 'GET /audit-logs' })

  await rec.runCase('SUP-AUD-02', '入参脱敏：建用户审计的 paramsMasked 不含手机号明文；登录失败审计的 paramsMasked 不含口令明文', async (ctx) => {
    const rows = await waitAudit(() => auditRows({ token: w.plat.token, userId: w.plat.id, result: 'SUCCESS', beginTime: since }), 1)
    const create = rows.filter((x) => x.httpMethod === 'POST' && x.requestUri === '/api/v1/users' && x.userId === w.plat.id)
    ctx.expectTrue('存在建用户审计行', create.length >= 1)
    const pm = create[0]?.paramsMasked ?? ''
    ctx.expect('建用户审计 paramsMasked 不含手机号明文', false, pm.includes(w.staffA.phone))
    const fails = await waitAudit(() => auditRows({ result: 'FAIL', beginTime: since, token: w.plat.token, pages: 3 }), 1)
    const login = fails.filter((x) => x.requestUri === '/api/v1/auth/login')
    ctx.expectTrue('存在登录失败审计行（ST-07 产生）', login.length >= 1)
    ctx.expect('登录失败审计 paramsMasked 不含错误口令字面量 WrongPass1', false, login.some((x) => (x.paramsMasked ?? '').includes('WrongPass1')))
  }, { endpoint: 'GET /audit-logs' })

  // ---------- (d) 密码策略（C-18：8~32 位，含字母与数字） ----------
  const weak = [
    ['7 位（含字母与数字）', 'Ab12345'],
    ['纯数字 8 位', '12345678'],
    ['纯字母 8 位', 'abcdefgh'],
    ['33 位（超长）', `Aa1${'b'.repeat(30)}`],
  ]
  for (const [i, [label, pw]] of weak.entries()) {
    await rec.runCase(`SUP-PWD-0${i + 1}`, `注册弱口令：${label} → 3001`, async (ctx) => {
      const c = await captchaPaced()
      const r = await ctx.send(rq, 'POST', '/auth/register', { body: { phone: randomPhone(PHONE_PREFIX), password: pw, nickname: 'sec-weak', captchaId: c.captchaId, captchaCode: c.captchaCode } })
      ctx.expect('code 3001（不得创建账号）', 3001, r.code)
    }, { endpoint: 'POST /auth/register' })
  }

  await rec.runCase('SUP-PWD-05', '改密弱口令（纯字母）→ 3001；正对照：8 位字母+数字注册成功', async (ctx) => {
    const r = await ctx.send(rq, 'PUT', '/users/me/password', { token: w.userM.token, body: { oldPassword: w.userM.password, newPassword: 'abcdefgh' } })
    ctx.expect('改密弱口令 code 3001', 3001, r.code)
    const c = await captchaPaced()
    const ok = await ctx.send(rq, 'POST', '/auth/register', { body: { phone: randomPhone(PHONE_PREFIX), password: randomPassword(), nickname: 'sec-ok', captchaId: c.captchaId, captchaCode: c.captchaCode } })
    ctx.expect('合规口令注册 code 0', 0, ok.code)
  }, { endpoint: ['PUT /users/me/password', 'POST /auth/register'] })
}
