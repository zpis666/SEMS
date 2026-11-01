-- 提交后调整 / 补偿（SDS 7.2.2）
-- KEYS[1] = sems:stock:{stationId}；ARGV[1] = 增量（"1" 或 "-1"）
-- 只在键存在时调整：键不存在时由下一次申领从 DB 重建，避免 INCR 凭空建出错误的值
if redis.call('EXISTS', KEYS[1]) == 1 then
  return redis.call('INCRBY', KEYS[1], ARGV[1])
end
return nil
