<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Lock, Phone } from '@element-plus/icons-vue'
import AuthFrame from '@/components/AuthFrame.vue'
import { useCaptcha } from '@/utils/useCaptcha'
import { PHONE_PATTERN } from '@/constants/limits'
import { safeRedirect } from '@/router/redirect'
import { useUserStore } from '@/stores/user'

// PG-01 登录（FR-M1-01、FR-M1-03、FR-M1-12）：验证码每次必填；失败后自动刷新验证码并清空输入
const route = useRoute()
const router = useRouter()
const user = useUserStore()

const formRef = ref(null)
const form = reactive({
  phone: '',
  password: '',
  captchaCode: '',
})
const { captcha, load: loadCaptchaImage } = useCaptcha()
const submitting = ref(false)
const errorMessage = ref('')
const showPassword = ref(false)

const rules = {
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { pattern: PHONE_PATTERN, message: '手机号格式不正确', trigger: 'blur' },
  ],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
  captchaCode: [{ required: true, message: '请输入验证码', trigger: 'blur' }],
}

// 注册成功后经 history.state 回填手机号（不放进 URL，避免个人信息出现在查询串中）
function prefillPhone() {
  const phone = window.history.state?.phone
  if (typeof phone === 'string' && PHONE_PATTERN.test(phone)) form.phone = phone
}

// 刷新验证码时同时清空输入（旧答案已作废）
async function loadCaptcha() {
  form.captchaCode = ''
  await loadCaptchaImage()
}

// 登录后去向：须改密先去改密页；否则回跳 redirect（已校验为站内路径），再不行回角色首页
function destination() {
  if (user.profile?.mustChangePassword) return '/change-password'
  const redirect = safeRedirect(route.query.redirect, '')
  if (redirect && !redirect.startsWith('/login')) return redirect
  return user.homePath
}

async function submit() {
  const valid = await formRef.value
    ?.validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  if (!captcha.captchaId) {
    await loadCaptcha()
    if (!captcha.captchaId) return
  }

  submitting.value = true
  errorMessage.value = ''
  try {
    await user.login(
      {
        phone: form.phone,
        password: form.password,
        captchaId: captcha.captchaId,
        captchaCode: form.captchaCode.trim(),
      },
      { silent: true },
    )
    await router.replace(destination())
  } catch (err) {
    // 错误文案已由 request 按错误码映射为中文（1002/1003/1004/1005/5001 等）
    errorMessage.value = err?.message || '登录失败，请稍后重试'
    form.password = ''
    loadCaptcha()
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  prefillPhone()
  loadCaptcha()
})
</script>

<template>
  <AuthFrame
    title="登录"
    subtitle="使用手机号和密码登录"
  >
    <el-alert
      v-if="errorMessage"
      class="sems-login__alert"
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
        label="手机号"
        prop="phone"
      >
        <el-input
          v-model="form.phone"
          maxlength="11"
          inputmode="numeric"
          autocomplete="username"
          placeholder="请输入 11 位手机号"
          clearable
        >
          <template #prefix>
            <el-icon><Phone /></el-icon>
          </template>
        </el-input>
      </el-form-item>

      <el-form-item
        label="密码"
        prop="password"
      >
        <el-input
          v-model="form.password"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="current-password"
          placeholder="请输入密码"
        >
          <template #prefix>
            <el-icon><Lock /></el-icon>
          </template>
          <template #suffix>
            <button
              type="button"
              class="sems-login__toggle"
              :aria-label="showPassword ? '隐藏密码' : '显示密码'"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? '隐藏' : '显示' }}
            </button>
          </template>
        </el-input>
      </el-form-item>

      <el-form-item
        label="验证码"
        prop="captchaCode"
      >
        <div class="sems-login__captcha">
          <el-input
            v-model="form.captchaCode"
            maxlength="8"
            autocomplete="off"
            placeholder="请输入验证码"
          />
          <button
            type="button"
            class="sems-login__captcha-img"
            title="点击刷新验证码"
            aria-label="验证码图片，点击刷新"
            @click="loadCaptcha"
          >
            <img
              v-if="captcha.imageBase64"
              :src="captcha.imageBase64"
              alt="验证码"
            >
            <span v-else>{{ captcha.error || '加载中…' }}</span>
          </button>
        </div>
      </el-form-item>

      <el-button
        type="primary"
        class="sems-login__submit"
        :loading="submitting"
        native-type="submit"
      >
        登录
      </el-button>
    </el-form>

    <template #footer>
      没有账号？
      <router-link
        to="/register"
        class="sems-login__link"
      >
        去注册
      </router-link>
    </template>
  </AuthFrame>
</template>

<style scoped>
.sems-login__alert {
  margin-bottom: var(--sems-space-4);
}

.sems-login__toggle {
  padding: 0 var(--sems-space-1);
  border: 0;
  border-radius: var(--sems-radius-sm);
  background: none;
  color: var(--sems-color-primary);
  font: inherit;
  font-size: var(--sems-text-xs);
  cursor: pointer;
  transition: color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-login__toggle:hover {
  color: var(--sems-color-primary-dark);
}

.sems-login__toggle:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-login__captcha {
  display: flex;
  align-items: stretch;
  gap: var(--sems-space-2);
  width: 100%;
}

.sems-login__captcha :deep(.el-input) {
  flex: 1;
  min-width: 0;
}

.sems-login__captcha-img {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 124px;
  height: var(--sems-control-height-lg);
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--sems-border-strong);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-sunken);
  color: var(--sems-text-secondary);
  font-size: var(--sems-text-xs);
  cursor: pointer;
  transition: border-color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-login__captcha-img:hover {
  border-color: var(--sems-color-primary);
}

.sems-login__captcha-img:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-login__captcha-img img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sems-login__submit {
  width: 100%;
  height: var(--sems-control-height-lg);
  margin-top: var(--sems-space-2);
  font-weight: 600;
}

.sems-login__link {
  color: var(--sems-color-primary);
  text-decoration: none;
  font-weight: 600;
  transition: color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-login__link:hover {
  color: var(--sems-color-primary-dark);
}
</style>
