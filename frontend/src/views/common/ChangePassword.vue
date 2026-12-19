<script setup>
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Lock } from '@element-plus/icons-vue'
import AuthFrame from '@/components/AuthFrame.vue'
import PasswordHint from '@/components/PasswordHint.vue'
import { changePassword } from '@/api/user'
import { PASSWORD_PATTERN } from '@/constants/limits'
import { useUserStore } from '@/stores/user'

// PG-03 修改密码（FR-M1-06）：初始密码账号强制进入且不可跳过（无"返回"）；
// 后端在修改成功后 token_version+1，当前令牌即失效，因此成功后清登录态并回到登录页，要求重新登录。
const router = useRouter()
const user = useUserStore()

const formRef = ref(null)
const form = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: '',
})
const submitting = ref(false)
const errorMessage = ref('')

const forced = computed(() => user.profile?.mustChangePassword === true)

const rules = {
  oldPassword: [{ required: true, message: '请输入原密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (!PASSWORD_PATTERN.test(value ?? '')) callback(new Error('密码需 8~32 位，同时包含字母和数字，不含空格'))
        else if (value === form.oldPassword) callback(new Error('新密码不能与原密码相同'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value === form.newPassword) callback()
        else callback(new Error('两次输入的新密码不一致'))
      },
      trigger: 'blur',
    },
  ],
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace(user.homePath)
}

async function submit() {
  const valid = await formRef.value
    ?.validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  submitting.value = true
  errorMessage.value = ''
  try {
    await changePassword({ oldPassword: form.oldPassword, newPassword: form.newPassword }, { silent: true })
  } catch (err) {
    errorMessage.value = err?.message || '修改失败，请稍后重试'
    submitting.value = false
    return
  }
  submitting.value = false
  // 令牌已因 token_version 递增而失效：清登录态，回登录页重新登录
  user.clear()
  ElMessage.success('密码已修改，请重新登录')
  await router.replace({ path: '/login' })
}
</script>

<template>
  <AuthFrame
    title="修改密码"
    :subtitle="forced ? '请先设置新密码，完成后才能使用其他功能' : '修改后需要重新登录'"
    :brand="false"
  >
    <el-alert
      v-if="forced"
      class="sems-change-password__alert"
      type="warning"
      :closable="false"
      show-icon
      title="您的账号使用的是初始密码或管理员重置后的密码，需先修改后才能继续使用。"
    />
    <el-alert
      v-if="errorMessage"
      class="sems-change-password__alert"
      type="error"
      :closable="false"
      show-icon
      :title="errorMessage"
    />

    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      size="large"
      status-icon
      @submit.prevent="submit"
    >
      <el-form-item
        label="原密码"
        prop="oldPassword"
      >
        <el-input
          v-model="form.oldPassword"
          type="password"
          show-password
          autocomplete="current-password"
          placeholder="请输入当前密码"
        >
          <template #prefix>
            <el-icon><Lock /></el-icon>
          </template>
        </el-input>
      </el-form-item>

      <el-form-item
        label="新密码"
        prop="newPassword"
      >
        <el-input
          v-model="form.newPassword"
          type="password"
          show-password
          autocomplete="new-password"
          placeholder="8~32 位，包含字母和数字"
        >
          <template #prefix>
            <el-icon><Lock /></el-icon>
          </template>
        </el-input>
        <PasswordHint :value="form.newPassword" />
      </el-form-item>

      <el-form-item
        label="确认新密码"
        prop="confirmPassword"
      >
        <el-input
          v-model="form.confirmPassword"
          type="password"
          show-password
          autocomplete="new-password"
          placeholder="再次输入新密码"
        >
          <template #prefix>
            <el-icon><Lock /></el-icon>
          </template>
        </el-input>
      </el-form-item>

      <div class="sems-change-password__actions">
        <el-button
          v-if="!forced"
          class="sems-change-password__back"
          @click="goBack"
        >
          返回
        </el-button>
        <el-button
          type="primary"
          class="sems-change-password__submit"
          :loading="submitting"
          native-type="submit"
        >
          确认修改
        </el-button>
      </div>
    </el-form>
  </AuthFrame>
</template>

<style scoped>
.sems-change-password__alert {
  margin-bottom: var(--sems-space-4);
}

.sems-change-password__actions {
  display: flex;
  gap: var(--sems-space-3);
  margin-top: var(--sems-space-4);
}

.sems-change-password__back {
  flex: 0 0 auto;
  height: var(--sems-control-height-lg);
}

.sems-change-password__submit {
  flex: 1;
  height: var(--sems-control-height-lg);
  font-weight: 600;
}
</style>
