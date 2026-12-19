<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import PageHeader from '@/components/PageHeader.vue'
import PageState from '@/components/PageState.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { listUsers, resetUserPassword, updateUserStatus } from '@/api/user'
import { ROLE, USER_STATUS, enumLabel, enumOptions } from '@/constants/enums'
import { usePagedList } from '@/utils/usePagedList'
import { useWsEvent } from '@/utils/useWsEvent'
import { formatDateTime } from '@/utils/format'
import { useUserStore } from '@/stores/user'
import { ROLE_TYPE } from '@/views/platform/platformRules'
import { usePlatformStations } from '@/views/platform/usePlatformStations'
import FilterCard from '@/views/platform/components/FilterCard.vue'
import ListCard from '@/views/platform/components/ListCard.vue'
import OneTimePasswordDialog from '@/views/platform/components/OneTimePasswordDialog.vue'
import PagerBar from '@/views/platform/components/PagerBar.vue'
import UserFormDialog from '@/views/platform/components/UserFormDialog.vue'

// PG-19 用户管理（UC-P-01、FR-M1-07~FR-M1-11）
// 初始密码（新建与重置）只展示一次：关闭即清空 oneTime，不保留在页面状态里（SDS 10.6.3）。
const user = useUserStore()
const stations = usePlatformStations()

const list = usePagedList((params) => listUsers(params, { silent: true }), { immediate: true })
const busyId = ref(null)
const formOpen = ref(false)
const formTarget = ref(null)
const oneTime = ref(null)

const roleOptions = enumOptions(ROLE)
const statusOptions = enumOptions(USER_STATUS)

const columns = [
  { prop: 'phone', label: '手机号', minWidth: 120, slot: 'phone', primary: true },
  { prop: 'nickname', label: '昵称', minWidth: 100 },
  { prop: 'role', label: '角色', width: 120, slot: 'role' },
  {
    prop: 'stationId',
    label: '绑定站点',
    minWidth: 120,
    formatter: (row) => (row.stationId ? stations.nameOf(row.stationId) : '—'),
  },
  { prop: 'status', label: '状态', width: 140, slot: 'status' },
  { prop: 'createdAt', label: '创建时间', width: 176, formatter: (row) => formatDateTime(row.createdAt) },
]

// 手机号筛选为前缀匹配，只保留数字（后端 phone 正则 \d{1,11}）
function setPhone(value) {
  list.query.phone = String(value ?? '').replace(/\D/g, '').slice(0, 11)
}

function onPage(page) {
  list.pageNum.value = page
  list.reload()
}

function openCreate() {
  formTarget.value = null
  formOpen.value = true
}

function openEdit(row) {
  formTarget.value = row
  formOpen.value = true
}

function onCreated(created) {
  oneTime.value = {
    title: '新账号初始密码',
    phone: created.phone,
    password: created.initialPassword,
  }
  list.reload()
}

async function onToggleStatus(row, next) {
  if (row?.id == null) return
  const enable = next === 'ENABLED'
  try {
    await ElMessageBox.confirm(
      enable
        ? `启用后 ${row.nickname} 可以重新登录。`
        : `禁用后 ${row.nickname} 当前登录立即失效，且无法再次登录，确认禁用？`,
      enable ? '启用账号' : '禁用账号',
      { type: enable ? 'info' : 'warning', confirmButtonText: enable ? '启用' : '禁用', cancelButtonText: '取消' },
    )
  } catch {
    // 取消确认：开关由 :model-value 驱动，保持原状态
    return
  }
  busyId.value = row.id
  try {
    await updateUserStatus(row.id, { status: next })
    ElMessage.success(enable ? '账号已启用' : '账号已禁用')
    await list.reload()
  } catch {
    // 错误已由请求层提示；开关保持原状态
  } finally {
    busyId.value = null
  }
}

