<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { liveModules } from '../services/real/registry'
import { adminModules } from '../auth/access'

const route = useRoute()
const definition = computed(() => liveModules.find((item) => item.route === route.path))
const title = computed(
  () =>
    definition.value?.title ??
    adminModules.find((item) => item.path === route.path)?.label ??
    '账号设置',
)
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-typography-title :level="3" style="margin: 0">{{ title }}</a-typography-title>
    <a-card>
      <a-alert
        type="info"
        show-icon
        message="Vue 版通用模块渲染器迁移中"
        description="领域层（types / api / services）已迁入本工程，读取、写操作与详情渲染在 P4 阶段按 LiveModule 原逻辑实现。"
      />
    </a-card>
  </a-space>
</template>
