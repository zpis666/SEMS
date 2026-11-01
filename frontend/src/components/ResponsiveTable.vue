<script setup>
import { computed } from 'vue'
import { useBreakpoint } from '@/utils/useBreakpoint'

// 表格与卡片自适应（UI-02、SDS 10.7）：桌面/平板用 el-table，手机档（< 768px）渲染卡片列表，
// 整页无横向滚动。列配置：{prop, label, width, minWidth, slot, formatter, mobileHidden, primary}
//   slot：列内容由同名插槽提供（作用域参数 row）；formatter(row) 返回纯文本（无插槽时使用）
//   primary：手机卡片标题列（缺省取第一列）；mobileHidden：手机卡片不显示该字段
// 操作列：提供 #actions 插槽即自动生成"操作"列；手机档放在卡片底部
const props = defineProps({
  data: {
    type: Array,
    default: () => [],
  },
  columns: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  rowKey: {
    type: String,
    default: 'id',
  },
  // 行样式（如批量结果的失败行）：(row) => 类名
  rowClass: {
    type: Function,
    default: null,
  },
  emptyText: {
    type: String,
    default: '暂无数据',
  },
  actionWidth: {
    type: [String, Number],
    default: 160,
  },
})

const { isMobile } = useBreakpoint()

const titleColumn = computed(() => props.columns.find((col) => col.primary) ?? props.columns[0] ?? null)
const fieldColumns = computed(() =>
  props.columns.filter((col) => col !== titleColumn.value && !col.mobileHidden),
)

const rowClassName = ({ row }) => (props.rowClass ? props.rowClass(row) : '')

function rowKeyOf(row, index) {
  return row?.[props.rowKey] ?? index
}

function cellText(col, row) {
  if (!col) return ''
  if (col.formatter) return col.formatter(row)
  const value = row?.[col.prop]
  return value === null || value === undefined || value === '' ? '—' : String(value)
}
</script>

<template>
  <div class="sems-responsive-table">
    <el-table
      v-if="!isMobile"
      v-loading="loading"
      :data="data"
      :row-key="rowKey"
      :row-class-name="rowClassName"
      :empty-text="emptyText"
      class="sems-responsive-table__table"
    >
      <el-table-column
        v-for="(col, index) in columns"
        :key="col.prop ?? index"
        :prop="col.prop"
        :label="col.label"
        :width="col.width"
        :min-width="col.minWidth"
        show-overflow-tooltip
      >
        <template
          v-if="col.slot"
          #default="scope"
        >
          <slot
            :name="col.slot"
            :row="scope.row"
          />
        </template>
        <template
          v-else-if="col.formatter"
          #default="scope"
        >
          {{ col.formatter(scope.row) }}
        </template>
      </el-table-column>
      <el-table-column
        v-if="$slots.actions"
        label="操作"
        :width="actionWidth"
        fixed="right"
      >
        <template #default="scope">
          <slot
            name="actions"
            :row="scope.row"
          />
        </template>
      </el-table-column>
    </el-table>

    <div
      v-else
      v-loading="loading"
      class="sems-responsive-table__cards"
    >
      <div
        v-for="(row, index) in data"
        :key="rowKeyOf(row, index)"
        class="sems-card sems-rcard"
        :class="rowClass ? rowClass(row) : ''"
        data-testid="responsive-card"
      >
        <div class="sems-rcard__title">
          <slot
            v-if="titleColumn && titleColumn.slot"
            :name="titleColumn.slot"
            :row="row"
          />
          <template v-else>
            {{ cellText(titleColumn, row) }}
          </template>
        </div>
        <dl
          v-if="fieldColumns.length"
          class="sems-rcard__fields"
        >
          <template
            v-for="(col, colIndex) in fieldColumns"
            :key="col.prop ?? colIndex"
          >
            <dt>{{ col.label }}</dt>
            <dd>
              <slot
                v-if="col.slot"
                :name="col.slot"
                :row="row"
              />
              <template v-else>
                {{ cellText(col, row) }}
              </template>
            </dd>
          </template>
        </dl>
        <div
          v-if="$slots.actions"
          class="sems-rcard__actions"
        >
          <slot
            name="actions"
            :row="row"
          />
        </div>
      </div>
      <el-empty
        v-if="!loading && !data.length"
        :description="emptyText"
        :image-size="80"
      />
    </div>
  </div>
</template>

<style scoped>
.sems-responsive-table {
  min-width: 0;
  max-width: 100%;
}

.sems-responsive-table__table {
  width: 100%;
}

.sems-responsive-table__cards {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-rcard {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  padding: var(--sems-space-4);
  min-width: 0;
}

.sems-rcard__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--sems-text-primary);
  min-width: 0;
  overflow-wrap: anywhere;
}

.sems-rcard__fields {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: var(--sems-space-2) var(--sems-space-3);
  margin: 0;
  font-size: 13px;
}

.sems-rcard__fields dt {
  color: var(--sems-text-secondary);
}

.sems-rcard__fields dd {
  margin: 0;
  min-width: 0;
  color: var(--sems-text-regular);
  overflow-wrap: anywhere;
}

.sems-rcard__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sems-space-2);
  padding-top: var(--sems-space-2);
  border-top: 1px solid var(--sems-border);
}
</style>
