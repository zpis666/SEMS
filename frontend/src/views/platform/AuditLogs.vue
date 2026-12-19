<script setup>
import { ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import { listAuditLogs } from '@/api/audit'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { AUDIT_RESULT, enumOptions } from '@/constants/enums'
import { rangeToQuery } from '@/views/platform/platformRules'
import AuditLogTable from '@/views/platform/components/AuditLogTable.vue'
import FilterCard from '@/views/platform/components/FilterCard.vue'
import ListCard from '@/views/platform/components/ListCard.vue'
import PagerBar from '@/views/platform/components/PagerBar.vue'

// PG-24 审计日志（FR-M6-06、FR-M6-07）：只读查询，没有修改或删除入口。
// 时间参数格式为 yyyy-MM-dd HH:mm:ss（api/audit.js 约定）。
// 模块取值来自后端 @AuditLog(module=...) 的常量，允许手输其他值以便排查新增模块。
const MODULE_OPTIONS = ['ALLOCATION', 'BAG', 'DISINFECT', 'INVENTORY', 'ORDER', 'RECYCLE', 'STATION', 'USER']
const resultOptions = enumOptions(AUDIT_RESULT)
const range = ref(null)

const list = usePagedList((params) => listAuditLogs(params, { silent: true }), { immediate: true })

function search() {
  Object.assign(list.query, rangeToQuery(range.value, ' '))
  list.search()
}

function resetFilters() {
  range.value = null
  list.reset()
}

function onPage(page) {
  list.pageNum.value = page
  list.reload()
}

// userId 只保留正整数
function setUserId(value) {
  const n = Number(value)
  list.query.userId = Number.isInteger(n) && n > 0 ? n : undefined
}

useWsEvent('ws:resync', list.reload)
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="审计日志"
      subtitle="只读查询：记录不可修改或删除；入参已在写入时脱敏"
    />

    <FilterCard>
      <el-form-item label="模块">
        <el-select
          :model-value="list.query.module"
          clearable
          filterable
          allow-create
          placeholder="全部模块"
          @update:model-value="(value) => (list.query.module = value)"
        >
          <el-option
            v-for="item in MODULE_OPTIONS"
            :key="item"
            :label="item"
            :value="item"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="动作">
        <el-input
          :model-value="list.query.action"
          clearable
          maxlength="32"
          placeholder="如 BATCH_CREATE"
          @update:model-value="(value) => (list.query.action = value)"
          @keyup.enter="search"
        />
      </el-form-item>
      <el-form-item label="结果">
        <el-select
          :model-value="list.query.result"
          clearable
          placeholder="全部结果"
          @update:model-value="(value) => (list.query.result = value)"
        >
          <el-option
            v-for="opt in resultOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="操作人 ID">
        <el-input
          :model-value="list.query.userId ?? ''"
          clearable
          inputmode="numeric"
          placeholder="用户 ID"
          @update:model-value="setUserId"
          @keyup.enter="search"
        />
      </el-form-item>
      <el-form-item label="时间">
        <el-date-picker
          v-model="range"
          type="datetimerange"
          range-separator="至"
          start-placeholder="开始时间"
          end-placeholder="结束时间"
          clearable
        />
      </el-form-item>
      <template #actions>
        <el-button @click="search">
          查询
        </el-button>
        <el-button
          link
          type="primary"
          @click="resetFilters"
        >
          重置
        </el-button>
      </template>
    </FilterCard>

    <ListCard
      title="审计记录"
      :subtitle="`共 ${list.total.value} 条`"
    >
      <PageState
        :loading="list.loading.value"
        :error="list.errorMessage.value"
        :empty="list.records.value.length === 0"
        empty-text="没有符合条件的审计记录"
        empty-glyph="search"
        @retry="list.reload"
      >
        <AuditLogTable :rows="list.records.value" />
      </PageState>
      <template #footer>
        <PagerBar
          :page="list.pageNum.value"
          :size="list.pageSize.value"
          :total="list.total.value"
          @update:page="onPage"
          @update:size="list.changePageSize"
        />
      </template>
    </ListCard>
  </div>
</template>
