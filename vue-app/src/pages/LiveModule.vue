<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { liveModules } from '../services/real/registry'
import LiveModuleContent from '../components/live/LiveModuleContent.vue'

const route = useRoute()
const definition = computed(() => liveModules.find((item) => item.route === route.path))
</script>

<template>
  <a-card v-if="!definition">
    <a-empty description="后端文档尚未提供该模块的接口，暂不开放演示操作。" />
  </a-card>
  <LiveModuleContent v-else :key="definition.name" :definition="definition" />
</template>
