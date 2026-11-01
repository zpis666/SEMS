-- 申领扣减（SDS 7.2.2）
-- KEYS[1] = sems:stock:{stationId}
-- 返回：1 扣减成功；0 库存不足；-1 键不存在（需重建）
local v = redis.call('GET', KEYS[1])
if not v then return -1 end
if tonumber(v) <= 0 then return 0 end
redis.call('DECR', KEYS[1])
return 1
