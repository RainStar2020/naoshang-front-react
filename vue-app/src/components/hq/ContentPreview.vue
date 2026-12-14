<script lang="ts">
import { defineComponent, h, type PropType, type VNode } from 'vue'
import { normalizeContent } from '../../utils/richContent'
import type { ContentNode, RichContent } from '../../types/cms'

/**
 * 与 React 版 utils/richContent.tsx 的 ContentPreview 等价：
 * 递归渲染白名单节点，img/video 支持 resolveUrl 改写地址。
 */
export default defineComponent({
  name: 'ContentPreview',
  props: {
    value: { type: Object as PropType<RichContent>, required: true },
    resolveUrl: {
      type: Function as PropType<(url: string) => string>,
      default: (url: string) => url,
    },
  },
  setup(props) {
    function renderNode(node: ContentNode): VNode | string {
      if ('type' in node) return node.text
      if (node.name === 'img') {
        return h('img', {
          src: props.resolveUrl(node.attrs.src ?? ''),
          alt: node.attrs.alt ?? '',
          style: 'max-width:100%;display:block;margin:12px auto;',
        })
      }
      if (node.name === 'video') {
        return h('video', {
          controls: true,
          src: props.resolveUrl(node.attrs.src ?? ''),
          poster: node.attrs.poster ? props.resolveUrl(node.attrs.poster) : undefined,
          style: 'max-width:100%;display:block;margin:12px auto;',
        })
      }
      if (node.name === 'br') return h('br')
      return h(node.name, { style: node.attrs.style }, node.children.map(renderNode))
    }
    return () =>
      h('div', { class: 'cms-rich-preview' }, normalizeContent(props.value).nodes.map(renderNode))
  },
})
</script>
