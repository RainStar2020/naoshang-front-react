<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { allowedReturnPath } from '../auth/access'
import { useAuthStore } from '../stores/auth'
import { isMockAuth } from '../services/auth'
import type { HqLoginRequest } from '../types/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive<HqLoginRequest>({ loginAccount: '', password: '' })
const submitting = ref(false)
const error = ref<string | null>(null)

const from = computed(() => route.query.from)

const rules = {
  loginAccount: [{ required: true, whitespace: true, message: '请输入总部账号' }],
  password: [{ required: true, message: '请输入密码' }],
}

async function submit() {
  submitting.value = true
  error.value = null
  try {
    const result = await auth.login({ ...form, loginAccount: form.loginAccount.trim() })
    await router.replace(allowedReturnPath(from.value, result.account))
  } catch (err) {
    error.value = err instanceof Error ? err.message : '登录失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}

const demoAccounts = [
  '全部模块：hq-admin',
  '课程编辑 / 推广素材编辑：hq-content',
  '课程只读：hq-course-viewer',
  '激活码只读（无导出权）：hq-codes-viewer',
  '软件卡只读（无导出权）：hq-software-viewer',
  '专栏编辑（无发布权）：hq-column-editor',
  '专栏只读：hq-column-viewer',
  '公告编辑（无发布权）：hq-announcement-editor',
  '公告统计只读：hq-announcement-viewer',
  '商品编辑（无上架权）：hq-product-editor',
  '商品只读：hq-product-viewer',
  '交付处理（无策略配置权）：hq-delivery-operator',
  '交付只读：hq-delivery-viewer',
  '订单履约：hq-order-operator',
  '订单只读：hq-order-viewer',
  '发券（无模板权）：hq-coupon-issuer',
  '优惠券只读：hq-coupon-viewer',
  '支付查单/对账（无补单权）：hq-payment-operator',
  '支付只读：hq-payment-viewer',
  '合伙人工升级（无说明编辑权）：hq-partner-operator',
  '合伙档案只读：hq-partner-viewer',
  '名额充值：hq-quota-operator',
  '名额只读：hq-quota-viewer',
  '邀请关系处理：hq-invitation-operator',
  '邀请关系只读：hq-invitation-viewer',
  '合店监管：hq-costore-operator',
  '合店监管只读：hq-costore-viewer',
  '门店主档只读：hq-stores-viewer',
  '门店主档监管：hq-stores-manager',
  '训练反馈只读：hq-training-viewer',
  '训练反馈代写：hq-training-feedback',
  '课时核销：hq-training-consumer',
  '转店审核只读：hq-transfers-viewer',
  '转店审核仲裁：hq-transfers-arbiter',
  '收益查询：hq-revenue-viewer',
  '收益结算监管：hq-revenue-manager',
  '提现查询：hq-withdrawals-viewer',
  '提现审核：hq-withdrawals-reviewer',
  '推广素材只读：hq-materials-viewer',
  '推广素材编辑：hq-materials-editor',
  '协议客服只读：hq-support-viewer',
  '协议客服管理：hq-support-manager',
  '通用追溯只读：hq-trace-viewer',
  '通用追溯管理：hq-trace-manager',
  '员工任职只读：hq-staff-viewer',
  '门店角色维护：hq-staff-role-editor',
  '员工任职管理：hq-staff-manager',
  '仅用户查询：hq-users-viewer',
  '仅学员查询：hq-members-viewer',
  '无模块权限：hq-empty · 冻结：hq-frozen',
  '无总部资格：partner',
]
</script>

<template>
  <div class="login-page">
    <div class="login-intro">
      <div class="login-brand">脑商 · 总部管理</div>
      <h1>内容与业务管理<br />从这里开始</h1>
      <p>统一管理课程、素材及业务数据。<br />仅限获得独立总部授权的内部人员使用。</p>
      <span class="login-mode">{{ isMockAuth ? '当前环境：本地演示' : '当前环境：真实总部后台' }}</span>
    </div>
    <a-card class="login-card" :bordered="false">
      <a-typography-title :level="2">总部登录</a-typography-title>
      <a-typography-paragraph type="secondary">请输入总部账号与密码</a-typography-paragraph>
      <a-space direction="vertical" :size="16" style="width: 100%">
        <a-alert v-if="auth.notice" type="warning" :message="auth.notice" show-icon />
        <a-alert v-if="error" type="error" :message="error" show-icon role="alert" />
      </a-space>
      <a-form
        class="login-form"
        layout="vertical"
        :model="form"
        :rules="rules"
        :disabled="submitting"
        :required-mark="false"
        @finish="submit"
      >
        <a-form-item name="loginAccount" label="总部账号">
          <a-input
            v-model:value="form.loginAccount"
            autocomplete="username"
            size="large"
            :maxlength="64"
            placeholder="请输入总部账号"
          />
        </a-form-item>
        <a-form-item name="password" label="密码">
          <a-input-password
            v-model:value="form.password"
            autocomplete="current-password"
            size="large"
            :maxlength="128"
            placeholder="请输入密码"
          />
        </a-form-item>
        <a-button type="primary" html-type="submit" size="large" block :loading="submitting">
          登录总部后台
        </a-button>
      </a-form>
      <a-alert v-if="isMockAuth" type="info" message="演示账号" style="margin-top: 24px">
        <template #description>
          <div v-for="line in demoAccounts" :key="line">{{ line }}</div>
          <div>演示环境输入任意非空密码即可登录</div>
          <div>会话有效期 2 小时，关闭当前标签页后结束。以上账号仅用于本地演示。</div>
        </template>
      </a-alert>
    </a-card>
  </div>
</template>
