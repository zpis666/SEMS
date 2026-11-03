// 03-站点：站点列表与可见性、新建/修改、启停（停用前置 4011）、库存与预警（数据权限 2002）。
import { randomInt } from 'node:crypto'
import { query } from './_db.mjs'
import { expectErr, expectOk, findStation, newUser, send } from './_common.mjs'

const rand6 = () => String(randomInt(1_000_000)).padStart(6, '0')

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token

  c('API-站点-01', '站点列表（平台）：含 ST001/ST002/本轮 C/D，可见停用站点，含可用库存字段', async (ctx) => {
    const r = await send(ctx, 'GET', '/stations', { token: P() })
    expectOk(ctx, '站点列表', r)
    const codes = (r.data ?? []).map((s) => s.stationCode)
    for (const code of ['ST001', 'ST002', world.stationC.code, world.stationD.code]) {
      ctx.expectTrue(`包含 ${code}`, codes.includes(code))
    }
    const d = r.data.find((s) => s.stationCode === world.stationD.code)
    ctx.expect('站点 D 为 DISABLED', 'DISABLED', d?.status)
    ctx.expectTrue('每条含 available 数值', (r.data ?? []).every((s) => typeof s.available === 'number'))
  }, { endpoint: 'GET /api/v1/stations' })

  c('API-站点-02', '站点列表（用户）：只见启用站点', async (ctx) => {
    S.user = await newUser(ctx, { nickname: '站点可见性' })
    const r = await send(ctx, 'GET', '/stations', { token: S.user.token })
    expectOk(ctx, '用户站点列表', r)
    const codes = (r.data ?? []).map((s) => s.stationCode)
    ctx.expectTrue('包含启用站点 ST001', codes.includes('ST001'))
    ctx.expectTrue('不包含停用站点 D', !codes.includes(world.stationD.code))
    ctx.expect('全部为 ENABLED', true, (r.data ?? []).every((s) => s.status === 'ENABLED'))
  }, { endpoint: 'GET /api/v1/stations' })

  c('API-站点-03', '新建站点 E（启用）', async (ctx) => {
    const sfx = rand6()
    S.e = { code: `AE${sfx}`, name: `api-站点E-${sfx}` }
    const r = await send(ctx, 'POST', '/stations', { token: P(), body: { stationCode: S.e.code, name: S.e.name, address: '旧地址', openHours: '09:00-21:00', warnThreshold: 3 } })
    expectOk(ctx, '新建', r)
    const found = await findStation(ctx, P(), S.e.code)
    ctx.expect('状态 ENABLED', 'ENABLED', found?.status)
    S.e.id = found?.id
  }, { endpoint: 'POST /api/v1/stations' })

  c('API-站点-04', '新建站点：站点名重复 → 3003（409）', async (ctx) => {
    const r = await send(ctx, 'POST', '/stations', { token: P(), body: { stationCode: `AX${rand6()}`, name: S.e.name, address: 'x', openHours: '', warnThreshold: 1 } })
    expectErr(ctx, '站点名重复', r, 409, 3003)
  }, { endpoint: 'POST /api/v1/stations' })

  c('API-站点-05', '新建站点：预警阈值为负 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', '/stations', { token: P(), body: { stationCode: `AY${rand6()}`, name: `api-负阈值-${rand6()}`, address: 'x', openHours: '', warnThreshold: -1 } })
    expectErr(ctx, '负阈值', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/stations' })

  c('API-站点-06', '新建站点：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'POST', '/stations', { token: world.eastAdmin.token, body: { stationCode: `AZ${rand6()}`, name: `api-越权-${rand6()}`, address: 'x', openHours: '', warnThreshold: 1 } })
    expectErr(ctx, '站管建站', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/stations' })

  c('API-站点-07', '修改站点：地址与预警阈值生效', async (ctx) => {
    const r = await send(ctx, 'PUT', `/stations/${S.e.id}`, { token: P(), body: { stationCode: S.e.code, name: S.e.name, address: '新地址', openHours: '10:00-22:00', warnThreshold: 7 } })
    expectOk(ctx, '修改', r)
    const found = await findStation(ctx, P(), S.e.code)
    ctx.expect('地址已更新', '新地址', found?.address)
    ctx.expect('阈值已更新', 7, found?.warnThreshold)
  }, { endpoint: 'PUT /api/v1/stations/{id}' })

  c('API-站点-08', '修改站点：不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/stations/999999999', { token: P(), body: { stationCode: 'AQ000001', name: `api-不存在-${rand6()}`, address: 'x', openHours: '', warnThreshold: 1 } })
    expectErr(ctx, '站点不存在', r, 404, 3002)
  }, { endpoint: 'PUT /api/v1/stations/{id}' })

  c('API-站点-09', '停用站点 C：本站仍有 IDLE 袋 → 4011（409）', async (ctx) => {
    const r = await send(ctx, 'PUT', `/stations/${world.stationC.id}/status`, { token: P(), body: { status: 'DISABLED' } })
    expectErr(ctx, '站内有未结袋', r, 409, 4011)
  }, { endpoint: 'PUT /api/v1/stations/{id}/status' })

  c('API-站点-10', '停用空站点 E → 成功；列表显示 DISABLED', async (ctx) => {
    const r = await send(ctx, 'PUT', `/stations/${S.e.id}/status`, { token: P(), body: { status: 'DISABLED' } })
    expectOk(ctx, '停用', r)
    const found = await findStation(ctx, P(), S.e.code)
    ctx.expect('状态 DISABLED', 'DISABLED', found?.status)
  }, { endpoint: 'PUT /api/v1/stations/{id}/status' })

  c('API-站点-11', '启停：状态值非法 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'PUT', `/stations/${S.e.id}/status`, { token: P(), body: { status: 'OPEN' } })
    expectErr(ctx, '非法状态', r, 400, 3001)
  }, { endpoint: 'PUT /api/v1/stations/{id}/status' })

  c('API-站点-12', '启停：站点不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/stations/999999999/status', { token: P(), body: { status: 'ENABLED' } })
    expectErr(ctx, '站点不存在', r, 404, 3002)
  }, { endpoint: 'PUT /api/v1/stations/{id}/status' })

  c('API-站点-13', '启用已停用的空站点 E（恢复）', async (ctx) => {
    const r = await send(ctx, 'PUT', `/stations/${S.e.id}/status`, { token: P(), body: { status: 'ENABLED' } })
    expectOk(ctx, '启用', r)
    const found = await findStation(ctx, P(), S.e.code)
    ctx.expect('状态 ENABLED', 'ENABLED', found?.status)
  }, { endpoint: 'PUT /api/v1/stations/{id}/status' })

  c('API-站点-14', '站点库存（平台）：counts/available 与数据库 IDLE 计数一致，低于预警', async (ctx) => {
    const r = await send(ctx, 'GET', `/stations/${world.stationC.id}/inventory`, { token: P() })
    expectOk(ctx, '库存', r)
    const dbIdle = Number(query(`SELECT COUNT(*) FROM bag WHERE station_id=${Number(world.stationC.id)} AND status='IDLE'`)[0][0])
    ctx.expect('available = 数据库 IDLE 计数', dbIdle, r.data?.available)
    ctx.expect('available = 4（本轮建档入库）', 4, r.data?.available)
    ctx.expect('预警阈值 10', 10, r.data?.warnThreshold)
    ctx.expect('低于预警', true, r.data?.belowWarning)
    ctx.expectTrue('counts 为对象', r.data?.counts && typeof r.data.counts === 'object')
  }, { endpoint: 'GET /api/v1/stations/{id}/inventory' })

  c('API-站点-15', '站点库存（本站站管）：可查本站', async (ctx) => {
    const r = await send(ctx, 'GET', `/stations/${world.stationC.id}/inventory`, { token: world.stationC.admin.token })
    expectOk(ctx, '本站站管查库存', r)
    ctx.expect('available 同平台视角', 4, r.data?.available)
  }, { endpoint: 'GET /api/v1/stations/{id}/inventory' })

  c('API-站点-16', '站点库存：他站站管（西区）→ 2002（403，水平越权）', async (ctx) => {
    const r = await send(ctx, 'GET', `/stations/${world.stationC.id}/inventory`, { token: world.westAdmin.token })
    expectErr(ctx, '他站库存', r, 403, 2002)
  }, { endpoint: 'GET /api/v1/stations/{id}/inventory' })

  c('API-站点-17', '站点库存：用户令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'GET', `/stations/${world.stationC.id}/inventory`, { token: S.user.token })
    expectErr(ctx, '用户查库存', r, 403, 2001)
  }, { endpoint: 'GET /api/v1/stations/{id}/inventory' })

  c('API-站点-18', '低库存预警（平台）：含 C；每项 available < warnThreshold', async (ctx) => {
    const r = await send(ctx, 'GET', '/stations/warnings', { token: P() })
    expectOk(ctx, '预警列表', r)
    const ids = (r.data ?? []).map((s) => s.id)
    ctx.expectTrue('包含站点 C', ids.includes(world.stationC.id))
    ctx.expect('每项 available < warnThreshold', true, (r.data ?? []).every((s) => s.available < s.warnThreshold))
  }, { endpoint: 'GET /api/v1/stations/warnings' })

  c('API-站点-19', '低库存预警：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'GET', '/stations/warnings', { token: world.eastAdmin.token })
    expectErr(ctx, '站管查预警', r, 403, 2001)
  }, { endpoint: 'GET /api/v1/stations/warnings' })

  c('API-站点-20', '站点列表：无令牌 → 1001（401）', async (ctx) => {
    const r = await send(ctx, 'GET', '/stations', {})
    expectErr(ctx, '无令牌', r, 401, 1001)
  }, { endpoint: 'GET /api/v1/stations' })
}
