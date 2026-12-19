<script setup>
import { computed } from 'vue'
import { CircleCheck, CircleClose } from '@element-plus/icons-vue'
import { passwordRules } from '@/utils/password'

// 密码规则实时提示（PG-02、PG-03，C-18）：每条规则满足时打勾、未满足时打叉，未输入时显示中性占位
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
      <el-icon
        v-if="!empty"
        class="sems-password-hint__icon"
      >
        <CircleCheck v-if="rule.ok" />
        <CircleClose v-else />
      </el-icon>
      <span
        v-else
        class="sems-password-hint__dot"
        aria-hidden="true"
      />
      <span>{{ rule.label }}</span>
    </li>
  </ul>
</template>

<style scoped>
.sems-password-hint {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sems-space-1) var(--sems-space-2);
  margin: var(--sems-space-2) 0 0;
  padding: 0;
  width: 100%;
  list-style: none;
  font-size: var(--sems-text-xs);
  line-height: var(--sems-leading-snug);
}

.sems-password-hint__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px var(--sems-space-2) 3px 6px;
  border-radius: var(--sems-radius-full);
  background-color: var(--sems-bg-sunken);
  color: var(--sems-text-secondary);
  transition:
    background-color var(--sems-dur-fast) var(--sems-ease-control),
    color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-password-hint__dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin: 0 3px;
  border: 1px solid var(--sems-text-placeholder);
  border-radius: var(--sems-radius-full);
  background-color: transparent;
}

.sems-password-hint__icon {
  font-size: 12px;
}

.sems-password-hint__item.is-ok {
  background-color: var(--sems-color-success-soft);
  color: var(--sems-color-success);
}

.sems-password-hint__item.is-bad {
  background-color: var(--sems-color-danger-soft);
  color: var(--sems-color-danger);
}
</style>
