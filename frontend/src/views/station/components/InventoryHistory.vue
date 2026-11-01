<script setup>
import { computed, ref } from 'vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import { listInventoryChecks } from '@/api/inventory'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { formatDateTime } from '@/utils/format'
import { extraReason } from '@/views/station/helpers'
import { useUserStore } from '@/stores/user'

// PG-15 盘点历史（FR-M3-14）：每单显示账面、实盘、差异数；展开后看盘亏与盘盈明细。
// 用可折叠列表代替 el-table 展开行，手机档不出现横向滚动（F2-00 第 6 条）。
const { isMobile } = useBreakpoint()
const user = useUserStore()
const stationId = computed(() => user.profile?.stationId ?? null)

const expanded = ref([])

const {
  records,
  total,
  loading,
  errorMessage,
  pageNum,
  pageSize,
  reload,
  changePageSize,
} = usePagedList(
  (params) => listInventoryChecks(params, { silent: true }),
  { immediate: true },
)

function missingOf(row) {
  return row.diff?.missing ?? []
}

function extraOf(row) {
  return row.diff?.extra ?? []
}

useWsEvent('STOCK_CHANGED', reload)
useWsEvent('ws:resync', reload)

// 页面提交盘点后主动刷新历史
defineExpose({ reload })
</script>

<template>
  <div class="sems-inventory-history">
    <PageState
      :loading="loading"
      :error="errorMessage"
      :empty="!loading && !records.length"
      empty-text="暂无盘点记录。完成一次盘点后，记录会出现在这里。"
      @retry="reload"
    >
      <el-collapse
        v-model="expanded"
        class="sems-inventory-history__list"
      >
        <el-collapse-item
          v-for="row in records"
          :key="row.checkNo"
          :name="row.checkNo"
        >
          <template #title>
            <div class="sems-inventory-history__head">
              <CodeText :value="row.checkNo" />
              <span class="sems-muted">{{ formatDateTime(row.createdAt) }}</span>
              <span class="sems-inventory-history__nums">
                账面 <strong class="sems-num">{{ row.bookCount }}</strong>
                · 实盘 <strong class="sems-num">{{ row.actualCount }}</strong>
                · 差异
                <strong
                  class="sems-num"
                  :class="row.diffCount ? 'is-danger' : 'is-ok'"
                >{{ row.diffCount }}</strong>
              </span>
            </div>
          </template>
          <div class="sems-inventory-history__detail">
            <p
              v-if="row.remark"
              class="sems-muted"
            >
              备注：{{ row.remark }}
            </p>
            <div>
              <h3 class="sems-inventory-history__subtitle">
                盘亏（账面有、实盘无）{{ missingOf(row).length }} 只
              </h3>
              <ul
                v-if="missingOf(row).length"
                class="sems-inventory-history__list-items"
              >
                <li
                  v-for="item in missingOf(row)"
                  :key="item.bagCode"
                >
                  <CodeText :value="item.bagCode" />
                </li>
              </ul>
              <p
                v-else
                class="sems-muted"
              >
                无
              </p>
            </div>
            <div>
              <h3 class="sems-inventory-history__subtitle">
                盘盈（实盘有、账面无）{{ extraOf(row).length }} 只
              </h3>
              <ul
                v-if="extraOf(row).length"
                class="sems-inventory-history__list-items"
              >
                <li
                  v-for="item in extraOf(row)"
                  :key="item.bagCode"
                >
                  <CodeText :value="item.bagCode" />
                  <span class="sems-muted">{{ extraReason(item, stationId) }}</span>
                </li>
              </ul>
              <p
                v-else
                class="sems-muted"
              >
                无
              </p>
            </div>
          </div>
        </el-collapse-item>
      </el-collapse>
      <div class="sems-station-pager">
        <el-pagination
          v-model:current-page="pageNum"
          :page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          :layout="isMobile ? 'prev, pager, next' : 'total, sizes, prev, pager, next'"
          :size="isMobile ? 'small' : 'default'"
          background
          @current-change="reload"
          @size-change="changePageSize"
        />
      </div>
    </PageState>
  </div>
</template>

<style scoped>
.sems-inventory-history__list {
  border: 0;
}

.sems-inventory-history__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2) var(--sems-space-3);
  min-width: 0;
}

.sems-inventory-history__nums {
  font-size: 13px;
  color: var(--sems-text-regular);
}

.sems-inventory-history__nums .is-danger {
  color: var(--sems-color-danger);
}

.sems-inventory-history__nums .is-ok {
  color: var(--sems-color-success);
}

.sems-inventory-history__detail {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  padding-bottom: var(--sems-space-2);
}

.sems-inventory-history__subtitle {
  margin: 0 0 var(--sems-space-2);
  font-size: 14px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-inventory-history__list-items {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-1);
  margin: 0;
  padding-left: var(--sems-space-4);
}

.sems-inventory-history__list-items li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
}
</style>
