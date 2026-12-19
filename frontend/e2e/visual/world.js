// 视觉验收用的固定演示数据（无后端）。字段名与 文档/openapi.json 的 VO 逐字一致，
// 枚举编码与后端 Java 枚举一致，袋码按基线 10.1 的校验位规则生成（能通过前端 isValidBagCode）。
// 时间为相对"今天"的固定偏移，保证截图可复现；数据是演示用途，不代表真实统计。

const ALPHABET31 = '0123456789ABCDEFGHJKLMNPQRTUVWX'

function charValue(ch) {
  const c = ch.charCodeAt(0)
  return c <= 57 ? c - 48 : c - 65 + 10
}

// SJB-{规格}-{yyMM}-{5位流水}-{校验位}（基线 10.1）
export function bagCode(spec, yymm, serial) {
  const body = `${spec}${yymm}${serial}`
  let sum = 0
  for (let i = 0; i < body.length; i += 1) sum += (i + 1) * charValue(body[i])
  return `SJB-${spec}-${yymm}-${serial}-${ALPHABET31[sum % 31]}`
}

const DAY_MS = 24 * 60 * 60 * 1000
const pad = (n) => String(n).padStart(2, '0')

// 本地时间字符串 "yyyy-MM-dd HH:mm:ss"（后端 LocalDateTime 无时区，前端按本地时间解析）
export function at(daysAgo = 0, hours = 9, minutes = 0, seconds = 0, now = Date.now()) {
  const d = new Date(now - daysAgo * DAY_MS)
  d.setHours(hours, minutes, seconds, 0)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function dateOnly(daysAgo = 0, now = Date.now()) {
  return at(daysAgo, 0, 0, 0, now).slice(0, 10)
}

export function maskPhone(phone) {
  return `${phone.slice(0, 3)}****${phone.slice(7)}`
}

export const STATIONS = [
  { id: 1, stationCode: 'ST001', name: '东区站', address: '东城区学院路 18 号', openHours: '08:00-21:00', warnThreshold: 20, status: 'ENABLED', available: 46 },
  { id: 2, stationCode: 'ST002', name: '西区站', address: '西城区文苑路 3 号', openHours: '08:30-20:30', warnThreshold: 20, status: 'ENABLED', available: 12 },
  { id: 3, stationCode: 'ST003', name: '南区站', address: '南城区学府街 66 号', openHours: '09:00-19:00', warnThreshold: 15, status: 'ENABLED', available: 0 },
  { id: 4, stationCode: 'ST004', name: '北区站', address: '北城区和平路 9 号', openHours: '08:00-18:00', warnThreshold: 15, status: 'DISABLED', available: 0 },
]

const BAG_STATUSES = ['PENDING_IN', 'IDLE', 'DELIVERING', 'RECYCLING', 'TRANSFERRING', 'REPAIRING', 'SCRAPPED', 'LOST']
const SPECS = ['S', 'M', 'L']

// 演示袋台账：站点 1 的 44 只 + 站点 2 的 16 只，状态分布贴近真实（空闲最多）
function makeBags(now) {
  const plan = [
    [1, 'IDLE', 30],
    [1, 'DELIVERING', 6],
    [1, 'RECYCLING', 4],
    [1, 'PENDING_IN', 2],
    [1, 'REPAIRING', 1],
    [1, 'TRANSFERRING', 1],
    [2, 'IDLE', 12],
    [2, 'DELIVERING', 2],
    [2, 'RECYCLING', 1],
    [2, 'SCRAPPED', 1],
  ]
  const bags = []
  let id = 1000
  let serial = 1
  for (const [stationId, status, count] of plan) {
    for (let i = 0; i < count; i += 1) {
      const spec = SPECS[id % 3]
      const code = bagCode(spec, '2612', String(serial).padStart(5, '0'))
      bags.push({
        id: id++,
        bagCode: code,
        spec,
        stationId,
        stationName: STATIONS[stationId - 1].name,
        status,
        useCount: (id * 7) % 21,
        maxUseCount: 30,
        batchNo: `BB20261201${String((serial % 4) + 1).padStart(4, '0')}`,
        createdAt: at(40 - (serial % 30), 9, 30, 0, now),
      })
      serial += 1
    }
  }
  return bags
}

// 演示订单：六个状态各至少一单，另有一单逾期
function makeOrders(bags, now) {
  const pick = (status) => bags.find((b) => b.status === status && b.stationId === 1) ?? bags[0]
  const seed = [
    { no: 'OD2026121910153012', type: 'PICKUP', status: 'PENDING_USE', bag: pick('DELIVERING'), days: 0, hour: 10, overdue: false },
    { no: 'OD2026121817420915', type: 'SEND', status: 'IN_USE', bag: pick('DELIVERING'), days: 1, hour: 17, overdue: false },
    { no: 'OD2026121811014688', type: 'PICKUP', status: 'IN_USE', bag: bags[31], days: 1, hour: 11, overdue: true },
    { no: 'OD2026121715302241', type: 'SEND', status: 'RETURNING', bag: pick('RECYCLING'), days: 2, hour: 15, overdue: false },
    { no: 'OD2026121510223377', type: 'PICKUP', status: 'FINISHED', bag: pick('IDLE'), days: 4, hour: 10, overdue: false },
    { no: 'OD2026121409011263', type: 'SEND', status: 'CANCELLED', bag: pick('IDLE'), days: 5, hour: 9, overdue: false },
    { no: 'OD2026112808550190', type: 'PICKUP', status: 'LOST', bag: bags[bags.length - 1], days: 21, hour: 8, overdue: true },
  ]
  return seed.map((s, i) => {
    const order = {
      orderNo: s.no,
      orderType: s.type,
      status: s.status,
      bagCode: s.bag.bagCode,
      userId: 7 + (i % 3),
      borrowStationId: s.bag.stationId,
      returnStationId: null,
      recycleStationId: null,
      overdueFlag: s.overdue,
      pickupCodes: null,
      parcelCount: null,
      expressCompany: null,
      trackingNo: null,
      recipientName: null,
      recipientPhoneMask: null,
      lostReason: null,
      borrowedAt: at(s.days, s.hour, 15, 30, now),
      startedAt: null,
      returnDeclaredAt: null,
      finishedAt: null,
      cancelledAt: null,
      lostAt: null,
    }
    if (s.status !== 'PENDING_USE' && s.status !== 'CANCELLED') {
      order.startedAt = at(s.days, s.hour, 40, 0, now)
      if (s.type === 'PICKUP') {
        order.pickupCodes = `A${10 + i},B${20 + i}`
        order.parcelCount = 1 + (i % 3)
      } else {
        order.expressCompany = ['SF', 'JD', 'ZTO', 'YTO'][i % 4]
        order.trackingNo = `SF${String(1029384756 + i * 37)}`
        order.recipientName = ['林晓', '周宁', '陈默', '苏禾'][i % 4]
        order.recipientPhoneMask = maskPhone(`139000000${String(10 + i).padStart(2, '0')}`)
      }
    }
    if (s.status === 'RETURNING' || s.status === 'FINISHED') {
      order.returnStationId = s.bag.stationId
      order.returnDeclaredAt = at(s.days, s.hour + 1, 5, 0, now)
    }
    if (s.status === 'FINISHED') {
      order.recycleStationId = s.bag.stationId
      order.finishedAt = at(s.days - 1, 14, 20, 0, now)
    }
    if (s.status === 'CANCELLED') order.cancelledAt = at(s.days, s.hour, 50, 0, now)
    if (s.status === 'LOST') {
      order.lostAt = at(s.days - 14, 16, 0, 0, now)
      order.lostReason = '连续 14 天未归还，多次联系未果'
    }
    return order
  })
}

export function buildWorld(now = Date.now()) {
  const bags = makeBags(now)
  const orders = makeOrders(bags, now)

  const myOrders = orders.slice(0, 4)
  const holdingCount = myOrders.filter((o) => ['PENDING_USE', 'IN_USE', 'RETURNING'].includes(o.status)).length

  const statusDistribution = Object.fromEntries(BAG_STATUSES.map((s) => [s, 0]))
  for (const bag of bags) statusDistribution[bag.status] += 1

  const nonTerminal = (bag) => !['PENDING_IN', 'SCRAPPED', 'LOST'].includes(bag.status)

  const stockSeries = ['IDLE', 'DELIVERING', 'RECYCLING', 'TRANSFERRING', 'REPAIRING']
    .map((status) => ({
      status,
      data: [1, 2].map((stationId) => bags.filter((b) => b.stationId === stationId && b.status === status).length),
    }))

  const pendingRecycles = orders
    .filter((o) => o.status === 'RETURNING')
    .map((o) => ({
      orderNo: o.orderNo,
      bagCode: o.bagCode,
      orderType: o.orderType,
      returnDeclaredAt: o.returnDeclaredAt,
      userPhoneMask: maskPhone('13900000021'),
    }))

  const users = [
    { id: 1, phone: '13800000000', nickname: '平台管理员', role: 'PLATFORM_ADMIN', stationId: null, status: 'ENABLED', mustChangePassword: false, lastLoginAt: at(0, 9, 0, 0, now), createdAt: at(120, 9, 0, 0, now) },
    { id: 2, phone: '13800000001', nickname: '东区站管理员', role: 'STATION_ADMIN', stationId: 1, status: 'ENABLED', mustChangePassword: false, lastLoginAt: at(0, 8, 30, 0, now), createdAt: at(120, 9, 10, 0, now) },
    { id: 3, phone: '13800000002', nickname: '西区站管理员', role: 'STATION_ADMIN', stationId: 2, status: 'ENABLED', mustChangePassword: false, lastLoginAt: at(1, 18, 0, 0, now), createdAt: at(118, 9, 20, 0, now) },
    { id: 4, phone: '13800000003', nickname: '南区站管理员', role: 'STATION_ADMIN', stationId: 3, status: 'ENABLED', mustChangePassword: false, lastLoginAt: null, createdAt: at(90, 9, 30, 0, now) },
    { id: 7, phone: '13900000001', nickname: '演示用户', role: 'USER', stationId: null, status: 'ENABLED', mustChangePassword: false, lastLoginAt: at(0, 10, 15, 0, now), createdAt: at(60, 10, 0, 0, now) },
    { id: 8, phone: '13900000002', nickname: '林晓', role: 'USER', stationId: null, status: 'ENABLED', mustChangePassword: false, lastLoginAt: at(2, 19, 0, 0, now), createdAt: at(45, 11, 0, 0, now) },
    { id: 9, phone: '13900000003', nickname: '周宁', role: 'USER', stationId: null, status: 'DISABLED', mustChangePassword: false, lastLoginAt: at(30, 12, 0, 0, now), createdAt: at(40, 12, 0, 0, now) },
  ]

  const allocations = [
    { id: 51, allocationNo: 'AL202612180001', fromStationId: 1, toStationId: 2, plannedCount: 10, shippedCount: 6, receivedCount: 0, status: 'IN_TRANSIT', dispatchFinished: false, dispatchedAt: at(1, 14, 0, 0, now), completedAt: null, remark: '西区站库存偏低，补货', createdAt: at(1, 11, 0, 0, now) },
    { id: 52, allocationNo: 'AL202612160002', fromStationId: 1, toStationId: 2, plannedCount: 8, shippedCount: 8, receivedCount: 8, status: 'COMPLETED', dispatchFinished: true, dispatchedAt: at(4, 10, 0, 0, now), completedAt: at(3, 16, 0, 0, now), remark: null, createdAt: at(4, 9, 0, 0, now) },
    { id: 53, allocationNo: 'AL202612190003', fromStationId: 2, toStationId: 1, plannedCount: 5, shippedCount: 0, receivedCount: 0, status: 'CREATED', dispatchFinished: false, dispatchedAt: null, completedAt: null, remark: '晚间高峰备货', createdAt: at(0, 8, 40, 0, now) },
    { id: 54, allocationNo: 'AL202612100004', fromStationId: 1, toStationId: 3, plannedCount: 4, shippedCount: 0, receivedCount: 0, status: 'CANCELLED', dispatchFinished: false, dispatchedAt: null, completedAt: null, remark: '南区站临时停用', createdAt: at(9, 15, 0, 0, now) },
  ]

  const maintenance = [
    { id: 301, bagId: bags[36].id, bagCode: bags[36].bagCode, stationId: 1, type: 'REPAIR', description: '袋口拉链卡顿，无法完全闭合', status: 'OPEN', result: null, reporterId: 2, handlerId: null, closedAt: null, createdAt: at(2, 9, 20, 0, now), updatedAt: at(2, 9, 20, 0, now) },
    { id: 302, bagId: bags[59].id, bagCode: bags[59].bagCode, stationId: 2, type: 'SCRAP', description: '袋身破损约 5cm，无法修复', status: 'CLOSED', result: 'SCRAPPED', reporterId: 3, handlerId: 3, closedAt: at(6, 15, 0, 0, now), createdAt: at(7, 10, 0, 0, now), updatedAt: at(6, 15, 0, 0, now) },
    { id: 303, bagId: bags[30].id, bagCode: bags[30].bagCode, stationId: 1, type: 'REPAIR', description: '二维码标签磨损，识别困难', status: 'CLOSED', result: 'REPAIRED', reporterId: 2, handlerId: 2, closedAt: at(5, 11, 30, 0, now), createdAt: at(6, 14, 0, 0, now), updatedAt: at(5, 11, 30, 0, now) },
  ]

  const disinfections = bags.slice(32, 44).map((bag, i) => ({
    id: 400 + i,
    batchNo: `DS2026121${(i % 3) + 7}000${(i % 2) + 1}`,
    stationId: bag.stationId,
    bagCode: bag.bagCode,
    method: ['UV', 'SPRAY', 'HEAT'][i % 3],
    result: i % 5 === 4 ? 'FAIL' : 'PASS',
    defectDesc: i % 5 === 4 ? '袋身有污渍，需二次清洁' : null,
    operatorId: 2,
    disinfectedAt: at(1 + (i % 4), 9 + (i % 8), 10, 0, now),
  }))

  const inventoryChecks = [
    {
      checkNo: 'IC202612180001',
      stationId: 1,
      bookCount: 44,
      actualCount: 43,
      diffCount: -1,
      diff: { missing: [{ bagCode: bags[5].bagCode }], extra: [] },
      remark: '货架 B 区少一只，明日复核',
      createdAt: at(1, 20, 0, 0, now),
    },
    {
      checkNo: 'IC202612110002',
      stationId: 1,
      bookCount: 41,
      actualCount: 41,
      diffCount: 0,
      diff: { missing: [], extra: [] },
      remark: null,
      createdAt: at(8, 20, 0, 0, now),
    },
  ]

  const events = ['CREATE', 'STOCK_IN', 'BORROW', 'START_USE', 'DECLARE_RETURN', 'RECYCLE', 'DISINFECT_PASS', 'REPAIR', 'TRANSFER_OUT']
  const stockRecords = bags.slice(0, 24).map((bag, i) => {
    const event = events[i % events.length]
    const direction = ['STOCK_IN', 'RECYCLE', 'DISINFECT_PASS', 'TRANSFER_IN'].includes(event) ? 'IN' : ['BORROW', 'DECLARE_RETURN', 'TRANSFER_OUT', 'SCRAP'].includes(event) ? 'OUT' : 'NONE'
    return {
      createdAt: at(i % 12, 8 + (i % 10), (i * 7) % 60, 0, now),
      bagCode: bag.bagCode,
      event,
      fromStatus: BAG_STATUSES[(i + 1) % 5],
      toStatus: BAG_STATUSES[(i + 2) % 5],
      direction,
      stationId: bag.stationId,
      operatorId: 2,
      operatorRole: i % 4 === 0 ? 'USER' : 'STATION_ADMIN',
      refType: ['ORDER', 'BATCH', 'ALLOCATION', 'DISINFECT'][i % 4],
      refNo: orders[i % orders.length].orderNo,
      remark: null,
    }
  })

  const auditModules = ['AUTH', 'ORDER', 'BAG', 'STOCK', 'DISINFECT', 'ALLOCATION', 'USER', 'STATION']
  const auditActions = ['LOGIN', 'BORROW', 'STOCK_IN', 'RECYCLE', 'DISINFECT', 'CREATE_ALLOCATION', 'UPDATE_USER', 'DISABLE_USER', 'RESET_PASSWORD']
  const auditLogs = Array.from({ length: 36 }, (_, i) => {
    const result = i % 9 === 4 ? 'DENIED' : i % 7 === 3 ? 'FAIL' : 'SUCCESS'
    const module = auditModules[i % auditModules.length]
    const action = auditActions[i % auditActions.length]
    return {
      id: 9000 + i,
      userId: [1, 2, 3, 7][i % 4],
      role: ['PLATFORM_ADMIN', 'STATION_ADMIN', 'STATION_ADMIN', 'USER'][i % 4],
      module,
      action,
      target: i % 4 === 0 ? orders[i % orders.length].orderNo : bags[i % bags.length].bagCode,
      httpMethod: i % 3 === 0 ? 'POST' : i % 3 === 1 ? 'PUT' : 'GET',
      requestUri: `/api/v1/${module.toLowerCase()}`,
      paramsMasked: i % 5 === 0 ? '{"phone":"138****0000"}' : null,
      result,
      errorCode: result === 'SUCCESS' ? null : result === 'DENIED' ? 2001 : 4001,
      ip: '127.0.0.1',
      costMs: 4 + ((i * 13) % 90),
      createdAt: at(i % 6, 8 + (i % 12), (i * 11) % 60, (i * 17) % 60, now),
    }
  })

  const traces = (bag) => [
    { createdAt: at(40, 9, 30, 0, now), fromStatus: null, toStatus: 'PENDING_IN', event: 'CREATE', stationId: bag.stationId, stationName: bag.stationName, operatorNickname: '平台管理员', operatorRole: 'PLATFORM_ADMIN', refType: 'BATCH', refNo: bag.batchNo, remark: null },
    { createdAt: at(38, 10, 0, 0, now), fromStatus: 'PENDING_IN', toStatus: 'IDLE', event: 'STOCK_IN', stationId: bag.stationId, stationName: bag.stationName, operatorNickname: `${bag.stationName}管理员`, operatorRole: 'STATION_ADMIN', refType: 'STOCK_IN', refNo: null, remark: null },
    { createdAt: at(12, 14, 20, 0, now), fromStatus: 'IDLE', toStatus: 'DELIVERING', event: 'BORROW', stationId: bag.stationId, stationName: bag.stationName, operatorNickname: '演示用户', operatorRole: 'USER', refType: 'ORDER', refNo: orders[0].orderNo, remark: null },
    { createdAt: at(12, 14, 45, 0, now), fromStatus: 'DELIVERING', toStatus: 'DELIVERING', event: 'START_USE', stationId: bag.stationId, stationName: bag.stationName, operatorNickname: '演示用户', operatorRole: 'USER', refType: 'ORDER', refNo: orders[0].orderNo, remark: null },
  ]

  return {
    now,
    stations: STATIONS,
    bags,
    orders,
    myOrders,
    holdingCount,
    users,
    allocations,
    maintenance,
    disinfections,
    inventoryChecks,
    stockRecords,
    auditLogs,
    pendingRecycles,
    traces,
    statusDistribution,
    nonTerminal,
    stockSeries,
    totalBags: bags.length,
  }
}
