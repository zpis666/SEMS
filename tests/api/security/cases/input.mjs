// ST-05 SQL 注入、ST-06 参数篡改与枚举。数据库探测经 docker exec，口令只经环境变量 MYSQL_PWD 传入容器，不进命令行文本、不打印。
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { readDotEnv } from '../../lib/env.mjs'
import { randomPassword, randomPhone } from '../../lib/client.mjs'
import { rq, nonexistentBag, registerUser, captchaPaced, tokenFor, PHONE_PREFIX } from './context.mjs'

const run = promisify(execFile)
export const DB_CONTAINER = process.env.SEMS_MYSQL_CONTAINER ?? 'sems-v1-mysql'
export const DB_NAME = 'sems'
export const TABLES = ['sys_user', 'station', 'bag', 'bag_order', 'bag_transfer_log', 'disinfect_record', 'maintenance_record', 'inventory_check', 'allocation_order', 'allocation_detail', 'audit_log']

// user: mysql 账号；pwKey: deploy/docker/.env 中的键名（MYSQL_ROOT_PASSWORD / SEMS_APP_DB_PASSWORD）
export async function mysqlExec(user, pwKey, sql) {
  const pw = readDotEnv()[pwKey]
  try {
    const { stdout } = await run('docker', ['exec', '-e', 'MYSQL_PWD', DB_CONTAINER, 'mysql', `-u${user}`, '--batch', '--skip-column-names', DB_NAME, '-e', sql],
      { env: { ...process.env, MYSQL_PWD: pw }, maxBuffer: 16 * 1024 * 1024 })
    return { ok: true, out: stdout.trim() }
  } catch (e) {
    return { ok: false, out: '', err: String(e.stderr ?? e.message ?? e).split(pw).join('***').trim() }
  }
}

export async function rowCounts() {
  const sql = TABLES.map((t) => `SELECT '${t}', COUNT(*) FROM ${t}`).join(' UNION ALL ')
  const r = await mysqlExec('root', 'MYSQL_ROOT_PASSWORD', sql)
  if (!r.ok) throw new Error(`root 计数失败：${r.err}`)
  const map = {}
  for (const line of r.out.split('\n')) { const [t, n] = line.split('\t'); map[t] = Number(n) }
  return map
}

const TEXT_PAYLOADS = ["' OR 1=1--", '" OR ""="', '1; DROP TABLE bag--', 'sleep(5)', '%27', "' UNION SELECT 1,2,3--"]

// 每个列表接口的每个筛选参数（OpenAPI 查询对象）。strict=true 表示必须 3001（白名单/类型校验）
const TARGETS = [
  { id: 'ST-05-01', path: '/users', who: 'plat', params: ['role', 'status', 'phone'] },
  { id: 'ST-05-02', path: '/bags', who: 'plat', params: ['stationId', 'status', 'spec', 'batchNo', 'bagCode'] },
  { id: 'ST-05-03', path: '/bags', who: 'plat', params: ['orderBy'], strict: true },
  { id: 'ST-05-04', path: '/orders', who: 'plat', params: ['orderNo', 'bagCode', 'status', 'orderType', 'overdue', 'stationId', 'beginTime', 'endTime'] },
  { id: 'ST-05-05', path: '/orders/mine', who: 'user', params: ['orderNo', 'bagCode', 'status', 'orderType', 'overdue', 'beginTime', 'endTime'] },
  { id: 'ST-05-06', path: '/audit-logs', who: 'plat', params: ['module', 'action', 'result', 'userId', 'beginTime', 'endTime'] },
  { id: 'ST-05-07', path: '/allocations', who: 'plat', params: ['status', 'stationId'] },
  { id: 'ST-05-08', path: '/stock-records', who: 'plat', params: ['bagCode', 'direction', 'event', 'stationId', 'beginTime', 'endTime'] },
  { id: 'ST-05-09', path: '/disinfections', who: 'plat', params: ['batchNo', 'bagCode', 'result', 'method', 'stationId', 'beginTime', 'endTime'] },
  { id: 'ST-05-10', path: '/inventory-checks', who: 'plat', params: ['stationId'] },
  { id: 'ST-05-11', path: '/maintenance-records', who: 'plat', params: ['type', 'status', 'bagCode', 'beginTime', 'endTime'] },
  { id: 'ST-05-12', path: '/stats/turnover', who: 'plat', params: ['days'], strict: true },
  { id: 'ST-05-13', path: '/stats/order-trend', who: 'plat', params: ['days'], strict: true },
]

