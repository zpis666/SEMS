// 前端用到的口径（数值只照抄基线第 9 章；后端以 application.yml 的 sems.* 为准）
// 正则与后端 DTO / 校验类逐条一致，便于前端先拦截

// C-01 每用户在持袋数上限（sems.borrow.max-holding）
export const MAX_HOLDING = 3

// C-04 可确认遗失：距取袋天数（sems.order.lost-days）
export const LOST_DAYS = 14

// C-05 可确认在途遗失：距调拨出库小时数（sems.allocation.lost-hours）
export const ALLOCATION_LOST_HOURS = 72

// C-07 扫码批量提交上限：回收/入库/消毒/调拨/盘点（sems.batch.max-size）
export const BATCH_MAX_SIZE = 100

// C-08 单次建档数量上限，含二维码 ZIP（sems.bag.create-max）
export const BAG_CREATE_MAX = 200

// C-09 分页 pageSize 上限（sems.page.max-size）
export const PAGE_MAX_SIZE = 100

// C-18 密码规则：8~32 位，至少含字母和数字（核对 security/ValidPasswordValidator：\S 即不含空白）
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 32
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d)\S{8,32}$/

// C-19 WebSocket 首帧鉴权超时 / 心跳间隔（sems.ws.*）
export const WS_AUTH_TIMEOUT_SECONDS = 10
export const WS_HEARTBEAT_SECONDS = 30

// C-24 前端 WebSocket 断线重连退避：初始 1 秒，指数倍增，上限 30 秒
export const WS_RECONNECT_INITIAL_MS = 1000
export const WS_RECONNECT_MAX_MS = 30000

// C-25 统计 days 参数：取值 1~90，趋势与周转率默认 30
export const STATS_DAYS_MIN = 1
export const STATS_DAYS_MAX = 90
export const STATS_DAYS_DEFAULT = 30

// C-29 启用登记表单约束（核对 order/rules/OrderTransitionRules.validateStartFields）
export const PICKUP_CODES_PATTERN = /^[A-Za-z0-9,]{1,100}$/ // 取件码：字母数字与逗号，≤ 100 字符，选填
export const PARCEL_COUNT_MIN = 1 // 包裹件数 1~10（PICKUP 必填）
export const PARCEL_COUNT_MAX = 10
export const TRACKING_NO_PATTERN = /^[A-Za-z0-9]{8,30}$/ // 运单号 8~30 位字母数字（SEND 必填）
export const RECIPIENT_NAME_MAX = 20 // 收件人姓名 1~20 字符（SEND 必填）

// 中国大陆手机号（与后端 LoginReq / 收件人手机号校验一致；入库前收件人号转掩码，C-29）
export const PHONE_PATTERN = /^1[3-9]\d{9}$/
