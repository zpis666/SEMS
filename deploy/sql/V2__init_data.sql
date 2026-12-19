-- =============================================================================
-- SEMS v1.1.0  V2__init_data.sql —— 初始化数据
-- 口径来源：《设计基线》1.0.0-rc.4 第 5 章"初始化数据"；说明见《数据库设计说明书》6
-- 内容：2 个示例站点；平台管理员 1、站点管理员 2、演示用户 1
-- 初始密码：Sems@2026（BCrypt cost 10 哈希写入；所有初始账号 must_change_password=1，首次登录强制改密）
-- 可重复执行：INSERT ... ON DUPLICATE KEY UPDATE id = id，按唯一键（站点编码、手机号）去重，
--             已存在的行不被覆盖（不会把已改过的密码改回初始密码）
-- 演示用袋不在此写入，经页面或接口建档（T00），以便演示二维码与入库流程
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';

-- 示例站点（warn_threshold 为演示取值，可在站点管理页修改）
INSERT INTO station (station_code, name, address, open_hours, warn_threshold, status)
VALUES ('ST001', '东区站', '校园东区快递驿站', '08:00-22:00', 10, 'ENABLED'),
       ('ST002', '西区站', '校园西区快递驿站', '08:00-22:00', 10, 'ENABLED')
ON DUPLICATE KEY UPDATE id = id;

-- 平台管理员
INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, must_change_password)
VALUES ('13800000000', '$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2',
        '平台管理员', 'PLATFORM_ADMIN', NULL, 'ENABLED', 0, 1)
ON DUPLICATE KEY UPDATE id = id;

-- 站点管理员（station_id 按站点编码取，不依赖自增值）
INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, must_change_password)
SELECT '13800000001', '$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2',
       '东区站管理员', 'STATION_ADMIN', s.id, 'ENABLED', 0, 1
  FROM station s WHERE s.station_code = 'ST001'
ON DUPLICATE KEY UPDATE id = sys_user.id;

INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, must_change_password)
SELECT '13800000002', '$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2',
       '西区站管理员', 'STATION_ADMIN', s.id, 'ENABLED', 0, 1
  FROM station s WHERE s.station_code = 'ST002'
ON DUPLICATE KEY UPDATE id = sys_user.id;

-- 演示用户
INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, must_change_password)
VALUES ('13900000001', '$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2',
        '演示用户', 'USER', NULL, 'ENABLED', 0, 1)
ON DUPLICATE KEY UPDATE id = id;
