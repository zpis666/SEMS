<script setup>
import { onMounted, ref } from 'vue'
import { listStations } from '@/api/station'

// 站点下拉（SDS 10.8）：只列启用站点；showStock 时选项右侧显示可用库存，库存为 0 时灰显
defineProps({
  modelValue: {
    type: Number,
    default: null,
  },
  showStock: {
    type: Boolean,
    default: false,
  },
  placeholder: {
    type: String,
    default: '请选择站点',
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'change'])

const stations = ref([])
const loading = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const list = await listStations({ silent: true })
    stations.value = (list ?? []).filter((station) => station.status === 'ENABLED')
  } catch (err) {
    error.value = err?.message || '站点加载失败'
  } finally {
    loading.value = false
  }
}

function onChange(id) {
  emit('update:modelValue', id)
  emit(
    'change',
    stations.value.find((station) => station.id === id) ?? null,
  )
}

onMounted(load)

defineExpose({ reload: load })
</script>

<template>
  <div class="sems-station-select">
    <el-select
      :model-value="modelValue"
      class="sems-station-select__select"
      filterable
      :loading="loading"
      :disabled="disabled"
      :placeholder="placeholder"
      no-data-text="暂无可选站点"
      @update:model-value="onChange"
    >
      <el-option
        v-for="station in stations"
        :key="station.id"
        :value="station.id"
        :label="station.name"
      >
        <div
          class="sems-station-select__option"
          :class="{ 'is-empty': showStock && station.available === 0 }"
        >
          <span class="sems-station-select__name">{{ station.name }}</span>
          <span
            v-if="showStock"
            class="sems-num sems-station-select__stock"
          >
            可用 {{ station.available }}
          </span>
        </div>
      </el-option>
    </el-select>
    <template v-if="error">
      <span class="sems-muted">{{ error }}</span>
      <el-button
        link
        type="primary"
        @click="load"
      >
        重试
      </el-button>
    </template>
  </div>
</template>

<style scoped>
.sems-station-select {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
  max-width: 100%;
}

.sems-station-select__select {
  flex: 1;
  min-width: 0;
}

.sems-station-select__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-station-select__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sems-station-select__stock {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--sems-text-regular);
}

.sems-station-select__option.is-empty .sems-station-select__name,
.sems-station-select__option.is-empty .sems-station-select__stock {
  color: var(--sems-text-placeholder);
}
</style>
