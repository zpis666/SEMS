<script setup>
import { useBreakpoint } from '@/utils/useBreakpoint'

// 分页条（视觉规范第 3 节）：桌面显示总数与每页条数；手机档精简为上一页 / 页码 / 下一页。
// pageSize 上限 C-09 为 100，与 usePagedList 的截断保持一致。
defineProps({
  page: {
    type: Number,
    default: 1,
  },
  size: {
    type: Number,
    default: 10,
  },
  total: {
    type: Number,
    default: 0,
  },
})

const emit = defineEmits(['update:page', 'update:size'])
const { isMobile } = useBreakpoint()
</script>

<template>
  <div class="sems-pager">
    <el-pagination
      :current-page="page"
      :page-size="size"
      :page-sizes="[10, 20, 50, 100]"
      :total="total"
      :size="isMobile ? 'small' : 'default'"
      :layout="isMobile ? 'prev, pager, next' : 'total, sizes, prev, pager, next, jumper'"
      @current-change="(value) => emit('update:page', value)"
      @size-change="(value) => emit('update:size', value)"
    />
  </div>
</template>

<style scoped>
.sems-pager {
  display: flex;
  justify-content: flex-end;
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
}
</style>
