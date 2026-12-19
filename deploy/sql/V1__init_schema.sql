-- =============================================================================
-- SEMS v1.1.0  V1__init_schema.sql —— 建表脚本（11 张表）
-- 口径来源：《设计基线》1.0.0-rc.4 第 5 章；逐字段说明见《数据库设计说明书》第 4 章
-- 运行环境：MySQL 8.0（utf8mb4 / utf8mb4_0900_ai_ci / +08:00）
-- 执行方式：在目标库（默认 sems）内执行；docker 由 /docker-entrypoint-initdb.d 自动执行，
--           手工部署见《数据库设计说明书》7.1。CREATE TABLE IF NOT EXISTS，可重复执行。
-- 约定：
--   1. 不建物理外键，关联字段建索引，引用完整性由服务层保证（基线 5）
--   2. 枚举列 VARCHAR(20) 存编码，CHECK 约束限定取值（与 Java 枚举一致，EnumContractTest 校验）
--   3. CHECK 只表达结构性约束，不承载 C-xx 口径数值（数值只在 application.yml）
--   4. gen_* 为虚拟生成列，只用于条件唯一约束，实体类不映射、应用不写入
--   5. 无物理删除、无逻辑删除；bag_transfer_log、audit_log 只插入
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';

-- -----------------------------------------------------------------------------
-- 1. sys_user 用户账号（三角色）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sys_user (
    id                   BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT COMMENT '主键',
    phone                VARCHAR(11)      NOT NULL COMMENT '手机号（登录名），对外掩码展示',
    password_hash        CHAR(60)         NOT NULL COMMENT 'BCrypt 哈希（cost 10，C-18）',
    nickname             VARCHAR(20)      NOT NULL COMMENT '昵称 1~20 字符',
    role                 VARCHAR(20)      NOT NULL COMMENT '角色：USER/STATION_ADMIN/PLATFORM_ADMIN',
    station_id           BIGINT UNSIGNED  NULL     COMMENT '绑定站点，仅 STATION_ADMIN 必填，其余为空',
    status               VARCHAR(20)      NOT NULL DEFAULT 'ENABLED' COMMENT '账号状态：ENABLED/DISABLED',
    token_version        INT UNSIGNED     NOT NULL DEFAULT 0 COMMENT '令牌版本，改密/禁用/改角色/改站点/重置密码时 +1',
    must_change_password TINYINT(1)       NOT NULL DEFAULT 0 COMMENT '是否须先修改初始密码：1 是',
    last_login_at        DATETIME(3)      NULL     COMMENT '最后登录时间',
    last_login_ip        VARCHAR(45)      NULL     COMMENT '最后登录 IP（IpUtils 解析，兼容 IPv6）',
    created_at           DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at           DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_sys_user_phone (phone),
    KEY idx_sys_user_role_status (role, status),
    KEY idx_sys_user_station_id (station_id),
    CONSTRAINT ck_sys_user_phone   CHECK (REGEXP_LIKE(phone, '^1[3-9][0-9]{9}$', 'c')),
    CONSTRAINT ck_sys_user_role    CHECK (role IN ('USER', 'STATION_ADMIN', 'PLATFORM_ADMIN')),
    CONSTRAINT ck_sys_user_status  CHECK (status IN ('ENABLED', 'DISABLED')),
    CONSTRAINT ck_sys_user_mcp     CHECK (must_change_password IN (0, 1)),
    CONSTRAINT ck_sys_user_station CHECK ((role = 'STATION_ADMIN' AND station_id IS NOT NULL)
                                       OR (role <> 'STATION_ADMIN' AND station_id IS NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '用户账号';

-- -----------------------------------------------------------------------------
-- 2. station 共享站点
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS station (
    id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    station_code   VARCHAR(20)     NOT NULL COMMENT '站点编码，如 ST001',
    name           VARCHAR(50)     NOT NULL COMMENT '站点名称',
    address        VARCHAR(200)    NOT NULL COMMENT '地址',
    open_hours     VARCHAR(50)     NULL     COMMENT '营业时间，如 08:00-22:00',
    warn_threshold INT UNSIGNED    NOT NULL COMMENT '低库存预警阈值：可用库存 < 阈值即预警',
    status         VARCHAR(20)     NOT NULL DEFAULT 'ENABLED' COMMENT '站点状态：ENABLED/DISABLED',
    created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_station_code (station_code),
    UNIQUE KEY uk_station_name (name),
    CONSTRAINT ck_station_status CHECK (status IN ('ENABLED', 'DISABLED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '共享站点';

-- -----------------------------------------------------------------------------
-- 3. bag 快递袋档案（只由 BagStateMachine 写入）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bag (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    bag_code      VARCHAR(18)     NOT NULL COMMENT '袋码 SJB-{规格}-{yyMM}-{5位流水}-{校验位}（基线 10.1）',
    spec          VARCHAR(20)     NOT NULL COMMENT '规格：S/M/L',
    station_id    BIGINT UNSIGNED NOT NULL COMMENT '当前所属站点（存放或最后经手），仅回收确认、调拨入库时变更',
    status        VARCHAR(20)     NOT NULL COMMENT '袋状态（8 个，基线 4.1）',
    use_count     INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '已复用次数，T06 时 +1',
    max_use_count INT UNSIGNED    NOT NULL COMMENT '最大复用次数，建档时取 C-06',
    version       INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '乐观锁版本，每次转移 +1',
    batch_no      VARCHAR(20)     NOT NULL COMMENT '建档批次号 BB{yyyyMMdd}{4位序号}',
    created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '建档时间',
    updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_bag_code (bag_code),
    KEY idx_bag_station_status (station_id, status),
    KEY idx_bag_batch_no (batch_no),
    CONSTRAINT ck_bag_code   CHECK (REGEXP_LIKE(bag_code, '^SJB-[SML]-[0-9]{4}-[0-9]{5}-[0-9A-HJ-NP-RT-X]$', 'c')),
    CONSTRAINT ck_bag_spec   CHECK (spec IN ('S', 'M', 'L')),
    CONSTRAINT ck_bag_spec_code CHECK (SUBSTRING(bag_code, 5, 1) = BINARY spec),
    CONSTRAINT ck_bag_status CHECK (status IN ('PENDING_IN', 'IDLE', 'DELIVERING', 'RECYCLING',
                                               'TRANSFERRING', 'REPAIRING', 'SCRAPPED', 'LOST')),
    CONSTRAINT ck_bag_use    CHECK (max_use_count >= 1 AND use_count <= max_use_count)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '快递袋档案';

-- -----------------------------------------------------------------------------
-- 4. bag_order 快递订单（= 快递袋使用记录）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bag_order (
    id                   BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT COMMENT '主键',
    order_no             VARCHAR(20)      NOT NULL COMMENT '订单号 OD{yyyyMMddHHmmss}{4位随机}',
    client_request_id    VARCHAR(36)      NOT NULL COMMENT '客户端幂等键（UUID），取袋重试复用',
    order_type           VARCHAR(20)      NOT NULL COMMENT '订单类型：PICKUP 取件 / SEND 寄件',
    user_id              BIGINT UNSIGNED  NOT NULL COMMENT '取袋用户',
    bag_id               BIGINT UNSIGNED  NOT NULL COMMENT '袋 id',
    bag_code             VARCHAR(18)      NOT NULL COMMENT '袋码（冗余，便于展示与查询）',
    borrow_station_id    BIGINT UNSIGNED  NOT NULL COMMENT '取袋站点',
    return_station_id    BIGINT UNSIGNED  NULL     COMMENT '申报归还站点（T05）',
    recycle_station_id   BIGINT UNSIGNED  NULL     COMMENT '回收确认站点（T06）',
    status               VARCHAR(20)      NOT NULL COMMENT '订单状态（6 个，基线 4.2）',
    pickup_codes         VARCHAR(100)     NULL     COMMENT '[PICKUP] 取件码，逗号分隔（C-29）',
    parcel_count         TINYINT UNSIGNED NULL     COMMENT '[PICKUP] 包裹件数（C-29）',
    express_company      VARCHAR(20)      NULL     COMMENT '[SEND] 快递公司（C-15）',
    tracking_no          VARCHAR(30)      NULL     COMMENT '[SEND] 运单号（C-29），与快递公司联合唯一',
    recipient_name       VARCHAR(20)      NULL     COMMENT '[SEND] 收件人姓名（C-29）',
    recipient_phone_mask VARCHAR(11)      NULL     COMMENT '[SEND] 收件人手机号掩码 138****1234，不存明文',
    overdue_flag         TINYINT(1)       NOT NULL DEFAULT 0 COMMENT '逾期标记（C-02），置 1 后不清除',
    lost_reason          VARCHAR(300)     NULL     COMMENT '遗失责任说明（T16）；T08 找回备注追加在末尾',
    borrowed_at          DATETIME(3)      NOT NULL COMMENT '取袋时间（T02）',
    started_at           DATETIME(3)      NULL     COMMENT '启用登记时间（T04）',
    return_declared_at   DATETIME(3)      NULL     COMMENT '申报归还时间（T05）',
    finished_at          DATETIME(3)      NULL     COMMENT '完成时间（T06）',
    cancelled_at         DATETIME(3)      NULL     COMMENT '取消时间（T03/T07）',
    lost_at              DATETIME(3)      NULL     COMMENT '确认遗失时间（T16）',
    version              INT UNSIGNED     NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
    created_at           DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at           DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    gen_holding_bag_id   BIGINT UNSIGNED  GENERATED ALWAYS AS (
                             CASE WHEN status IN ('PENDING_USE', 'IN_USE', 'RETURNING') THEN bag_id END
                         ) VIRTUAL COMMENT '[生成列] 在持订单的 bag_id，用于"一袋至多一个在持订单"唯一约束',
    PRIMARY KEY (id),
    UNIQUE KEY uk_bag_order_no (order_no),
    UNIQUE KEY uk_bag_order_client_req (client_request_id),
    UNIQUE KEY uk_bag_order_express_tracking (express_company, tracking_no),
    UNIQUE KEY uk_bag_order_holding_bag (gen_holding_bag_id),
    KEY idx_bag_order_user_status (user_id, status),
    KEY idx_bag_order_bag_status (bag_id, status),
    KEY idx_bag_order_status_borrowed (status, borrowed_at),
    KEY idx_bag_order_borrowed_at (borrowed_at),
    KEY idx_bag_order_finished_at (finished_at),
    KEY idx_bag_order_borrow_station_finished (borrow_station_id, finished_at),
    KEY idx_bag_order_return_station_status (return_station_id, status),
    KEY idx_bag_order_recycle_station_id (recycle_station_id),
    CONSTRAINT ck_bag_order_type    CHECK (order_type IN ('PICKUP', 'SEND')),
    CONSTRAINT ck_bag_order_status  CHECK (status IN ('PENDING_USE', 'IN_USE', 'RETURNING',
                                                      'FINISHED', 'CANCELLED', 'LOST')),
    CONSTRAINT ck_bag_order_express CHECK (express_company IN ('SF', 'JD', 'YTO', 'ZTO', 'STO',
                                                               'YUNDA', 'EMS', 'OTHER')),
    CONSTRAINT ck_bag_order_overdue CHECK (overdue_flag IN (0, 1)),
    CONSTRAINT ck_bag_order_phone_mask CHECK (REGEXP_LIKE(recipient_phone_mask, '^1[0-9]{2}[*]{4}[0-9]{4}$', 'c')),
    CONSTRAINT ck_bag_order_pickup_fields CHECK (order_type = 'PICKUP'
        OR (pickup_codes IS NULL AND parcel_count IS NULL)),
    CONSTRAINT ck_bag_order_send_fields CHECK (order_type = 'SEND'
        OR (express_company IS NULL AND tracking_no IS NULL
            AND recipient_name IS NULL AND recipient_phone_mask IS NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '快递订单';

-- -----------------------------------------------------------------------------
-- 5. bag_transfer_log 状态流转日志（追溯 + 出入库流水；只由 BagStateMachine 插入）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bag_transfer_log (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    bag_id          BIGINT UNSIGNED NOT NULL COMMENT '袋 id',
    bag_code        VARCHAR(18)     NOT NULL COMMENT '袋码',
    from_status     VARCHAR(20)     NULL     COMMENT '前态；T00 建档为空',
    to_status       VARCHAR(20)     NOT NULL COMMENT '后态',
    event           VARCHAR(20)     NOT NULL COMMENT '事件编码（16 个，基线 4.3）',
    stock_direction VARCHAR(20)     NOT NULL COMMENT '出入库方向：IN/OUT/NONE',
    station_id      BIGINT UNSIGNED NOT NULL COMMENT '事件发生站点',
    operator_id     BIGINT UNSIGNED NOT NULL COMMENT '操作人',
    operator_role   VARCHAR(20)     NOT NULL COMMENT '操作人角色（快照）',
    ref_type        VARCHAR(20)     NOT NULL DEFAULT 'NONE' COMMENT '关联单据类型：ORDER/ALLOCATION/DISINFECT/MAINTENANCE/NONE',
    ref_no          VARCHAR(32)     NULL     COMMENT '关联单号；ref_type=NONE 时为空',
    remark          VARCHAR(300)    NULL     COMMENT '备注（用户备注 + 系统备注，如跨站投放）',
    created_at      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '转移时间',
    updated_at      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（只插入，恒等于 created_at）',
    PRIMARY KEY (id),
    KEY idx_btl_bag_code_created (bag_code, created_at),
    KEY idx_btl_station_dir_created (station_id, stock_direction, created_at),
    KEY idx_btl_ref (ref_type, ref_no),
    KEY idx_btl_bag_id (bag_id),
    CONSTRAINT ck_btl_from_status CHECK (from_status IN ('PENDING_IN', 'IDLE', 'DELIVERING', 'RECYCLING',
                                                         'TRANSFERRING', 'REPAIRING', 'SCRAPPED', 'LOST')),
    CONSTRAINT ck_btl_to_status   CHECK (to_status IN ('PENDING_IN', 'IDLE', 'DELIVERING', 'RECYCLING',
                                                       'TRANSFERRING', 'REPAIRING', 'SCRAPPED', 'LOST')),
    CONSTRAINT ck_btl_event       CHECK (event IN ('CREATE', 'STOCK_IN', 'BORROW', 'CANCEL', 'START_USE',
                                                   'DECLARE_RETURN', 'RECYCLE', 'RECYCLE_UNUSED',
                                                   'DISINFECT_PASS', 'DISINFECT_FAIL', 'REPAIR', 'REPAIR_DONE',
                                                   'SCRAP', 'TRANSFER_OUT', 'TRANSFER_IN', 'CONFIRM_LOST')),
    CONSTRAINT ck_btl_direction   CHECK (stock_direction IN ('IN', 'OUT', 'NONE')),
    CONSTRAINT ck_btl_role        CHECK (operator_role IN ('USER', 'STATION_ADMIN', 'PLATFORM_ADMIN')),
    CONSTRAINT ck_btl_ref_type    CHECK (ref_type IN ('ORDER', 'ALLOCATION', 'DISINFECT', 'MAINTENANCE', 'NONE')),
    CONSTRAINT ck_btl_ref_no      CHECK ((ref_type = 'NONE' AND ref_no IS NULL)
                                      OR (ref_type <> 'NONE' AND ref_no IS NOT NULL)),
    CONSTRAINT ck_btl_create      CHECK ((event = 'CREATE') = (from_status IS NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '袋状态流转日志';

-- -----------------------------------------------------------------------------
-- 6. disinfect_record 消毒记录（逐袋一行）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS disinfect_record (
    id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    batch_no       VARCHAR(20)     NOT NULL COMMENT '消毒批次号 DS{yyyyMMdd}{4位序号}，同一次提交共用',
    station_id     BIGINT UNSIGNED NOT NULL COMMENT '消毒站点',
    bag_id         BIGINT UNSIGNED NOT NULL COMMENT '袋 id',
    bag_code       VARCHAR(18)     NOT NULL COMMENT '袋码',
    method         VARCHAR(20)     NOT NULL COMMENT '消毒方法（C-16）：UV/SPRAY/HEAT',
    result         VARCHAR(20)     NOT NULL COMMENT '结果：PASS/FAIL',
    defect_desc    VARCHAR(200)    NULL     COMMENT '缺陷说明，FAIL 时必填',
    operator_id    BIGINT UNSIGNED NOT NULL COMMENT '操作人',
    disinfected_at DATETIME(3)     NOT NULL COMMENT '消毒登记时间',
    created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    KEY idx_disinfect_batch_no (batch_no),
    KEY idx_disinfect_station_time (station_id, disinfected_at),
    KEY idx_disinfect_bag_code (bag_code),
    KEY idx_disinfect_bag_id (bag_id),
    CONSTRAINT ck_disinfect_method CHECK (method IN ('UV', 'SPRAY', 'HEAT')),
    CONSTRAINT ck_disinfect_result CHECK (result IN ('PASS', 'FAIL')),
    CONSTRAINT ck_disinfect_defect CHECK (result = 'PASS' OR defect_desc IS NOT NULL)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '消毒记录';

-- -----------------------------------------------------------------------------
-- 7. maintenance_record 维修报废记录
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS maintenance_record (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    bag_id        BIGINT UNSIGNED NOT NULL COMMENT '袋 id',
    bag_code      VARCHAR(18)     NOT NULL COMMENT '袋码',
    station_id    BIGINT UNSIGNED NOT NULL COMMENT '登记站点',
    type          VARCHAR(20)     NOT NULL COMMENT '类型：REPAIR 维修 / SCRAP 报废',
    description   VARCHAR(200)    NOT NULL COMMENT '破损描述、缺陷说明或报废原因',
    status        VARCHAR(20)     NOT NULL COMMENT '状态：OPEN/CLOSED',
    result        VARCHAR(20)     NULL     COMMENT '处理结果：REPAIRED/SCRAPPED，OPEN 时为空',
    reporter_id   BIGINT UNSIGNED NOT NULL COMMENT '登记人',
    handler_id    BIGINT UNSIGNED NULL     COMMENT '处理人（关闭时写入）',
    closed_at     DATETIME(3)     NULL     COMMENT '关闭时间',
    created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '登记时间',
    updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    gen_open_bag_id BIGINT UNSIGNED GENERATED ALWAYS AS (
                        CASE WHEN status = 'OPEN' THEN bag_id END
                    ) VIRTUAL COMMENT '[生成列] OPEN 记录的 bag_id，用于"一袋至多一条 OPEN 维修记录"唯一约束',
    PRIMARY KEY (id),
    UNIQUE KEY uk_maint_open_bag (gen_open_bag_id),
    KEY idx_maint_bag_status (bag_id, status),
    KEY idx_maint_station_created (station_id, created_at),
    KEY idx_maint_bag_code (bag_code),
    CONSTRAINT ck_maint_type   CHECK (type IN ('REPAIR', 'SCRAP')),
    CONSTRAINT ck_maint_status CHECK (status IN ('OPEN', 'CLOSED')),
    CONSTRAINT ck_maint_result CHECK (result IN ('REPAIRED', 'SCRAPPED')),
    CONSTRAINT ck_maint_close  CHECK ((status = 'OPEN' AND result IS NULL AND handler_id IS NULL AND closed_at IS NULL)
                                   OR (status = 'CLOSED' AND result IS NOT NULL AND handler_id IS NOT NULL AND closed_at IS NOT NULL)),
    CONSTRAINT ck_maint_scrap  CHECK (type = 'REPAIR' OR (status = 'CLOSED' AND result = 'SCRAPPED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '维修报废记录';

-- -----------------------------------------------------------------------------
-- 8. inventory_check 库存盘点单（一次性记录，不改袋状态）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inventory_check (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    check_no     VARCHAR(20)     NOT NULL COMMENT '盘点单号 IC{yyyyMMdd}{4位序号}',
    station_id   BIGINT UNSIGNED NOT NULL COMMENT '盘点站点',
    book_count   INT UNSIGNED    NOT NULL COMMENT '账面数：本站 IDLE 袋数',
    actual_count INT UNSIGNED    NOT NULL COMMENT '实盘数：去重后的扫码袋数',
    diff_count   INT UNSIGNED    NOT NULL COMMENT '差异数 = 盘亏数 + 盘盈数',
    diff_detail  JSON            NOT NULL COMMENT '差异详情 {"missing":[...],"extra":[...]}',
    remark       VARCHAR(200)    NULL     COMMENT '备注',
    operator_id  BIGINT UNSIGNED NOT NULL COMMENT '盘点人',
    created_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '盘点时间',
    updated_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_inventory_check_no (check_no),
    KEY idx_inventory_station_created (station_id, created_at),
    CONSTRAINT ck_inventory_detail CHECK (JSON_CONTAINS_PATH(diff_detail, 'all', '$.missing', '$.extra')
                                      AND JSON_TYPE(JSON_EXTRACT(diff_detail, '$.missing')) = 'ARRAY'
                                      AND JSON_TYPE(JSON_EXTRACT(diff_detail, '$.extra')) = 'ARRAY')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '库存盘点单';

-- -----------------------------------------------------------------------------
-- 9. allocation_order 站间调拨单
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS allocation_order (
    id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    allocation_no     VARCHAR(20)     NOT NULL COMMENT '调拨单号 AL{yyyyMMdd}{4位序号}',
    from_station_id   BIGINT UNSIGNED NOT NULL COMMENT '源站',
    to_station_id     BIGINT UNSIGNED NOT NULL COMMENT '目标站',
    planned_count     INT UNSIGNED    NOT NULL COMMENT '计划数量',
    shipped_count     INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '已出库数 = 明细数',
    received_count    INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '已核收数 = RECEIVED 明细数',
    status            VARCHAR(20)     NOT NULL DEFAULT 'CREATED' COMMENT '状态：CREATED/IN_TRANSIT/COMPLETED/CANCELLED',
    dispatch_finished TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '源站已点"出库完成"：1 是，之后不再接受出库',
    created_by        BIGINT UNSIGNED NOT NULL COMMENT '建单人（平台管理员）',
    dispatched_at     DATETIME(3)     NULL     COMMENT '首只袋出库时间',
    completed_at      DATETIME(3)     NULL     COMMENT '完成时间',
    remark            VARCHAR(200)    NULL     COMMENT '备注',
    version           INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '乐观锁版本',
    created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '建单时间',
    updated_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_allocation_no (allocation_no),
    KEY idx_allocation_from_status (from_station_id, status),
    KEY idx_allocation_to_status (to_station_id, status),
    CONSTRAINT ck_allocation_status   CHECK (status IN ('CREATED', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT ck_allocation_stations CHECK (from_station_id <> to_station_id),
    CONSTRAINT ck_allocation_counts   CHECK (planned_count >= 1 AND shipped_count <= planned_count
                                          AND received_count <= shipped_count),
    CONSTRAINT ck_allocation_finished CHECK (dispatch_finished IN (0, 1)),
    CONSTRAINT ck_allocation_cancel   CHECK (status <> 'CANCELLED' OR shipped_count = 0)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '站间调拨单';

-- -----------------------------------------------------------------------------
-- 10. allocation_detail 调拨明细（源站出库扫码时逐袋生成）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS allocation_detail (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    allocation_id BIGINT UNSIGNED NOT NULL COMMENT '调拨单 id',
    bag_id        BIGINT UNSIGNED NOT NULL COMMENT '袋 id',
    bag_code      VARCHAR(18)     NOT NULL COMMENT '袋码',
    status        VARCHAR(20)     NOT NULL DEFAULT 'SHIPPED' COMMENT '状态：SHIPPED/RECEIVED/LOST',
    shipped_at    DATETIME(3)     NOT NULL COMMENT '出库时间（T14），T17 时限起点',
    received_at   DATETIME(3)     NULL     COMMENT '核收时间（T15）',
    shipped_by    BIGINT UNSIGNED NOT NULL COMMENT '出库人（源站站管）',
    received_by   BIGINT UNSIGNED NULL     COMMENT '核收人（目标站站管）',
    created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间',
    updated_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（LOST 时即确认在途遗失时间）',
    gen_shipped_bag_id BIGINT UNSIGNED GENERATED ALWAYS AS (
                           CASE WHEN status = 'SHIPPED' THEN bag_id END
                       ) VIRTUAL COMMENT '[生成列] 在途明细的 bag_id，用于"一袋至多一条在途明细"唯一约束',
    PRIMARY KEY (id),
    UNIQUE KEY uk_allocation_detail_bag (allocation_id, bag_id),
    UNIQUE KEY uk_allocation_detail_shipped_bag (gen_shipped_bag_id),
    KEY idx_allocation_detail_status (allocation_id, status),
    KEY idx_allocation_detail_bag_code (bag_code),
    CONSTRAINT ck_allocation_detail_status   CHECK (status IN ('SHIPPED', 'RECEIVED', 'LOST')),
    CONSTRAINT ck_allocation_detail_received CHECK ((status = 'RECEIVED') = (received_at IS NOT NULL AND received_by IS NOT NULL))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '调拨明细';

-- -----------------------------------------------------------------------------
-- 11. audit_log 操作审计与登录日志（只由 AuditService 插入；应用账号仅 INSERT、SELECT）
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
    id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
    user_id        BIGINT UNSIGNED NULL     COMMENT '操作人；匿名或令牌无效时为空',
    role           VARCHAR(20)     NULL     COMMENT '操作人角色（快照）',
    module         VARCHAR(20)     NOT NULL COMMENT '模块（SDS 7.6.6 动作字典）',
    action         VARCHAR(32)     NOT NULL COMMENT '动作（SDS 7.6.6 动作字典）',
    target         VARCHAR(128)    NULL     COMMENT '操作目标或批量摘要',
    http_method    VARCHAR(10)     NULL     COMMENT 'HTTP 方法；WebSocket 事件为空',
    request_uri    VARCHAR(255)    NULL     COMMENT '请求路径（不含查询串）',
    params_masked  VARCHAR(2000)   NULL     COMMENT '脱敏后的入参 JSON，超长截断',
    result         VARCHAR(20)     NOT NULL COMMENT '结果：SUCCESS/FAIL/DENIED',
    error_code     INT             NULL     COMMENT '失败时的业务错误码（基线第 7 章）',
    ip             VARCHAR(45)     NULL     COMMENT '客户端 IP（IpUtils）',
    user_agent     VARCHAR(255)    NULL     COMMENT 'User-Agent（截断）',
    cost_ms        INT UNSIGNED    NOT NULL DEFAULT 0 COMMENT '耗时（毫秒）',
    created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '发生时间',
    updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（只插入，恒等于 created_at）',
    PRIMARY KEY (id),
    KEY idx_audit_created (created_at),
    KEY idx_audit_user_created (user_id, created_at),
    KEY idx_audit_module_action_created (module, action, created_at),
    CONSTRAINT ck_audit_role   CHECK (role IN ('USER', 'STATION_ADMIN', 'PLATFORM_ADMIN')),
    CONSTRAINT ck_audit_result CHECK (result IN ('SUCCESS', 'FAIL', 'DENIED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '操作审计日志';
