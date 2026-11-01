<script setup>
import { computed } from 'vue'
import { CircleCheck, CircleClose } from '@element-plus/icons-vue'
import { passwordRules } from '@/utils/password'

// 密码规则实时提示（PG-02、PG-03，C-18）：每条规则满足时打勾，未满足时打叉
const props = defineProps({
  value: {
    type: String,
    default: '',
  },
})

const rules = computed(() => passwordRules(props.value))
const empty = computed(() => !props.value)
</script>

<template>
  <ul
    class="sems-password-hint"
    aria-label="密码规则"
  >
    <li
      v-for="rule in rules"
      :key="rule.key"
      class="sems-password-hint__item"
      :class="{ 'is-ok': !empty && rule.ok, 'is-bad': !empty && !rule.ok }"
      :data-rule="rule.key"
    >
      <el-icon v-if="!empty">
        <CircleCheck v-if="rule.ok" />
        <CircleClose v-else />
      </el-icon>
      <span>{{ rule.label }}</span>
    </li>
  </ul>
</template>

<style scoped>
.sems-password-hint {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sems-space-1) var(--sems-space-3);
  margin: var(--sems-space-1) 0 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  color: var(--sems-text-secondary);
}

.sems-password-hint__item {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.sems-password-hint__item.is-ok {
  color: var(--sems-color-success);
}

.sems-password-hint__item.is-bad {
  color: var(--sems-color-danger);
}
</style>
