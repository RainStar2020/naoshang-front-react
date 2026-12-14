<script setup lang="ts">
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { useAuthStore } from './stores/auth'

const auth = useAuthStore()

const theme = {
  token: {
    colorPrimary: '#2f6bff',
    borderRadius: 10,
    fontFamily: "'PingFang SC', 'Microsoft YaHei', sans-serif",
  },
}
</script>

<template>
  <a-config-provider :locale="zhCN" :theme="theme">
    <a-app>
      <!-- 会话恢复中的兜底：与 React 版 RequireSession 的 Spin 一致 -->
      <div v-if="auth.loading" class="auth-loading">
        <a-spin size="large" tip="正在验证总部会话">
          <div style="height: 60px" />
        </a-spin>
      </div>
      <a-result
        v-else-if="auth.error"
        status="warning"
        title="会话验证暂不可用"
        :sub-title="auth.error"
      >
        <template #extra>
          <a-button @click="auth.retry()">重新验证</a-button>
        </template>
      </a-result>
      <router-view v-else />
    </a-app>
  </a-config-provider>
</template>
