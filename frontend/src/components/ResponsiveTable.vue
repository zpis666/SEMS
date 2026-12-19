<script setup>
import { computed, ref, watch } from 'vue'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { useGsap } from '@/utils/useGsap'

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

// 实时刷新后，让"内容变了的行"闪一下底色：列表从后端整体替换，用户看不出哪一行被谁改了。
// 只在已有数据上更新时触发（首次加载、翻页、换筛选不闪）。
// 桌面表格按行号找行（Element Plus 的 <tr> 不带 data-row-key，且固定列会复制同一行到第二个表格里，
// 所以两个表格都要覆盖）；手机卡片带 data-row-key，按行键匹配。
const root = ref(null)
const { runOr } = useGsap(root)
let lastPrints = new Map()
let primed = false

const rowKeyValue = (row, index) => String(row?.[props.rowKey] ?? `#${index}`)
const rowFingerprint = (row) => JSON.stringify(row ?? null)

// 加一帧强调类，下一帧移除，由 CSS 过渡把底色淡出
function flash(node) {
  node.classList.add('is-row-flash')
  requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove('is-row-flash')))
}

// rows：当前数据；prints：行键 → 内容指纹
function markChangedRows(rows, prints) {
  const changed = [...prints].filter(([key, print]) => lastPrints.has(key) && lastPrints.get(key) !== print).map(([key]) => key)
  if (!changed.length) return
  const el = root.value
  if (!el) return
  // 手机卡片：行键写在 data-row-key 上
  for (const node of el.querySelectorAll('.sems-rcard[data-row-key]')) {
    if (changed.includes(node.dataset.rowKey)) flash(node)
  }
  // 桌面表格：按行号找到变化行所在的 <tr>（表体与固定列两个表格都覆盖）
  rows.forEach((row, index) => {
    if (!changed.includes(rowKeyValue(row, index))) return
    for (const tr of el.querySelectorAll(`.el-table__body tr.el-table__row:nth-of-type(${index + 1})`)) flash(tr)
  })
}

watch(
  () => props.data,
  (rows) => {
    const list = rows ?? []
    const prints = new Map(list.map((row, index) => [rowKeyValue(row, index), rowFingerprint(row)]))
    lastPrints = prints
    if (!primed) {
      primed = true
      return
    }
    // 这只是状态提示，不依赖 GSAP：动效关闭时同样要能看出哪一行变了
    runOr(() => markChangedRows(list, prints), () => markChangedRows(list, prints))
  },
  { flush: 'post' },
)
</script>

<template>
  <div
    ref="root"
    class="sems-responsive-table"
  >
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
        :data-row-key="rowKeyValue(row, index)"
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

/* 桌面表格："刚变化"的行先直接上色（无过渡），移除类后由底色过渡淡出 */
:deep(.el-table__body tr > td.el-table__cell) {
  transition: background-color 900ms var(--sems-ease-control);
}

:deep(.el-table__body tr.is-row-flash > td.el-table__cell) {
  background-color: var(--sems-color-primary-soft);
  transition: none;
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
  transition: background-color 900ms var(--sems-ease-control);
}

.sems-rcard.is-row-flash {
  background-color: var(--sems-color-primary-soft);
  transition: none;
}

.sems-rcard__title {
  font-size: var(--sems-text-md);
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
  font-size: var(--sems-text-sm);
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
