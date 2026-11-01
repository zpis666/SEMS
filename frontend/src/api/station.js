// 站点（基线 6 站点 6 个端点；路径以 StationController 为准）
import http from '@/utils/request'

/** GET /stations 站点列表（含可用库存；用户只见启用站点），返回 StationVO[] */
export function listStations(config) {
  return http.get('/stations', config)
}

/** GET /stations/warnings 低库存预警列表，返回 StationWarningVO[] */
export function listStationWarnings(config) {
  return http.get('/stations/warnings', config)
}

/** POST /stations 新建站点。body: StationSaveReq {stationCode, name, address, openHours, warnThreshold}，返回 StationVO */
export function createStation(data, config) {
  return http.post('/stations', data, config)
}

/** PUT /stations/{id} 修改站点。body: StationSaveReq {stationCode, name, address, openHours, warnThreshold} */
export function updateStation(id, data, config) {
  return http.put(`/stations/${encodeURIComponent(id)}`, data, config)
}

/** PUT /stations/{id}/status 启停站点（停用前置：无非终态袋，否则 4011）。body: StationStatusReq {status} */
export function updateStationStatus(id, data, config) {
  return http.put(`/stations/${encodeURIComponent(id)}/status`, data, config)
}

/** GET /stations/{id}/inventory 站点库存，返回 StationInventoryVO {stationId, counts, available, warnThreshold, belowWarning} */
export function getStationInventory(id, config) {
  return http.get(`/stations/${encodeURIComponent(id)}/inventory`, config)
}