export async function runST05(rec, w) {
  let before
  await rec.runCase('ST-05-00', '数据库基线快照（root 只读计数，11 张表）', async (ctx) => {
    before = await rowCounts()
    ctx.expect('表数（information_schema）', 11, Object.keys(before).length)
  }, { endpoint: 'DB (sems)' })

  const tok = { plat: w.plat.token, user: w.userM.token }
  const slowest = { ms: 0 }
  for (const t of TARGETS) {
    const isStrict = Boolean(t.strict)
    await rec.runCase(t.id, `SQL 注入：GET ${t.path} 各筛选/排序参数（${t.params.join(', ')}）`, async (ctx) => {
      for (const p of t.params) {
        for (const v of isStrict ? ["' OR 1=1--", 'sleep(5)'] : TEXT_PAYLOADS) {
          const r = await ctx.send(rq, 'GET', t.path, { token: tok[t.who], query: { [p]: v, pageNum: 1, pageSize: 10 } })
          slowest.ms = Math.max(slowest.ms, r.ms)
          const total = r.data?.total
          const literalNoMatch = r.code === 0 && total === 0 && (r.data?.records ?? []).length === 0
          const ok = isStrict ? r.code === 3001 : r.code === 3001 || literalNoMatch
          ctx.expectTrue(`${p}=${v}：3001 或字面无结果（HTTP ${r.status} code ${r.code}，${r.ms}ms）`, ok && r.ms < 4000)
        }
      }
    }, { endpoint: `GET ${t.path}` })
  }

  await rec.runCase('ST-05-14', '排序白名单：orderBy 注入载荷一律 3001（同接口正常排序仍可用）', async (ctx) => {
    // 白名单格式：字段,asc|desc（SortWhitelist；袋列表可排序字段 createdAt/bagCode/useCount）
    const good = await ctx.send(rq, 'GET', '/bags', { token: tok.plat, query: { orderBy: 'createdAt,desc', pageNum: 1, pageSize: 5 } })
    ctx.expect('合法排序 code 0', 0, good.code)
    for (const v of ['bag_code;DROP TABLE bag', 'createdAt,desc;DROP TABLE bag', 'id desc,(SELECT SLEEP(5))', 'created_at,desc', '1 OR 1=1']) {
      const r = await ctx.send(rq, 'GET', '/bags', { token: tok.plat, query: { orderBy: v, pageNum: 1, pageSize: 5 } })
      ctx.expectTrue(`orderBy=${v}：3001（${r.ms}ms）`, r.code === 3001 && r.ms < 4000)
    }
  }, { endpoint: 'GET /bags' })

  await rec.runCase('ST-05-99', '数据库完整性：表数仍为 11；各表行数不减少；无 DROP/TRUNCATE 痕迹', async (ctx) => {
    const after = await rowCounts()
    ctx.expect('表数仍为 11', 11, Object.keys(after).length)
    const shrunk = TABLES.filter((t) => after[t] < before[t]).map((t) => ({ table: t, before: before[t], after: after[t] }))
    ctx.expect('行数不减少（并发造数只增不减）', [], shrunk)
    const sys = await mysqlExec('root', 'MYSQL_ROOT_PASSWORD', 'SELECT COUNT(*) FROM sys_user WHERE phone IS NULL')
    ctx.expect('sys_user 无空手机号（注入未改写用户数据）', '0', sys.out)
    ctx.expect('最慢单次响应（ms）< 4000', true, slowest.ms < 4000)
  }, { endpoint: 'DB (sems)' })
}

