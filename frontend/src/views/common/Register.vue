<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Lock, Phone, User } from '@element-plus/icons-vue'
import AuthFrame from '@/components/AuthFrame.vue'
import PasswordHint from '@/components/PasswordHint.vue'
import { register } from '@/api/auth'
import { useCaptcha } from '@/utils/useCaptcha'
import { PASSWORD_PATTERN, PHONE_PATTERN } from '@/constants/limits'

// PG-02 注册（FR-M1-01、FR-M1-02）：密码规则 C-18 实时校验并给出提示；成功后回到登录页并回填手机号
// 昵称 1~20 字符，与后端 RegisterReq 的 @Size(max = 20) 一致
const NICKNAME_MAX = 20
const router = useRouter()

const formRef = ref(null)
const form = reactive({
  phone: '',
  nickname: '',
  password: '',
  confirmPassword: '',
  captchaCode: '',
})
const { captcha, load: loadCaptchaImage } = useCaptcha()
const submitting = ref(false)
const errorMessage = ref('')

const rules = {
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { pattern: PHONE_PATTERN, message: '手机号格式不正确', trigger: 'blur' },
  ],
  nickname: [
    { required: true, message: '请输入昵称', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        const text = (value ?? '').trim()
        if (!text) callback(new Error('请输入昵称'))
        else if (text.length > NICKNAME_MAX) callback(new Error(`昵称不能超过 ${NICKNAME_MAX} 个字符`))
        else callback()
      },
      trigger: 'blur',
    },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (PASSWORD_PATTERN.test(value ?? '')) callback()
        else callback(new Error('密码需 8~32 位，同时包含字母和数字，不含空格'))
      },
      trigger: 'blur',
    },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value === form.password) callback()
        else callback(new Error('两次输入的密码不一致'))
      },
      trigger: 'blur',
    },
  ],
  captchaCode: [{ required: true, message: '请输入验证码', trigger: 'blur' }],
}

// 验证码一次性：每次提交（无论成败）都已在服务端作废，清空输入并刷新
async function refreshCaptcha() {
  form.captchaCode = ''
  await loadCaptchaImage()
}

async function submit() {
  const valid = await formRef.value
    ?.validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  if (!captcha.captchaId) {
    await refreshCaptcha()
    if (!captcha.captchaId) return
  }

  submitting.value = true
  errorMessage.value = ''
  const phone = form.phone
  try {
    await register(
      {
        phone,
        password: form.password,
        nickname: form.nickname.trim(),
        captchaId: captcha.captchaId,
        captchaCode: form.captchaCode.trim(),
      },
      { silent: true },
    )
    ElMessage.success('注册成功，请登录')
    await router.replace({ path: '/login', state: { phone } })
  } catch (err) {
    // 3003 手机号已注册等，文案由 request 映射
    errorMessage.value = err?.message || '注册失败，请稍后重试'
    form.password = ''
    form.confirmPassword = ''
    refreshCaptcha()
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  refreshCaptcha()
})
</script>

<template>
  <AuthFrame
    title="注册"
    subtitle="注册后即可扫码取袋"
  >
    <el-alert
      v-if="errorMessage"
      class="sems-register__alert"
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
        label="昵称"
        prop="nickname"
      >
        <el-input
          v-model="form.nickname"
          :maxlength="NICKNAME_MAX"
          autocomplete="nickname"
          placeholder="1~20 个字符"
          clearable
        >
          <template #prefix>
            <el-icon><User /></el-icon>
          </template>
        </el-input>
      </el-form-item>

      <el-form-item
        label="密码"
        prop="password"
      >
        <el-input
          v-model="form.password"
          type="password"
          show-password
          autocomplete="new-password"
          placeholder="8~32 位，包含字母和数字"
        >
          <template #prefix>
            <el-icon><Lock /></el-icon>
          </template>
        </el-input>
        <PasswordHint :value="form.password" />
      </el-form-item>

      <el-form-item
        label="确认密码"
        prop="confirmPassword"
      >
        <el-input
          v-model="form.confirmPassword"
          type="password"
          show-password
          autocomplete="new-password"
          placeholder="再次输入密码"
        >
          <template #prefix>
            <el-icon><Lock /></el-icon>
          </template>
        </el-input>
      </el-form-item>

      <el-form-item
        label="验证码"
        prop="captchaCode"
      >
        <div class="sems-register__captcha">
          <el-input
            v-model="form.captchaCode"
            maxlength="8"
            autocomplete="off"
            placeholder="请输入验证码"
          />
          <button
            type="button"
            class="sems-register__captcha-img"
            title="点击刷新验证码"
            aria-label="验证码图片，点击刷新"
            @click="refreshCaptcha"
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
        class="sems-register__submit"
        :loading="submitting"
        native-type="submit"
      >
        注册
      </el-button>
    </el-form>

    <template #footer>
      已有账号？
      <router-link
        to="/login"
        class="sems-register__link"
      >
        去登录
      </router-link>
    </template>
  </AuthFrame>
</template>

<style scoped>
.sems-register__alert {
  margin-bottom: var(--sems-space-4);
}

.sems-register__captcha {
  display: flex;
  align-items: stretch;
  gap: var(--sems-space-2);
  width: 100%;
}

.sems-register__captcha :deep(.el-input) {
  flex: 1;
  min-width: 0;
}

.sems-register__captcha-img {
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

.sems-register__captcha-img:hover {
  border-color: var(--sems-color-primary);
}

.sems-register__captcha-img:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 2px;
}

.sems-register__captcha-img img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sems-register__submit {
  width: 100%;
  height: var(--sems-control-height-lg);
  margin-top: var(--sems-space-2);
  font-weight: 600;
}

.sems-register__link {
  color: var(--sems-color-primary);
  text-decoration: none;
  font-weight: 600;
  transition: color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-register__link:hover {
  color: var(--sems-color-primary-dark);
}
</style>
