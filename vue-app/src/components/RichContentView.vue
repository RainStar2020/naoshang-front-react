<script setup lang="ts">
import { computed } from 'vue'
import type { ContentNode, RichContent } from '../types/cms'
import { normalizeContent } from '../utils/richContent'

defineOptions({ name: 'RichContentView' })

const props = withDefaults(
  defineProps<{ value: RichContent; resolveUrl?: (url: string) => string }>(),
  { resolveUrl: (url: string) => url },
)

const nodes = computed(() => normalizeContent(props.value).nodes)

const isText = (node: ContentNode) => 'type' in node
const textOf = (node: ContentNode) => ('type' in node ? node.text : '')
const tagOf = (node: ContentNode) => ('type' in node ? '' : node.name)
const attrsOf = (node: ContentNode) => ('type' in node ? {} : node.attrs)
const childrenOf = (node: ContentNode) => ('type' in node ? [] : node.children)
</script>

<template>
  <div class="cms-rich-preview">
    <template v-for="(node, index) in nodes" :key="index">
      <span v-if="isText(node)">{{ textOf(node) }}</span>
      <img
        v-else-if="tagOf(node) === 'img'"
        :src="props.resolveUrl(attrsOf(node).src ?? '')"
        :alt="attrsOf(node).alt ?? ''"
        style="max-width: 100%; display: block; margin: 12px auto"
      />
      <video
        v-else-if="tagOf(node) === 'video'"
        controls
        :src="props.resolveUrl(attrsOf(node).src ?? '')"
        :poster="attrsOf(node).poster ? props.resolveUrl(attrsOf(node).poster!) : undefined"
        style="max-width: 100%; display: block; margin: 12px auto"
      />
      <br v-else-if="tagOf(node) === 'br'" />
      <component :is="tagOf(node)" v-else>
        <RichContentView
          :value="{ version: 1, format: 'nodes', nodes: childrenOf(node) }"
          :resolve-url="props.resolveUrl"
        />
      </component>
    </template>
  </div>
</template>
