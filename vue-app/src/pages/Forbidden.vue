<script setup lang="ts">
import { computed } from 'vue'
import { firstAllowedPath } from '../auth/access'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const home = computed(() => firstAllowedPath(auth.session?.account ?? null))
</script>

<template>
  <a-result
    status="403"
    title="暂无此模块的访问权限"
    sub-title="请联系总部管理员配置权限。业务身份不能替代总部授权。"
  >
    <template #extra>
      <router-link v-if="home !== '/forbidden'" :to="home">
        <a-button type="primary">返回可访问模块</a-button>
      </router-link>
    </template>
  </a-result>
</template>
