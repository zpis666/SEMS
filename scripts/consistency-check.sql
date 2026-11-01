-- =============================================================================
-- SEMS 数据一致性巡检（SDS 8.6；语句说明见《数据库设计说明书》10.4）
-- 每条查询返回违反不变式的行，正常时全部为空。只读，可随时执行。
-- 执行前由调用方设置 C-01 的当前取值（本脚本不写死口径数值），例如：
--   docker exec -i -e MYSQL_PWD=<口令> sems-v1-mysql mysql -usems_app sems --init-command="SET @max_holding=3" < scripts/consistency-check.sql
-- 未设置 @max_holding 时 INV-8 不报任何行。
-- =============================================================================

-- INV-2：DELIVERING 的袋恰有一个在持订单
SELECT 'INV-2' AS inv, b.bag_code, COUNT(o.id) AS holding_orders
  FROM bag b
  LEFT JOIN bag_order o ON o.bag_id = b.id AND o.status IN ('PENDING_USE', 'IN_USE', 'RETURNING')
 WHERE b.status = 'DELIVERING'
 GROUP BY b.id, b.bag_code
HAVING COUNT(o.id) <> 1;

-- INV-3：其余状态的袋没有在持订单
SELECT 'INV-3' AS inv, o.order_no, o.bag_code, o.status AS order_status, b.status AS bag_status
  FROM bag_order o
  JOIN bag b ON b.id = o.bag_id
 WHERE o.status IN ('PENDING_USE', 'IN_USE', 'RETURNING')
   AND b.status <> 'DELIVERING';

-- INV-4：每只袋最新一条流转日志的 to_status = 袋当前状态（无日志的袋同样报出）
SELECT 'INV-4' AS inv, b.bag_code, b.status AS bag_status, l.to_status AS last_log_status
  FROM bag b
  LEFT JOIN bag_transfer_log l ON l.id = (SELECT MAX(x.id) FROM bag_transfer_log x WHERE x.bag_id = b.id)
 WHERE l.id IS NULL OR l.to_status <> b.status;

-- INV-5：TRANSFERRING ⇔ 恰有一条 SHIPPED 明细
SELECT 'INV-5' AS inv, b.bag_code, b.status AS bag_status, COUNT(d.id) AS shipped_details
  FROM bag b
  LEFT JOIN allocation_detail d ON d.bag_id = b.id AND d.status = 'SHIPPED'
 GROUP BY b.id, b.bag_code, b.status
HAVING (b.status = 'TRANSFERRING') <> (COUNT(d.id) = 1);

-- INV-6：调拨单计数与明细一致
SELECT 'INV-6' AS inv, a.allocation_no, a.shipped_count, COUNT(d.id) AS detail_count,
       a.received_count, COALESCE(SUM(d.status = 'RECEIVED'), 0) AS received_details
  FROM allocation_order a
  LEFT JOIN allocation_detail d ON d.allocation_id = a.id
 GROUP BY a.id, a.allocation_no, a.shipped_count, a.received_count
HAVING a.shipped_count <> COUNT(d.id)
    OR a.received_count <> COALESCE(SUM(d.status = 'RECEIVED'), 0);

-- INV-7：REPAIRING ⇔ 恰有一条 OPEN 维修记录
SELECT 'INV-7' AS inv, b.bag_code, b.status AS bag_status, COUNT(m.id) AS open_records
  FROM bag b
  LEFT JOIN maintenance_record m ON m.bag_id = b.id AND m.status = 'OPEN'
 GROUP BY b.id, b.bag_code, b.status
HAVING (b.status = 'REPAIRING') <> (COUNT(m.id) = 1);

-- INV-8：用户在持订单数 ≤ C-01
SELECT 'INV-8' AS inv, user_id, COUNT(*) AS holding_orders
  FROM bag_order
 WHERE status IN ('PENDING_USE', 'IN_USE', 'RETURNING')
 GROUP BY user_id
HAVING COUNT(*) > @max_holding;
