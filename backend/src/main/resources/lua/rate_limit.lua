-- KEYS[1] = sems:rate:{scope}:{key}；ARGV[1] = 上限；ARGV[2] = 窗口秒数
-- INCR 与 EXPIRE 在同一脚本内执行，避免计数键永不过期
local n = redis.call('INCR', KEYS[1])
if n == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[2])
end
if n > tonumber(ARGV[1]) then
    return 0
end
return 1