async function onReset(row) {
  try {
    await ElMessageBox.confirm(
      `重置后 ${row.nickname} 当前登录立即失效，须使用新初始密码登录并修改。确认重置？`,
      '重置密码',
      { type: 'warning', confirmButtonText: '重置', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  let res
  try {
    res = await resetUserPassword(row.id)
  } catch {
    // 错误已由请求层提示
    return
  }
  oneTime.value = {
    title: '新初始密码',
    phone: res.phone,
    password: res.initialPassword,
  }
  ElMessage.success('密码已重置')
  await list.reload()
}

onMounted(() => stations.load())
useWsEvent('ws:resync', () => {
  stations.load()
  list.reload()
})
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="用户管理"
      subtitle="维护站点管理员与平台管理员账号；手机号按掩码展示"
    >
      <el-button
        type="primary"
        :icon="Plus"
        @click="openCreate"
      >
        新建账号
      </el-button>
    </PageHeader>

    <FilterCard>
      <el-form-item label="角色">
        <el-select
          :model-value="list.query.role"
          clearable
          placeholder="全部角色"
          @update:model-value="(value) => (list.query.role = value)"
        >
          <el-option
            v-for="opt in roleOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-select
          :model-value="list.query.status"
          clearable
          placeholder="全部状态"
          @update:model-value="(value) => (list.query.status = value)"
        >
          <el-option
            v-for="opt in statusOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="手机号">
        <el-input
          :model-value="list.query.phone"
          clearable
          inputmode="numeric"
          placeholder="手机号前缀"
          @update:model-value="setPhone"
          @keyup.enter="list.search"
        />
      </el-form-item>
      <template #actions>
        <el-button @click="list.search">
          查询
        </el-button>
        <el-button
          link
          type="primary"
          @click="list.reset"
        >
          重置
        </el-button>
      </template>
    </FilterCard>

    <ListCard
      title="账号列表"
      :subtitle="`共 ${list.total.value} 个账号`"
    >
      <PageState
        :loading="list.loading.value"
        :error="list.errorMessage.value"
        :empty="list.records.value.length === 0"
        empty-text="没有符合条件的账号"
        empty-glyph="search"
        @retry="list.reload"
      >
        <ResponsiveTable
          :data="list.records.value"
          :columns="columns"
          row-key="id"
          empty-text="没有符合条件的账号"
          :action-width="170"
        >
          <template #phone="{ row }">
            <span class="sems-key">{{ row.phone }}</span>
          </template>
          <template #role="{ row }">
            <el-tag
              :type="ROLE_TYPE[row.role] ?? 'info'"
              effect="light"
              size="small"
            >
              {{ enumLabel(ROLE, row.role) }}
            </el-tag>
          </template>
          <template #status="{ row }">
            <!-- 隐藏测量区的空行不挂载开关，见 Stations.vue 同处说明 -->
            <div
              v-if="row.id != null"
              class="sems-switch-cell"
            >
              <el-switch
                :model-value="row.status"
                active-value="ENABLED"
                inactive-value="DISABLED"
                :disabled="row.id === user.profile?.id || busyId === row.id"
                :aria-label="`${row.nickname} 账号状态`"
                @update:model-value="(value) => onToggleStatus(row, value)"
              />
              <span class="sems-muted">
                {{ row.id === user.profile?.id ? '当前账号' : enumLabel(USER_STATUS, row.status) }}
              </span>
            </div>
          </template>
          <template #actions="{ row }">
            <el-button
              link
              type="primary"
              @click="openEdit(row)"
            >
              编辑
            </el-button>
            <el-button
              link
              type="primary"
              :disabled="row.id === user.profile?.id"
              @click="onReset(row)"
            >
              重置密码
            </el-button>
          </template>
        </ResponsiveTable>
      </PageState>
      <template #footer>
        <PagerBar
          :page="list.pageNum.value"
          :size="list.pageSize.value"
          :total="list.total.value"
          @update:page="onPage"
          @update:size="list.changePageSize"
        />
      </template>
    </ListCard>

    <UserFormDialog
      v-model="formOpen"
      :target="formTarget"
      :self="formTarget !== null && formTarget.id === user.profile?.id"
      @created="onCreated"
      @saved="list.reload"
    />

    <OneTimePasswordDialog
      :model-value="oneTime !== null"
      :title="oneTime?.title ?? ''"
      :phone="oneTime?.phone ?? ''"
      :password="oneTime?.password ?? ''"
      @close="oneTime = null"
    />
  </div>
</template>

<style scoped>
.sems-switch-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}
</style>
