// 无后端的 API 替身（视觉验收专用）：按 文档/openapi.json 的路径与应答类型响应，
// 数据来自 world.js 的固定演示数据；分页与简单筛选按请求参数生效。
// 只模拟读取与"成功写入"，不做业务校验——它的用途是让页面在脱离后端的情况下呈现真实结构的数据。

import { bagCode, buildWorld, dateOnly, maskPhone } from './world.js'

const ok = (data) => ({ code: 0, message: 'success', data })
const fail = (code, message) => ({ code, message, data: null })

const HTTP_BY_CODE = {
  1001: 401, 1002: 401, 1003: 401, 1004: 400, 1005: 401, 1006: 403,
  2001: 403, 2002: 403, 3001: 400, 3002: 404, 3003: 409,
  4001: 409, 4002: 409, 4003: 409, 4004: 409, 4005: 409, 4006: 409, 4007: 409, 4008: 409, 4009: 409, 4010: 409, 4011: 409,
  5000: 500, 5001: 429,
}

// 1×1 透明 PNG：验证码图片只需要是合法图片，不需要真的可辨认
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

function localStamp(now) {
  const d = new Date(now)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function page(records, query, { pageSize = 10 } = {}) {
  const pageNum = Math.max(1, Number(query.get('pageNum')) || 1)
  const size = Math.max(1, Number(query.get('pageSize')) || pageSize)
  const start = (pageNum - 1) * size
  return { records: records.slice(start, start + size), total: records.length, pageNum, pageSize: size }
}

// 状态流转的简化演示：只保证"写入后列表与详情里能立刻看到变化"
function createStore(now = Date.now()) {
  const world = buildWorld(now)
  const { stations, bags, orders, users, allocations, maintenance, disinfections, inventoryChecks, stockRecords, auditLogs } = world

  const station = (id) => stations.find((s) => s.id === Number(id))
  const user = (id) => users.find((u) => u.id === Number(id))
  const bagByCode = (code) => bags.find((b) => b.bagCode === code)
  const orderByNo = (no) => orders.find((o) => o.orderNo === no)

  const role = { current: 'PLATFORM_ADMIN', stationId: 1, userId: 7 }

  const bagDetail = (bag) => ({
    id: bag.id,
    bagCode: bag.bagCode,
    spec: bag.spec,
    status: bag.status,
    stationId: bag.stationId,
    stationName: bag.stationName,
    borrowable: bag.status === 'IDLE' && station(bag.stationId)?.status === 'ENABLED',
    useCount: bag.useCount,
    maxUseCount: bag.maxUseCount,
    batchNo: bag.batchNo,
    createdAt: bag.createdAt,
    updatedAt: bag.createdAt,
  })

  const orderDetail = (order) => ({
    order,
    timeline: [
      { time: order.borrowedAt, event: 'BORROW', fromStatus: 'IDLE', toStatus: 'DELIVERING', stationId: order.borrowStationId, operatorRole: 'USER', remark: null },
      ...(order.startedAt ? [{ time: order.startedAt, event: 'START_USE', fromStatus: 'DELIVERING', toStatus: 'DELIVERING', stationId: order.borrowStationId, operatorRole: 'USER', remark: null }] : []),
      ...(order.returnDeclaredAt ? [{ time: order.returnDeclaredAt, event: 'DECLARE_RETURN', fromStatus: 'DELIVERING', toStatus: 'DELIVERING', stationId: order.returnStationId, operatorRole: 'USER', remark: null }] : []),
      ...(order.finishedAt ? [{ time: order.finishedAt, event: 'RECYCLE', fromStatus: 'DELIVERING', toStatus: 'RECYCLING', stationId: order.recycleStationId, operatorRole: 'STATION_ADMIN', remark: null }] : []),
      ...(order.cancelledAt ? [{ time: order.cancelledAt, event: 'CANCEL', fromStatus: 'DELIVERING', toStatus: 'IDLE', stationId: order.borrowStationId, operatorRole: 'USER', remark: null }] : []),
    ],
  })

  const stationInventory = (id) => {
    const st = station(id)
    const counts = {}
    for (const bag of bags) {
      if (bag.stationId !== Number(id)) continue
      counts[bag.status] = (counts[bag.status] ?? 0) + 1
    }
    const available = counts.IDLE ?? 0
    return { stationId: Number(id), counts, available, warnThreshold: st?.warnThreshold ?? 20, belowWarning: available < (st?.warnThreshold ?? 20) }
  }

  const holdingCount = () => orders.filter((o) => o.userId === role.userId && ['PENDING_USE', 'IN_USE', 'RETURNING'].includes(o.status)).length

  const batch = (codes, onEach) => {
    const items = codes.map((code) => {
      const hit = onEach(code)
      return hit ?? { bagCode: code, success: false, code: 3002, message: 'bag not found' }
    })
    return { total: items.length, success: items.filter((i) => i.success).length, failed: items.filter((i) => !i.success).length, items }
  }

  const me = () => ({
    id: role.userId,
    phone: user(role.userId)?.phone ?? '13800000000',
    nickname: user(role.userId)?.nickname ?? '演示用户',
    role: role.current,
    stationId: role.stationId,
    status: 'ENABLED',
    mustChangePassword: user(role.userId)?.mustChangePassword === true,
    lastLoginAt: dateOnly(0, now),
    createdAt: dateOnly(60, now),
  })

  const routes = [
    ['GET', /^\/auth\/captcha$/, () => ok({ captchaId: `mock-${Math.random().toString(36).slice(2, 10)}`, imageBase64: TINY_PNG })],
    ['POST', /^\/auth\/login$/, (_m, body) => {
      const phone = body?.phone ?? ''
      const u = users.find((x) => x.phone === phone) ?? users[4]
      role.current = u.role
      role.stationId = u.stationId ?? 1
      role.userId = u.id
      return ok({
        token: `mock.${u.role}.${u.id}`,
        expiresIn: 7200,
        user: { id: u.id, phone: u.phone, nickname: u.nickname, role: u.role, stationId: u.stationId, mustChangePassword: u.mustChangePassword === true },
      })
    }],
    ['POST', /^\/auth\/logout$/, () => ok(null)],
    ['POST', /^\/auth\/register$/, () => ok(null)],

    ['GET', /^\/users\/me$/, () => ok(me())],
    ['PUT', /^\/users\/me$/, (_m, body) => {
      const u = user(role.userId)
      if (u && body?.nickname) u.nickname = body.nickname
      return ok(null)
    }],
    ['PUT', /^\/users\/me\/password$/, () => {
      const u = user(role.userId)
      if (u) u.mustChangePassword = false
      return ok(null)
    }],
    ['GET', /^\/users$/, (_m, _b, q) => {
      let list = [...users]
      const r = q.get('role')
      const s = q.get('status')
      const phone = q.get('phone')
      if (r) list = list.filter((u) => u.role === r)
      if (s) list = list.filter((u) => u.status === s)
      if (phone) list = list.filter((u) => u.phone.includes(phone))
      // 平台端看到的是脱敏手机号
      return ok(page(list.map((u) => ({ ...u, phone: maskPhone(u.phone) })), q))
    }],
    ['POST', /^\/users$/, (_m, body) => {
      const id = users.length + 10
      const phone = body?.phone ?? ''
      const u = { id, phone, nickname: body?.nickname ?? '新用户', role: body?.role ?? 'STATION_ADMIN', stationId: body?.stationId ?? null, status: 'ENABLED', mustChangePassword: true, lastLoginAt: null, createdAt: dateOnly(0, now) }
      users.push(u)
      return ok({ id, phone: maskPhone(phone), initialPassword: 'Sems@2026' })
    }],
    ['PUT', /^\/users\/(\d+)$/, (m, body) => {
      const u = user(m[1])
      if (u) Object.assign(u, { nickname: body?.nickname ?? u.nickname, role: body?.role ?? u.role, stationId: body?.stationId ?? u.stationId })
      return ok(null)
    }],
    ['PUT', /^\/users\/(\d+)\/status$/, (m, body) => {
      const u = user(m[1])
      if (u) u.status = body?.status ?? u.status
      return ok(null)
    }],
    ['POST', /^\/users\/(\d+)\/password-reset$/, (m) => {
      const u = user(m[1])
      return ok({ id: Number(m[1]), phone: u ? maskPhone(u.phone) : '', initialPassword: 'Sems@2026' })
    }],

    ['GET', /^\/stations$/, () => ok(stations.map((s) => ({ ...s, available: stationInventory(s.id).available })))],
    ['GET', /^\/stations\/warnings$/, () =>
      ok(
        stations
          .map((s) => ({ id: s.id, stationCode: s.stationCode, name: s.name, available: stationInventory(s.id).available, warnThreshold: s.warnThreshold }))
          .filter((s) => s.available < s.warnThreshold),
      )],
    ['GET', /^\/stations\/(\d+)\/inventory$/, (m) => ok(stationInventory(m[1]))],
    ['POST', /^\/stations$/, (_m, body) => {
      const st = { id: stations.length + 1, stationCode: body?.stationCode ?? '', name: body?.name ?? '', address: body?.address ?? '', openHours: body?.openHours ?? '', warnThreshold: Number(body?.warnThreshold ?? 20), status: 'ENABLED', available: 0 }
      stations.push(st)
      return ok(st)
    }],
    ['PUT', /^\/stations\/(\d+)$/, (m, body) => {
      const st = station(m[1])
      if (st) Object.assign(st, { stationCode: body?.stationCode ?? st.stationCode, name: body?.name ?? st.name, address: body?.address ?? st.address, openHours: body?.openHours ?? st.openHours, warnThreshold: Number(body?.warnThreshold ?? st.warnThreshold) })
      return ok(st)
    }],
    ['PUT', /^\/stations\/(\d+)\/status$/, (m, body) => {
      const st = station(m[1])
      if (st) st.status = body?.status ?? st.status
      return ok(null)
    }],

    ['GET', /^\/bags$/, (_m, _b, q) => {
      let list = [...bags]
      for (const [key, field] of [['stationId', 'stationId'], ['status', 'status'], ['spec', 'spec'], ['batchNo', 'batchNo']]) {
        const v = q.get(key)
        if (v) list = list.filter((b) => String(b[field]) === v)
      }
      const code = q.get('bagCode')
      if (code) list = list.filter((b) => b.bagCode.includes(code.toUpperCase()))
      return ok(page(list, q))
    }],
    ['GET', /^\/bags\/qrcodes$/, () => ok(null)],
    ['POST', /^\/bags\/batch$/, (_m, body) => {
      const count = Number(body?.count ?? 1)
      const spec = body?.spec ?? 'M'
      const stationId = Number(body?.stationId ?? 1)
      const batchNo = `BB${dateOnly(0, now).replace(/-/g, '')}${String(bags.length + 1).padStart(4, '0')}`
      const bagCodes = Array.from({ length: count }, (_, i) => {
        const code = bagCode(spec, '2612', String(bags.length + i + 1).padStart(5, '0'))
        bags.unshift({ id: 5000 + bags.length, bagCode: code, spec, stationId, stationName: station(stationId)?.name ?? '', status: 'PENDING_IN', useCount: 0, maxUseCount: 30, batchNo, createdAt: localStamp(now) })
        return code
      })
      return ok({ batchNo, count, bagCodes })
    }],
    ['POST', /^\/bags\/stock-in$/, (_m, body) =>
      ok(
        batch(body?.bagCodes ?? [], (code) => {
          const bag = bagByCode(code)
          if (!bag) return null
          if (bag.status !== 'PENDING_IN') return { bagCode: code, success: false, code: 4001, message: 'bag status not allowed' }
          bag.status = 'IDLE'
          return { bagCode: code, success: true, code: 0, message: 'success' }
        }),
      )],
    ['GET', /^\/bags\/([^/]+)\/trace$/, (m) => {
      const bag = bagByCode(decodeURIComponent(m[1]))
      return bag ? ok(world.traces(bag)) : fail(3002, 'bag not found')
    }],
    ['GET', /^\/bags\/([^/]+)\/qrcode$/, () => ok(null)],
    ['POST', /^\/bags\/([^/]+)\/repair$/, (m, body) => {
      const bag = bagByCode(decodeURIComponent(m[1]))
      if (!bag) return fail(3002, 'bag not found')
      bag.status = 'REPAIRING'
      maintenance.unshift({ id: maintenance.length + 310, bagId: bag.id, bagCode: bag.bagCode, stationId: bag.stationId, type: 'REPAIR', description: body?.description ?? '', status: 'OPEN', result: null, reporterId: role.userId, handlerId: null, closedAt: null, createdAt: localStamp(now), updatedAt: localStamp(now) })
      return ok(null)
    }],
    ['POST', /^\/bags\/([^/]+)\/repair-complete$/, (m) => {
      const bag = bagByCode(decodeURIComponent(m[1]))
      if (!bag) return fail(3002, 'bag not found')
      bag.status = 'IDLE'
      const rec = maintenance.find((r) => r.bagCode === bag.bagCode && r.status === 'OPEN')
      if (rec) Object.assign(rec, { status: 'CLOSED', result: 'REPAIRED', closedAt: localStamp(now) })
      return ok(null)
    }],
    ['POST', /^\/bags\/([^/]+)\/scrap$/, (m, body) => {
      const bag = bagByCode(decodeURIComponent(m[1]))
      if (!bag) return fail(3002, 'bag not found')
      bag.status = 'SCRAPPED'
      maintenance.unshift({ id: maintenance.length + 310, bagId: bag.id, bagCode: bag.bagCode, stationId: bag.stationId, type: 'SCRAP', description: body?.reason ?? '', status: 'CLOSED', result: 'SCRAPPED', reporterId: role.userId, handlerId: role.userId, closedAt: localStamp(now), createdAt: localStamp(now), updatedAt: localStamp(now) })
      return ok(null)
    }],
    ['GET', /^\/bags\/([^/]+)$/, (m) => {
      const bag = bagByCode(decodeURIComponent(m[1]))
      return bag ? ok(bagDetail(bag)) : fail(3002, 'bag not found')
    }],

    ['GET', /^\/orders\/mine$/, (_m, _b, q) => {
      const status = q.get('status')
      const mine = orders.filter((o) => o.userId === role.userId && (!status || o.status === status))
      return ok({ ...page(mine, q), holdingCount: holdingCount() })
    }],
    ['GET', /^\/orders$/, (_m, _b, q) => {
      let list = [...orders]
      for (const key of ['status', 'orderType', 'orderNo', 'bagCode']) {
        const v = q.get(key)
        if (v) list = list.filter((o) => String(o[key]).includes(v))
      }
      const stationId = q.get('stationId')
      if (stationId) list = list.filter((o) => [o.borrowStationId, o.returnStationId, o.recycleStationId].some((id) => String(id) === stationId))
      const overdue = q.get('overdue')
      if (overdue) list = list.filter((o) => String(o.overdueFlag) === overdue)
      return ok(page(list, q))
    }],
    ['POST', /^\/orders$/, (_m, body) => {
      const bag = bagByCode(body?.bagCode)
      if (!bag) return fail(3002, 'bag not found')
      if (bag.status !== 'IDLE') return fail(4001, 'bag status not allowed')
      bag.status = 'DELIVERING'
      const order = {
        orderNo: `OD${dateOnly(0, now).replace(/-/g, '')}120000${String(orders.length + 1).padStart(2, '0')}`,
        orderType: body?.orderType ?? 'PICKUP',
        status: 'PENDING_USE',
        bagCode: bag.bagCode,
        userId: role.userId,
        borrowStationId: bag.stationId,
        returnStationId: null,
        recycleStationId: null,
        overdueFlag: false,
        pickupCodes: null,
        parcelCount: null,
        expressCompany: null,
        trackingNo: null,
        recipientName: null,
        recipientPhoneMask: null,
        lostReason: null,
        borrowedAt: localStamp(now),
        startedAt: null,
        returnDeclaredAt: null,
        finishedAt: null,
        cancelledAt: null,
        lostAt: null,
      }
      orders.unshift(order)
      return ok(order)
    }],
    ['POST', /^\/orders\/([^/]+)\/cancel$/, (m) => {
      const order = orderByNo(decodeURIComponent(m[1]))
      if (!order) return fail(3002, 'order not found')
      order.status = 'CANCELLED'
      order.cancelledAt = localStamp(now)
      const bag = bagByCode(order.bagCode)
      if (bag) bag.status = 'IDLE'
      return ok(null)
    }],
    ['POST', /^\/orders\/([^/]+)\/start$/, (m, body) => {
      const order = orderByNo(decodeURIComponent(m[1]))
      if (!order) return fail(3002, 'order not found')
      Object.assign(order, { status: 'IN_USE', startedAt: localStamp(now), pickupCodes: body?.pickupCodes ?? null, parcelCount: body?.parcelCount ?? null, expressCompany: body?.expressCompany ?? null, trackingNo: body?.trackingNo ?? null, recipientName: body?.recipientName ?? null, recipientPhoneMask: body?.recipientPhone ? maskPhone(body.recipientPhone) : null })
      return ok(null)
    }],
    ['POST', /^\/orders\/([^/]+)\/return$/, (m, body) => {
      const order = orderByNo(decodeURIComponent(m[1]))
      if (!order) return fail(3002, 'order not found')
      Object.assign(order, { status: 'RETURNING', returnStationId: Number(body?.returnStationId ?? 1), returnDeclaredAt: localStamp(now) })
      return ok(null)
    }],
    ['POST', /^\/orders\/([^/]+)\/lost$/, (m, body) => {
      const order = orderByNo(decodeURIComponent(m[1]))
      if (!order) return fail(3002, 'order not found')
      Object.assign(order, { status: 'LOST', lostAt: localStamp(now), lostReason: body?.reason ?? '' })
      const bag = bagByCode(order.bagCode)
      if (bag) bag.status = 'LOST'
      return ok(null)
    }],
    ['GET', /^\/orders\/([^/]+)$/, (m) => {
      const order = orderByNo(decodeURIComponent(m[1]))
      return order ? ok(orderDetail(order)) : fail(3002, 'order not found')
    }],

    ['GET', /^\/recycles\/pending$/, () => ok(orders.filter((o) => o.status === 'RETURNING' && o.returnStationId === role.stationId).map((o) => ({ orderNo: o.orderNo, bagCode: o.bagCode, orderType: o.orderType, returnDeclaredAt: o.returnDeclaredAt, userPhoneMask: maskPhone('13900000021') })))],
    ['POST', /^\/recycles$/, (_m, body) =>
      ok(
        batch(body?.bagCodes ?? [], (code) => {
          const bag = bagByCode(code)
          if (!bag) return null
          if (!['DELIVERING', 'RECYCLING'].includes(bag.status)) return { bagCode: code, success: false, code: 4001, message: 'bag status not allowed' }
          bag.status = 'RECYCLING'
          const order = orders.find((o) => o.bagCode === code && o.status === 'RETURNING')
          if (order) Object.assign(order, { status: 'FINISHED', recycleStationId: role.stationId, finishedAt: localStamp(now) })
          return { bagCode: code, success: true, code: 0, message: 'success' }
        }),
      )],

    ['POST', /^\/disinfections$/, (_m, body) => {
      const items = body?.items ?? []
      const batchNo = `DS${dateOnly(0, now).replace(/-/g, '')}${String(disinfections.length + 1).padStart(4, '0')}`
      const out = items.map((item) => {
        const bag = bagByCode(item.bagCode)
        if (!bag) return { bagCode: item.bagCode, success: false, code: 3002, message: 'bag not found' }
        if (bag.status !== 'RECYCLING') return { bagCode: item.bagCode, success: false, code: 4001, message: 'bag status not allowed' }
        bag.status = item.result === 'FAIL' ? 'REPAIRING' : 'IDLE'
        disinfections.unshift({ id: disinfections.length + 420, batchNo, stationId: bag.stationId, bagCode: bag.bagCode, method: body?.method ?? 'UV', result: item.result, defectDesc: item.defectDesc ?? null, operatorId: role.userId, disinfectedAt: localStamp(now) })
        return { bagCode: item.bagCode, success: true, code: 0, message: 'success' }
      })
      return ok({ batchNo, total: out.length, success: out.filter((i) => i.success).length, failed: out.filter((i) => !i.success).length, items: out })
    }],
    ['GET', /^\/disinfections$/, (_m, _b, q) => {
      let list = [...disinfections]
      for (const key of ['batchNo', 'bagCode', 'result', 'method', 'stationId']) {
        const v = q.get(key)
        if (v) list = list.filter((r) => String(r[key]).includes(v))
      }
      return ok(page(list, q))
    }],

    ['POST', /^\/inventory-checks$/, (_m, body) => {
      const codes = (body?.bagCodes ?? []).map((c) => String(c).trim().toUpperCase()).filter(Boolean)
      // 账面库存：本站名下、实体在站的袋（在途/配送中/已丢失/报废不算在站）
      const atBags = bags.filter((b) => b.stationId === role.stationId && !['DELIVERING', 'TRANSFERRING', 'LOST', 'SCRAPPED'].includes(b.status))
      const known = new Set(atBags.map((b) => b.bagCode))
      const missing = atBags.filter((b) => !codes.includes(b.bagCode)).map((b) => ({ bagCode: b.bagCode }))
      const extra = codes.filter((c) => !known.has(c)).map((c) => ({ bagCode: c, status: 'IDLE', stationId: role.stationId }))
      const result = {
        checkNo: `IC${dateOnly(0, now).replace(/-/g, '')}${String(inventoryChecks.length + 1).padStart(4, '0')}`,
        stationId: role.stationId,
        bookCount: atBags.length,
        actualCount: codes.length,
        diffCount: codes.length - atBags.length,
        diff: { missing, extra },
        remark: body?.remark ?? null,
        createdAt: localStamp(now),
      }
      inventoryChecks.unshift(result)
      return ok(result)
    }],
    ['GET', /^\/inventory-checks$/, (_m, _b, q) => ok(page([...inventoryChecks], q))],

    ['GET', /^\/maintenance-records$/, (_m, _b, q) => {
      let list = [...maintenance]
      for (const key of ['type', 'status']) {
        const v = q.get(key)
        if (v) list = list.filter((r) => r[key] === v)
      }
      const code = q.get('bagCode')
      if (code) list = list.filter((r) => r.bagCode.includes(code.toUpperCase()))
      return ok(page(list, q))
    }],

    ['GET', /^\/stock-records$/, (_m, _b, q) => {
      let list = [...stockRecords]
      for (const key of ['direction', 'event', 'stationId']) {
        const v = q.get(key)
        if (v) list = list.filter((r) => String(r[key]) === v)
      }
      const code = q.get('bagCode')
      if (code) list = list.filter((r) => r.bagCode.includes(code.toUpperCase()))
      return ok(page(list, q))
    }],

    ['GET', /^\/allocations$/, (_m, _b, q) => {
      let list = [...allocations]
      const status = q.get('status')
      const stationId = q.get('stationId')
      if (status) list = list.filter((a) => a.status === status)
      if (stationId) list = list.filter((a) => String(a.fromStationId) === stationId || String(a.toStationId) === stationId)
      return ok(page(list, q))
    }],
    ['POST', /^\/allocations$/, (_m, body) => {
      const a = {
        id: allocations.length + 60,
        allocationNo: `AL${dateOnly(0, now).replace(/-/g, '')}${String(allocations.length + 1).padStart(4, '0')}`,
        fromStationId: Number(body?.fromStationId ?? 1),
        toStationId: Number(body?.toStationId ?? 2),
        plannedCount: Number(body?.plannedCount ?? 1),
        shippedCount: 0,
        receivedCount: 0,
        status: 'CREATED',
        dispatchFinished: false,
        dispatchedAt: null,
        completedAt: null,
        remark: body?.remark ?? null,
        createdAt: localStamp(now),
        items: [],
      }
      allocations.unshift(a)
      return ok(a)
    }],
    ['GET', /^\/allocations\/(\d+)$/, (m) => {
      const a = allocations.find((x) => x.id === Number(m[1]))
      if (!a) return fail(3002, 'allocation not found')
      const tracked = Array.isArray(a.items) && a.items.length ? a.items : null
      const items = tracked
        ?? bags
          .filter((b) => b.stationId === a.fromStationId && ['TRANSFERRING', 'IDLE'].includes(b.status))
          .slice(0, Math.max(a.shippedCount, 1))
          .map((b) => ({ bagCode: b.bagCode, status: a.status === 'COMPLETED' ? 'RECEIVED' : 'SHIPPED', shippedAt: a.dispatchedAt, receivedAt: a.status === 'COMPLETED' ? a.completedAt : null }))
      return ok({ order: a, items })
    }],
    ['POST', /^\/allocations\/(\d+)\/dispatch$/, (m, body) => {
      const a = allocations.find((x) => x.id === Number(m[1]))
      if (!a) return fail(3002, 'allocation not found')
      const result = batch(body?.bagCodes ?? [], (code) => {
        const bag = bagByCode(code)
        if (!bag) return null
        if (bag.status !== 'IDLE') return { bagCode: code, success: false, code: 4001, message: 'bag status not allowed' }
        bag.status = 'TRANSFERRING'
        return { bagCode: code, success: true, code: 0, message: 'success' }
      })
      a.shippedCount += result.success
      a.dispatchedAt = a.dispatchedAt ?? localStamp(now)
      a.items = a.items ?? []
      for (const item of result.items) {
        if (item.success) a.items.push({ bagCode: item.bagCode, status: 'SHIPPED', shippedAt: a.dispatchedAt, receivedAt: null })
      }
      if (body?.finish) a.dispatchFinished = true
      // 只要有袋出库，调拨单即进入在途（剩余袋继续出库，末次 complete 只标记出库完成）
      if (a.shippedCount > 0 && a.status === 'CREATED') a.status = 'IN_TRANSIT'
      return ok(result)
    }],
    ['POST', /^\/allocations\/(\d+)\/receive$/, (m, body) => {
      const a = allocations.find((x) => x.id === Number(m[1]))
      if (!a) return fail(3002, 'allocation not found')
      const result = batch(body?.bagCodes ?? [], (code) => {
        const bag = bagByCode(code)
        if (!bag) return null
        if (bag.status !== 'TRANSFERRING') return { bagCode: code, success: false, code: 4001, message: 'bag status not allowed' }
        bag.status = 'IDLE'
        bag.stationId = a.toStationId
        bag.stationName = station(a.toStationId)?.name ?? ''
        return { bagCode: code, success: true, code: 0, message: 'success' }
      })
      a.receivedCount += result.success
      for (const item of result.items) {
        if (!item.success) continue
        const hit = (a.items ?? []).find((x) => x.bagCode === item.bagCode && x.status === 'SHIPPED')
        if (hit) Object.assign(hit, { status: 'RECEIVED', receivedAt: localStamp(now) })
      }
      if (a.receivedCount >= a.plannedCount) Object.assign(a, { status: 'COMPLETED', completedAt: localStamp(now) })
      return ok(result)
    }],
    ['POST', /^\/allocations\/(\d+)\/cancel$/, (m) => {
      const a = allocations.find((x) => x.id === Number(m[1]))
      if (!a) return fail(3002, 'allocation not found')
      a.status = 'CANCELLED'
      return ok(null)
    }],
    ['POST', /^\/allocations\/(\d+)\/lost$/, (m, body) => {
      const a = allocations.find((x) => x.id === Number(m[1]))
      if (!a) return fail(3002, 'allocation not found')
      return ok(
        batch(body?.bagCodes ?? [], (code) => {
          const bag = bagByCode(code)
          if (!bag) return null
          bag.status = 'LOST'
          return { bagCode: code, success: true, code: 0, message: 'success' }
        }),
      )
    }],

    ['GET', /^\/audit-logs$/, (_m, _b, q) => {
      let list = [...auditLogs]
      for (const key of ['module', 'action', 'result', 'userId']) {
        const v = q.get(key)
        if (v) list = list.filter((r) => String(r[key]) === v)
      }
      return ok(page(list, q))
    }],

    ['GET', /^\/stats\/overview$/, () => {
      const dist = {}
      for (const bag of bags) dist[bag.status] = (dist[bag.status] ?? 0) + 1
      const circulating = bags.filter(world.nonTerminal).length
      const finished = orders.filter((o) => o.status === 'FINISHED').length
      return ok({
        totalBags: bags.length,
        statusDistribution: dist,
        todayBorrowCount: orders.filter((o) => o.borrowedAt.startsWith(dateOnly(0, now))).length + 6,
        holdingOrderCount: orders.filter((o) => ['PENDING_USE', 'IN_USE', 'RETURNING'].includes(o.status)).length,
        overdueOrderCount: orders.filter((o) => o.overdueFlag).length,
        turnover30d: circulating ? Number((finished / circulating + 0.42).toFixed(4)) : 0,
      })
    }],
    ['GET', /^\/stats\/order-trend$/, (_m, _b, q) => {
      const days = Math.min(90, Math.max(1, Number(q.get('days')) || 30))
      const dates = Array.from({ length: days }, (_, i) => dateOnly(days - 1 - i, now))
      const wave = (seed, base) => dates.map((_, i) => Math.max(0, Math.round(base + Math.sin((i + seed) / 2.3) * base * 0.45 + ((i * seed) % 5))))
      return ok({ dates, pickup: wave(1, 14), send: wave(3, 9), finished: wave(5, 11) })
    }],
    ['GET', /^\/stats\/stock-distribution$/, () => {
      const active = stations.filter((s) => s.status === 'ENABLED')
      return ok({
        stations: active.map((s) => s.name),
        series: world.stockSeries.map((s) => ({ status: s.status, data: active.map((st) => bags.filter((b) => b.stationId === st.id && b.status === s.status).length) })),
      })
    }],
    ['GET', /^\/stats\/turnover$/, (_m, _b, q) => {
      const days = Number(q.get('days')) || 30
      return ok(
        stations
          .filter((s) => s.status === 'ENABLED')
          .map((s, i) => {
            const circulatingCount = bags.filter((b) => b.stationId === s.id && world.nonTerminal(b)).length
            const finishedCount = Math.round(circulatingCount * (0.35 + i * 0.12) + (days > 15 ? 3 : 0))
            return { stationId: s.id, stationName: s.name, finishedCount, circulatingCount, turnover: circulatingCount ? Number((finishedCount / circulatingCount).toFixed(4)) : 0 }
          }),
      )
    }],
  ]

  // 匹配并执行；返回 { status, body }，未命中返回 null
  function handle(method, path, searchParams, body) {
    for (const [verb, pattern, run] of routes) {
      if (verb !== method) continue
      const match = pattern.exec(path)
      if (!match) continue
      const result = run(match, body ?? {}, searchParams)
      if (result && typeof result.code === 'number' && result.code !== 0) {
        return { status: HTTP_BY_CODE[result.code] ?? 400, body: result }
      }
      return { status: 200, body: result }
    }
    return null
  }

  // 以令牌为准切换当前角色（路由拦截层按 Authorization 头调用）
  function setActorFromToken(token) {
    const m = /^mock\.([A-Z_]+)\.(\d+)$/.exec(String(token ?? '').replace(/^Bearer\s+/i, ''))
    if (!m) return false
    const id = Number(m[2])
    const u = user(id)
    role.current = m[1]
    role.userId = id
    role.stationId = u?.stationId ?? 1
    return true
  }

  return { handle, role, world, setActorFromToken }
}

export { createStore }
