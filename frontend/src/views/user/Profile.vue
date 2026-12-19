<script setup>
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowRight, EditPen, Lock, User } from '@element-plus/icons-vue'
import { updateMe } from '@/api/user'
import { FALLBACK_TEXT } from '@/constants/errors'
import { ROLE, enumLabel } from '@/constants/enums'
import { useUserStore } from '@/stores/user'

// PG-09 个人中心（FR-M1-04~FR-M1-06）：资料卡、修改昵称、修改密码、退出登录。
// 本人手机号显示完整号码（SRS PG-09、基线第 10 章“本人资料除外”）。
const router = useRouter()
const user = useUserStore()

const initial = computed(() => (user.profile?.nickname ?? '').trim().charAt(0) || '用')
const nickname = computed(() => user.profile?.nickname || '—')
const roleLabel = computed(() => enumLabel(ROLE, user.profile?.role) || '—')

const nickDialog = ref(false)
const nickRef = ref(null)
const nickSubmitting = ref(false)
const nickForm = reactive({ nickname: '' })
const nickRules = {
  nickname: [
    { required: true, whitespace: true, message: '请输入昵称', trigger: 'blur' },
    { max: 20, message: '昵称不能超过 20 个字符', trigger: 'blur' },
  ],
}

function openNickname() {
  nickForm.nickname = user.profile?.nickname ?? ''
  nickDialog.value = true
}

// 修改昵称（只改昵称不递增 token_version，UpdateProfileReq）；成功后重拉资料刷新页面
async function saveNickname() {
  const valid = await nickRef.value
    ?.validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  nickSubmitting.value = true
  try {
    await updateMe({ nickname: nickForm.nickname.trim() }, { silent: true })
    await user.fetchMe({ silent: true })
    nickDialog.value = false
    ElMessage.success('昵称已更新')
  } catch (err) {
    ElMessage.error(err?.message || FALLBACK_TEXT)
  } finally {
    nickSubmitting.value = false
  }
}

function goChangePassword() {
  router.push({ path: '/change-password' })
}

// 退出登录：二次确认后调用登出接口并清登录态（失败也清本地，见 stores/user.js）
async function logout() {
  try {
    await ElMessageBox.confirm('退出后需要重新登录，确定退出吗？', '退出登录', {
      type: 'warning',
      confirmButtonText: '退出登录',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  await user.logout()
  router.replace({ path: '/login' })
}
</script>

<template>
  <div class="sems-profile">
    <section class="sems-card sems-profile__card">
      <div
        class="sems-profile__avatar"
        aria-hidden="true"
      >
        {{ initial }}
      </div>
      <div class="sems-profile__info">
        <div class="sems-profile__name-row">
          <p class="sems-profile__nick">
            {{ nickname }}
          </p>
          <el-tag
            disable-transitions
            effect="light"
            size="small"
            type="info"
            class="sems-profile__role"
          >
            <el-icon><User /></el-icon>
            <span>{{ roleLabel }}</span>
          </el-tag>
        </div>
        <p class="sems-profile__phone">
          <span class="sems-profile__phone-label">手机号</span>
          <span class="sems-code">{{ user.profile?.phone || '—' }}</span>
        </p>
      </div>
    </section>

    <section
      class="sems-card sems-profile__menu"
      aria-label="账号设置"
    >
      <button
        type="button"
        class="sems-profile__row"
        @click="openNickname"
      >
        <span class="sems-profile__row-label">
          <el-icon :size="17"><EditPen /></el-icon>
          <span>昵称</span>
        </span>
        <span class="sems-profile__value">
          <span class="sems-profile__value-text">{{ nickname }}</span>
          <el-icon><ArrowRight /></el-icon>
        </span>
      </button>
      <button
        type="button"
        class="sems-profile__row"
        @click="goChangePassword"
      >
        <span class="sems-profile__row-label">
          <el-icon :size="17"><Lock /></el-icon>
          <span>修改密码</span>
        </span>
        <span class="sems-profile__value">
          <el-icon><ArrowRight /></el-icon>
        </span>
      </button>
    </section>

    <el-button
      type="danger"
      plain
      class="sems-profile__logout"
      @click="logout"
    >
      退出登录
    </el-button>

    <p class="sems-profile__version">
      SEMS v1.1.0
    </p>

    <el-dialog
      v-model="nickDialog"
      title="修改昵称"
      width="420px"
      append-to-body
    >
      <el-form
        ref="nickRef"
        :model="nickForm"
        :rules="nickRules"
        label-position="top"
        @submit.prevent="saveNickname"
      >
        <el-form-item
          label="昵称"
          prop="nickname"
        >
          <el-input
            v-model="nickForm.nickname"
            size="large"
            maxlength="20"
            show-word-limit
            placeholder="1~20 个字符"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="nickDialog = false">
          取消
        </el-button>
        <el-button
          type="primary"
          :loading="nickSubmitting"
          @click="saveNickname"
        >
          保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.sems-profile {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

/* 资料卡：白底头像圆 + 昵称/角色 + 手机号；不用深色块（深墨只留给首页在持卡） */
.sems-profile__card {
  display: flex;
  align-items: center;
  gap: var(--sems-space-4);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
  min-width: 0;
}

.sems-profile__avatar {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background-color: var(--sems-color-primary-soft);
  font-size: var(--sems-text-2xl);
  font-weight: 600;
  line-height: 1;
  color: var(--sems-color-primary);
}

.sems-profile__info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.sems-profile__name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-profile__nick {
  margin: 0;
  min-width: 0;
  font-size: var(--sems-text-xl);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
  overflow-wrap: anywhere;
}

.sems-profile__role {
  display: inline-flex;
  align-items: center;
  border-radius: var(--sems-radius-sm);
}

.sems-profile__phone {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
}

.sems-profile__phone .sems-code {
  color: var(--sems-text-regular);
}

.sems-profile__menu {
  display: flex;
  flex-direction: column;
  padding: 0;
  border-radius: var(--sems-radius-lg);
  overflow: hidden;
}

.sems-profile__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-3);
  min-height: 54px;
  padding: 0 var(--sems-space-4);
  border: 0;
  border-bottom: 1px solid var(--sems-border);
  background: none;
  font: inherit;
  text-align: left;
  color: var(--sems-text-primary);
  cursor: pointer;
  transition: background-color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-profile__row:last-child {
  border-bottom: 0;
}

.sems-profile__row:hover {
  background-color: var(--sems-bg-tint);
}

.sems-profile__row:active {
  background-color: var(--sems-bg-sunken);
}

.sems-profile__row:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: -2px;
}

.sems-profile__row-label {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-2);
  flex-shrink: 0;
  font-size: var(--sems-text-md);
  color: var(--sems-text-primary);
}

.sems-profile__row-label .el-icon {
  color: var(--sems-text-secondary);
}

.sems-profile__value {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-1);
  min-width: 0;
  font-size: var(--sems-text-base);
  color: var(--sems-text-secondary);
}

.sems-profile__value-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 180px;
}

.sems-profile__logout {
  width: 100%;
  height: 44px;
  margin-top: var(--sems-space-1);
}

.sems-profile__version {
  margin: var(--sems-space-2) 0 0;
  text-align: center;
  font-size: var(--sems-text-xs);
  color: var(--sems-text-placeholder);
}
</style>