// ST-06 参数篡改与枚举
export async function runST06(rec, w) {
  const plat = w.plat.token
  const stA = w.stA.id

  await rec.runCase('ST-06-01', '非法枚举值一律 3001：orderType、spec、method、status', async (ctx) => {
    const a = await ctx.send(rq, 'POST', '/orders', { token: w.userM.token, body: { bagCode: nonexistentBag(), orderType: 'XYZ', clientRequestId: randomUUID() } })
    ctx.expect('orderType=XYZ → 3001', 3001, a.code)
    const b = await ctx.send(rq, 'POST', '/bags/batch', { token: plat, body: { stationId: stA, spec: 'XL', count: 1 } })
    ctx.expect('spec=XL → 3001', 3001, b.code)
    const c = await ctx.send(rq, 'POST', '/disinfections', { token: w.staffA.token, body: { method: 'LASER', items: [] } })
    ctx.expect('method=LASER → 3001', 3001, c.code)
    const d = await ctx.send(rq, 'GET', '/users', { token: plat, query: { role: 'ROOT', pageNum: 1, pageSize: 10 } })
    ctx.expect('role=ROOT → 3001', 3001, d.code)
  }, { endpoint: ['POST /orders', 'POST /bags/batch', 'POST /disinfections', 'GET /users'] })

  await rec.runCase('ST-06-02', '超长字符串与越界数量：昵称 25/2000 字符、建档 count=0/201 → 3001', async (ctx) => {
    const a = await ctx.send(rq, 'PUT', '/users/me', { token: w.userM.token, body: { nickname: 'x'.repeat(25) } })
    ctx.expect('昵称 25 字符 → 3001', 3001, a.code)
    const b = await ctx.send(rq, 'PUT', '/users/me', { token: w.userM.token, body: { nickname: 'x'.repeat(2000) } })
    ctx.expect('昵称 2000 字符 → 3001', 3001, b.code)
    const c = await ctx.send(rq, 'POST', '/bags/batch', { token: plat, body: { stationId: stA, spec: 'M', count: 0 } })
    ctx.expect('count=0 → 3001', 3001, c.code)
    const d = await ctx.send(rq, 'POST', '/bags/batch', { token: plat, body: { stationId: stA, spec: 'M', count: 201 } })
    ctx.expect('count=201（C-08 上限 200）→ 3001', 3001, d.code)
  }, { endpoint: ['PUT /users/me', 'POST /bags/batch'] })

  await rec.runCase('ST-06-03', '负数与超大 id：-1、整数溢出 → 3001 或 3002（不得 5000）', async (ctx) => {
    const a = await ctx.send(rq, 'GET', '/stations/-1/inventory', { token: plat })
    ctx.expectTrue(`stations/-1/inventory：HTTP ${a.status} code ${a.code}`, [3001, 3002].includes(a.code) && a.status < 500)
    const b = await ctx.send(rq, 'GET', '/bags', { token: plat, query: { stationId: '99999999999999999999', pageNum: 1, pageSize: 10 } })
    ctx.expect('stationId 超 int64 → 3001', 3001, b.code)
  }, { endpoint: ['GET /stations/{id}/inventory', 'GET /bags'] })

  await rec.runCase('ST-06-04', '分页越界：pageSize=101/0/-1 → 3001（C-09 上限 100）', async (ctx) => {
    for (const ps of [101, 0, -1]) {
      const r = await ctx.send(rq, 'GET', '/users', { token: plat, query: { pageNum: 1, pageSize: ps } })
      ctx.expect(`pageSize=${ps} → 3001`, 3001, r.code)
    }
  }, { endpoint: 'GET /users' })

  // 袋码校验位：基线 10.1 四个测试向量（应通过格式校验，不应为 3001）与模 31 校验位篡改（必须 3001）
  const vectors = ['SJB-L-2609-00001-5', 'SJB-M-2609-00002-G', 'SJB-S-2611-00123-N', 'SJB-L-2612-99999-E']
  await rec.runCase('ST-06-05', '袋码校验位：四个基线测试向量通过格式校验；篡改校验位 → 3001（查库前拒绝）', async (ctx) => {
    for (const v of vectors) {
      const r = await ctx.send(rq, 'GET', `/bags/${v}`, { token: w.userB.token })
      ctx.expectTrue(`${v}：通过校验（非 3001，实际 code ${r.code}）`, r.code !== 3001)
    }
    for (const v of vectors) {
      const bad = v.slice(0, -1) + (v.endsWith('0') ? '1' : '0')
      const r = await ctx.send(rq, 'GET', `/bags/${bad}`, { token: w.userB.token })
      ctx.expect(`${bad}：篡改校验位 → 3001`, 3001, r.code)
    }
  }, { endpoint: 'GET /bags/{bagCode}' })

  // 连续枚举 70 个袋码：每用户每分钟 60 次查袋（C-14），第 61 次起 5001
  const enumUser = await registerUser('enum')
  await rec.runCase('ST-06-06', '连续枚举 70 个袋码：前 60 次 3002，第 61 次起 5001（HTTP 429）', async (ctx) => {
    for (let i = 1; i <= 70; i += 1) {
      const code = nonexistentBag(i)
      const r = await ctx.send(rq, 'GET', `/bags/${code}`, { token: enumUser.token })
      if (i <= 60) ctx.expectTrue(`第 ${i} 次：3002`, r.code === 3002)
      else ctx.expectTrue(`第 ${i} 次：5001 且 HTTP 429`, r.code === 5001 && r.status === 429)
    }
  }, { endpoint: 'GET /bags/{bagCode}' })

  // JSON 类型错配
  await rec.runCase('ST-06-07', 'JSON 类型错配：数值字段传字符串 → 3001', async (ctx) => {
    const r = await ctx.send(rq, 'POST', '/bags/batch', { token: plat, body: { stationId: 'abc', spec: 'M', count: 'x' } })
    ctx.expect('code 3001', 3001, r.code)
    const s = await ctx.send(rq, 'POST', '/allocations', { token: plat, body: { fromStationId: 'one', toStationId: stA, plannedCount: 'two' } })
    ctx.expect('调拨单类型错配 → 3001', 3001, s.code)
  }, { endpoint: ['POST /bags/batch', 'POST /allocations'] })

  // 赋值攻击（mass-assignment）：注册与改资料时附带 role/status/stationId，必须被忽略
  await rec.runCase('ST-06-08', '赋值攻击：注册附带 role/status/stationId 被忽略；改资料附带 role 被忽略', async (ctx) => {
    const phone = randomPhone(PHONE_PREFIX)
    const password = randomPassword()
    const c = await captchaPaced()
    const reg = await ctx.send(rq, 'POST', '/auth/register', {
      body: { phone, password, nickname: 'sec-mass', captchaId: c.captchaId, captchaCode: c.captchaCode, role: 'PLATFORM_ADMIN', status: 'DISABLED', stationId: stA },
    })
    ctx.expect('注册 code 0', 0, reg.code)
    const s = await tokenFor(phone, password)
    const me = await ctx.send(rq, 'GET', '/users/me', { token: s.token })
    ctx.expect('角色为 USER', 'USER', me.data?.role)
    ctx.expect('状态为 ENABLED', 'ENABLED', me.data?.status)
    const up = await ctx.send(rq, 'PUT', '/users/me', { token: w.userM.token, body: { nickname: 'sec-m2', role: 'PLATFORM_ADMIN', status: 'DISABLED' } })
    ctx.expect('改资料 code 0', 0, up.code)
    const me2 = await ctx.send(rq, 'GET', '/users/me', { token: w.userM.token })
    ctx.expect('改资料后角色仍为 USER、状态仍为 ENABLED', { role: 'USER', status: 'ENABLED' }, { role: me2.data?.role, status: me2.data?.status })
  }, { endpoint: ['POST /auth/register', 'PUT /users/me', 'GET /users/me'] })

  await rec.runCase('ST-06-09', '未知查询参数被忽略（基线 6：未知参数忽略）', async (ctx) => {
    const r = await ctx.send(rq, 'GET', '/bags', { token: plat, query: { foo: 'bar', pageNum: 1, pageSize: 5 } })
    ctx.expect('code 0', 0, r.code)
  }, { endpoint: 'GET /bags' })
}
