<script setup>
import { computed, ref } from 'vue'
import { ArrowDown } from '@element-plus/icons-vue'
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

function isOpen(checkNo) {
  return expanded.value.includes(checkNo)
}

function toggle(checkNo) {
  expanded.value = isOpen(checkNo)
    ? expanded.value.filter((no) => no !== checkNo)
    : [...expanded.value, checkNo]
}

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
      :empty="!records.length"
      empty-text="暂无盘点记录。完成一次盘点后，记录会出现在这里。"
      empty-glyph="box"
      @retry="reload"
    >
      <ul class="sems-inventory-history__list">
        <li
          v-for="row in records"
          :key="row.checkNo"
          class="sems-inventory-history__item"
        >
          <button
            type="button"
            class="sems-inventory-history__summary"
            :aria-expanded="isOpen(row.checkNo) ? 'true' : 'false'"
            @click="toggle(row.checkNo)"
          >
            <span class="sems-inventory-history__main">
              <CodeText :value="row.checkNo" />
              <span class="sems-muted">{{ formatDateTime(row.createdAt) }}</span>
            </span>
            <span class="sems-inventory-history__nums">
              <span>账面 <strong class="sems-num">{{ row.bookCount }}</strong></span>
              <span>实盘 <strong class="sems-num">{{ row.actualCount }}</strong></span>
              <span :class="row.diffCount ? 'is-danger' : 'is-ok'">
                差异 <strong class="sems-num">{{ row.diffCount }}</strong>
              </span>
            </span>
            <el-icon
              class="sems-inventory-history__chevron"
              :class="{ 'is-open': isOpen(row.checkNo) }"
            >
              <ArrowDown />
            </el-icon>
          </button>

          <div
            v-show="isOpen(row.checkNo)"
            class="sems-inventory-history__detail"
          >
            <p
              v-if="row.remark"
              class="sems-inventory-history__remark sems-muted"
            >
              备注：{{ row.remark }}
            </p>
            <div>
              <h3 class="sems-inventory-history__subtitle">
                盘亏（账面有、实盘无）<span class="sems-num">{{ missingOf(row).length }}</span> 只
              </h3>
              <ul
                v-if="missingOf(row).length"
                class="sems-inventory-history__items"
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
                class="sems-inventory-history__none"
              >
                无
              </p>
            </div>
            <div>
              <h3 class="sems-inventory-history__subtitle">
                盘盈（实盘有、账面无）<span class="sems-num">{{ extraOf(row).length }}</span> 只
              </h3>
              <ul
                v-if="extraOf(row).length"
                class="sems-inventory-history__items"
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
                class="sems-inventory-history__none"
              >
                无
              </p>
            </div>
          </div>
        </li>
      </ul>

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
.sems-inventory-history {
  min-width: 0;
}

.sems-inventory-history__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.sems-inventory-history__item + .sems-inventory-history__item {
  border-top: 1px solid var(--sems-border);
}

.sems-inventory-history__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2) var(--sems-space-3);
  width: 100%;
  padding: 12px var(--sems-space-2);
  border: 0;
  border-radius: var(--sems-radius-sm);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-inventory-history__summary:hover {
  background-color: var(--sems-bg-tint);
}

.sems-inventory-history__summary:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: -2px;
}

.sems-inventory-history__main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--sems-space-1) var(--sems-space-2);
  min-width: 0;
}

.sems-inventory-history__nums {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--sems-space-1) var(--sems-space-3);
  margin-left: auto;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-regular);
  white-space: nowrap;
}

.sems-inventory-history__nums strong {
  font-weight: 600;
}

.sems-inventory-history__nums .is-danger {
  color: var(--sems-color-danger);
}

.sems-inventory-history__nums .is-ok {
  color: var(--sems-color-success);
}

.sems-inventory-history__chevron {
  flex-shrink: 0;
  color: var(--sems-text-secondary);
  transition: transform var(--sems-dur-base) var(--sems-ease-control);
}

.sems-inventory-history__chevron.is-open {
  transform: rotate(180deg);
}

.sems-inventory-history__detail {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  padding: 0 var(--sems-space-2) var(--sems-space-4);
}

.sems-inventory-history__remark {
  margin: 0;
  font-size: var(--sems-text-sm);
}

.sems-inventory-history__subtitle {
  margin: 0 0 var(--sems-space-2);
  font-size: var(--sems-text-sm);
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-inventory-history__items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sems-inventory-history__items li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
  font-size: var(--sems-text-sm);
}

.sems-inventory-history__none {
  margin: 0;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-placeholder);
}

@media (max-width: 767px) {
  .sems-inventory-history__nums {
    margin-left: 0;
    width: 100%;
    white-space: normal;
  }

  .sems-inventory-history__chevron {
    margin-left: auto;
  }
}
</style>
