// 业务枚举的中文名（编码照后端 Java 枚举与 deploy/sql/V1 的 CHECK 约束核对）。
// 每项 { label }；没有中文名的文档口径直接以编码显示，并在报告中列为待确认。

// 角色（基线 2.1）；核对 security/Role.java
export const ROLE = {
  USER: { label: '普通用户' },
  STATION_ADMIN: { label: '站点管理员' },
  PLATFORM_ADMIN: { label: '平台管理员' },
}

// 订单类型（基线 2.2）；核对 order/rules/OrderStatus.java
export const ORDER_TYPE = {
  PICKUP: { label: '取件用袋' },
  SEND: { label: '寄件用袋' },
}

// 规格 S/M/L（基线 10.1）；文档未给中文名，直接显示编码。核对 bag/dto/BatchCreateReq 与 V1 ck_bag_spec
export const BAG_SPEC = {
  S: { label: 'S' },
  M: { label: 'M' },
  L: { label: 'L' },
}

// 快递公司（C-15，8 项）；核对 order/rules/OrderTransitionRules.EXPRESS_COMPANIES
export const EXPRESS_COMPANY = {
  SF: { label: '顺丰' },
  JD: { label: '京东' },
  YTO: { label: '圆通' },
  ZTO: { label: '中通' },
  STO: { label: '申通' },
  YUNDA: { label: '韵达' },
  EMS: { label: '邮政' },
  OTHER: { label: '其他' },
}

// 消毒方法（C-16，3 项）；核对 disinfect/dto/DisinfectMethod.java
export const DISINFECT_METHOD = {
  UV: { label: '紫外线' },
  SPRAY: { label: '消毒液喷洒' },
  HEAT: { label: '高温' },
}

// 消毒结果；核对 disinfect/dto/DisinfectResult.java，中文名取自 SDS 10.6.2
export const DISINFECT_RESULT = {
  PASS: { label: '合格' },
  FAIL: { label: '不合格' },
}

// 用户状态；核对 V1 ck_sys_user_status
export const USER_STATUS = {
  ENABLED: { label: '启用' },
  DISABLED: { label: '禁用' },
}

// 站点状态；核对 V1 ck_station_status、基线 6 站点启停
export const STATION_STATUS = {
  ENABLED: { label: '启用' },
  DISABLED: { label: '停用' },
}

// 调拨单状态（基线 4.6）；核对 V1 ck_allocation_status
export const ALLOCATION_STATUS = {
  CREATED: { label: '已创建' },
  IN_TRANSIT: { label: '在途' },
  COMPLETED: { label: '已完成' },
  CANCELLED: { label: '已取消' },
}

// 调拨明细状态（基线 4.6）；核对 V1 ck_allocation_detail_status
export const ALLOCATION_ITEM_STATUS = {
  SHIPPED: { label: '已出库' },
  RECEIVED: { label: '已核收' },
  LOST: { label: '已遗失' },
}

// 维修报废记录类型与状态（基线 4.3 T11/T13，V1 ck_maint_*）
export const MAINTENANCE_TYPE = {
  REPAIR: { label: '报修' },
  SCRAP: { label: '报废' },
}
export const MAINTENANCE_STATUS = {
  OPEN: { label: '处理中' },
  CLOSED: { label: '已关闭' },
}
export const MAINTENANCE_RESULT = {
  REPAIRED: { label: '已修复' },
  SCRAPPED: { label: '已报废' },
}

// 审计结果（基线 7 安全审计：DENIED 固定用于拒绝类事件）；核对 audit/AuditResult.java
export const AUDIT_RESULT = {
  SUCCESS: { label: '成功' },
  FAIL: { label: '失败' },
  DENIED: { label: '已拒绝' },
}

// 出入库方向（基线 4.3）；核对 statemachine/StockDirection.java
export const STOCK_DIRECTION = {
  IN: { label: '入库' },
  OUT: { label: '出库' },
  NONE: { label: '不计出入库' },
}

// 流转事件中文名（基线 4.3 事件名 T00~T17）；核对 statemachine/BagEvent.java（16 个编码）。
// RECYCLE 同时对应 T06 回收确认与 T08 回收找回（由前态 LOST 区分）；CONFIRM_LOST 对应 T16/T17
export const BAG_EVENT = {
  CREATE: { label: '建档' },
  STOCK_IN: { label: '新袋入库' },
  BORROW: { label: '扫码取袋' },
  CANCEL: { label: '撤回' },
  START_USE: { label: '启用登记' },
  DECLARE_RETURN: { label: '申报归还' },
  RECYCLE: { label: '回收确认' },
  RECYCLE_UNUSED: { label: '未使用回收' },
  DISINFECT_PASS: { label: '消毒合格' },
  DISINFECT_FAIL: { label: '消毒不合格' },
  REPAIR: { label: '报修' },
  REPAIR_DONE: { label: '修复完成' },
  SCRAP: { label: '报废' },
  TRANSFER_OUT: { label: '调拨出库' },
  TRANSFER_IN: { label: '调拨入库' },
  CONFIRM_LOST: { label: '确认遗失' },
}

// 取 label（编码不存在时原样返回，避免页面显示 undefined）
export function enumLabel(map, value) {
  return value != null && Object.hasOwn(map, value) ? map[value].label : (value ?? '')
}

// 下拉选项 [{value, label}]
export function enumOptions(map) {
  return Object.entries(map).map(([value, { label }]) => ({ value, label }))
}

// 流转事件的展示文案：RECYCLE 与 CONFIRM_LOST 各对应两条转移，按前态区分（基线 4.3）
// RECYCLE：LOST → RECYCLING 为 T08 回收找回；其余为 T06 回收确认
// CONFIRM_LOST：TRANSFERRING → LOST 为 T17 确认在途遗失；其余为 T16 确认遗失
export function bagEventLabel(event, fromStatus) {
  if (event === 'RECYCLE' && fromStatus === 'LOST') return '回收找回'
  if (event === 'CONFIRM_LOST' && fromStatus === 'TRANSFERRING') return '确认在途遗失'
  return enumLabel(BAG_EVENT, event)
}
