<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'
import { ORDER_TYPE, enumLabel } from '@/constants/enums'
import { formatDateTime } from '@/utils/format'

// 待回收（申报归还到本站）列表（FR-M3-07）。
// mode="navigate"（工作台）：每行"去回收"进入回收页并带 ?codes= 预填；
// mode="add"（回收页参考列表）：每行"加入清单"，已在清单中的置灰。
const props = defineProps({
  items: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: '',
  },
  mode: {
    type: String,
    default: 'navigate',
    validator: (value) => ['navigate', 'add'].includes(value),
  },
  addedCodes: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['retry', 'add'])
const router = useRouter()

const columns = [
  { prop: 'bagCode', label: '袋码', minWidth: 170, slot: 'bagCode', primary: true },
  { prop: 'orderNo', label: '订单号', minWidth: 170, slot: 'orderNo' },
  { prop: 'orderType', label: '类型', width: 96, formatter: (row) => enumLabel(ORDER_TYPE, row.orderType) },
  { prop: 'userPhoneMask', label: '用户手机', width: 130 },
  {
    prop: 'returnDeclaredAt',
    label: '申报时间',
    minWidth: 160,
    formatter: (row) => formatDateTime(row.returnDeclaredAt),
  },
]

function isAdded(row) {
  return props.addedCodes.includes(row.bagCode)
}

function goRecycle(row) {
  router.push({ path: '/station/recycle', query: { codes: row.bagCode } })
}

// 列表每项的入场（工作台"待回收"时刻的一部分）：同一批数据只播一次，错落 70ms
const root = ref(null)
const { runOr } = useGsap(root)
let lastKey = ''

watch(
  () => props.items,
  (items) => {
    const key = (items ?? []).map((item) => item.bagCode ?? item.orderNo ?? '').join('|')
    if (!key || key === lastKey) {
      lastKey = key
      return
    }
    lastKey = key
    runOr(
      () => {
        const nodes = root.value?.querySelectorAll('.el-table__body tr.el-table__row, .sems-rcard')
        if (nodes?.length) {
          gsap.from(Array.from(nodes), {
            y: 14,
            autoAlpha: 0,
            duration: 0.7,
            stagger: 0.07,
            ease: 'sems-out',
            clearProps: 'transform,opacity,visibility',
          })
        }
      },
      () => {},
    )
  },
  { flush: 'post' },
)
</script>

<template>
  <div
    ref="root"
    class="sems-pending-recycle-list"
  >
    <PageState
      :loading="loading"
      :error="error"
      :empty="!items.length"
      empty-text="暂无待回收袋。用户申报归还到本站后，会出现在这里。"
      empty-glyph="bag"
      @retry="emit('retry')"
    >
      <ResponsiveTable
        :data="items"
        :columns="columns"
        row-key="bagCode"
        empty-text="暂无待回收袋"
      >
        <template #bagCode="{ row }">
          <CodeText :value="row.bagCode" />
        </template>
        <template #orderNo="{ row }">
          <CodeText :value="row.orderNo" />
        </template>
        <template #actions="{ row }">
          <el-button
            v-if="mode === 'navigate'"
            link
            type="primary"
            :aria-label="`去回收袋码 ${row.bagCode}`"
            @click="goRecycle(row)"
          >
            去回收
          </el-button>
          <el-button
            v-else
            link
            type="primary"
            :disabled="isAdded(row)"
            :aria-label="`加入清单 ${row.bagCode}`"
            @click="emit('add', row.bagCode)"
          >
            {{ isAdded(row) ? '已在清单' : '加入清单' }}
          </el-button>
        </template>
      </ResponsiveTable>
    </PageState>
  </div>
</template>

<style scoped>
.sems-pending-recycle-list {
  min-width: 0;
}
</style>
