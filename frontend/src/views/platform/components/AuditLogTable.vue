<script setup>
import { ref } from 'vue'
import { AUDIT_RESULT, ROLE, enumLabel } from '@/constants/enums'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { formatDateTime } from '@/utils/format'
import { AUDIT_RESULT_TYPE, ROLE_TYPE, prettyParams } from '@/views/platform/platformRules'

// 审计日志表（PG-24，FR-M6-06）：桌面为表格，行展开显示脱敏参数；手机档为卡片，参数折叠显示。
// 参数由后端在写入时脱敏，这里只做 JSON 缩进，以 <pre> 文本显示。
// 与 ResponsiveTable 的区别：需要展开行，ResponsiveTable 目前没有展开插槽（见报告"公共层需求"）。
defineProps({
  rows: {
    type: Array,
    default: () => [],
  },
})

const { isMobile } = useBreakpoint()
const expanded = ref(new Set())

function toggle(id) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}

function operatorText(row) {
  return row.userId === null || row.userId === undefined ? '—' : `用户 ${row.userId}`
}

function roleText(row) {
  return row.role ? enumLabel(ROLE, row.role) : '—'
}

function costText(row) {
  return row.costMs === null || row.costMs === undefined ? '—' : `${row.costMs} ms`
}

function errorText(row) {
  return row.errorCode === null || row.errorCode === undefined ? '—' : String(row.errorCode)
}
</script>

<template>
  <div class="sems-audit-table">
    <el-table
      v-if="!isMobile"
      :data="rows"
      row-key="id"
      empty-text="没有符合条件的审计记录"
      class="sems-audit-table__table"
    >
      <el-table-column
        type="expand"
        width="44"
      >
        <template #default="{ row }">
          <div class="sems-audit-table__detail">
            <dl class="sems-audit-table__meta">
              <dt>请求</dt>
              <dd class="sems-code">
                {{ row.httpMethod || '—' }} {{ row.requestUri || '' }}
              </dd>
              <dt>对象</dt>
              <dd class="sems-code">
                {{ row.target || '—' }}
              </dd>
            </dl>
            <div class="sems-audit-table__params-title">
              入参（已脱敏）
            </div>
            <pre
              class="sems-audit-table__params"
              data-testid="audit-params"
            >{{ prettyParams(row.paramsMasked) }}</pre>
          </div>
        </template>
      </el-table-column>
      <el-table-column
        label="时间"
        width="172"
      >
        <template #default="{ row }">
          {{ formatDateTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column
        label="操作人"
        width="96"
      >
        <template #default="{ row }">
          {{ operatorText(row) }}
        </template>
      </el-table-column>
      <el-table-column
        label="角色"
        width="116"
      >
        <template #default="{ row }">
          <el-tag
            v-if="row.role"
            :type="ROLE_TYPE[row.role] ?? 'info'"
            effect="light"
            size="small"
          >
            {{ roleText(row) }}
          </el-tag>
          <span v-else>—</span>
        </template>
      </el-table-column>
      <el-table-column
        label="模块"
        width="118"
      >
        <template #default="{ row }">
          <span class="sems-code">{{ row.module }}</span>
        </template>
      </el-table-column>
      <el-table-column
        label="动作"
        min-width="140"
      >
        <template #default="{ row }">
          <span class="sems-code">{{ row.action }}</span>
        </template>
      </el-table-column>
      <el-table-column
        label="结果"
        width="92"
      >
        <template #default="{ row }">
          <el-tag
            :type="AUDIT_RESULT_TYPE[row.result] ?? 'info'"
            effect="light"
            size="small"
            :data-result="row.result"
          >
            {{ enumLabel(AUDIT_RESULT, row.result) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column
        label="错误码"
        width="80"
      >
        <template #default="{ row }">
          <span class="sems-num">{{ errorText(row) }}</span>
        </template>
      </el-table-column>
      <el-table-column
        label="IP"
        width="128"
      >
        <template #default="{ row }">
          <span class="sems-code">{{ row.ip || '—' }}</span>
        </template>
      </el-table-column>
      <el-table-column
        label="耗时"
        width="76"
      >
        <template #default="{ row }">
          <span class="sems-num">{{ costText(row) }}</span>
        </template>
      </el-table-column>
    </el-table>

    <div
      v-else
      class="sems-audit-table__cards"
    >
      <article
        v-for="row in rows"
        :key="row.id"
        class="sems-card sems-audit-card"
        data-testid="audit-card"
      >
        <div class="sems-audit-card__head">
          <span class="sems-code sems-audit-card__title">{{ row.module }} · {{ row.action }}</span>
          <el-tag
            :type="AUDIT_RESULT_TYPE[row.result] ?? 'info'"
            effect="light"
            size="small"
          >
            {{ enumLabel(AUDIT_RESULT, row.result) }}
          </el-tag>
        </div>
        <dl class="sems-audit-card__fields">
          <dt>时间</dt>
          <dd>{{ formatDateTime(row.createdAt) }}</dd>
          <dt>操作人</dt>
          <dd>{{ operatorText(row) }} · {{ roleText(row) }}</dd>
          <dt>错误码</dt>
          <dd>{{ errorText(row) }}</dd>
          <dt>IP</dt>
          <dd class="sems-code">
            {{ row.ip || '—' }}
          </dd>
        </dl>
        <el-button
          link
          type="primary"
          class="sems-audit-card__toggle"
          @click="toggle(row.id)"
        >
          {{ expanded.has(row.id) ? '收起参数' : '查看参数' }}
        </el-button>
        <pre
          v-if="expanded.has(row.id)"
          class="sems-audit-table__params"
        >{{ prettyParams(row.paramsMasked) }}</pre>
      </article>
      <el-empty
        v-if="!rows.length"
        description="没有符合条件的审计记录"
        :image-size="80"
      />
    </div>
  </div>
</template>

<style scoped>
.sems-audit-table {
  min-width: 0;
  max-width: 100%;
}

.sems-audit-table__table {
  width: 100%;
}

.sems-audit-table__detail {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  padding: var(--sems-space-2) var(--sems-space-3);
  min-width: 0;
}

.sems-audit-table__meta {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: var(--sems-space-1) var(--sems-space-3);
  margin: 0;
  font-size: 13px;
}

.sems-audit-table__meta dt {
  color: var(--sems-text-secondary);
}

.sems-audit-table__meta dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.sems-audit-table__params-title {
  font-size: 13px;
  color: var(--sems-text-secondary);
}

.sems-audit-table__params {
  margin: 0;
  padding: var(--sems-space-3);
  max-height: 240px;
  overflow: auto;
  font-family: var(--sems-font-mono);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--sems-text-regular);
  border: 1px solid var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

.sems-audit-table__cards {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-audit-card {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
}

.sems-audit-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-audit-card__title {
  font-size: var(--sems-text-base);
  font-weight: 600;
  color: var(--sems-text-primary);
  overflow-wrap: anywhere;
}

.sems-audit-card__toggle {
  align-self: flex-start;
}

.sems-audit-card__fields {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: var(--sems-space-1) var(--sems-space-3);
  margin: 0;
  font-size: 13px;
}

.sems-audit-card__fields dt {
  color: var(--sems-text-secondary);
}

.sems-audit-card__fields dd {
  margin: 0;
  min-width: 0;
  color: var(--sems-text-regular);
  overflow-wrap: anywhere;
}
</style>
