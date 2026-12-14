<script lang="ts">
import { defineComponent } from 'vue'

/**
 * 页顶数据源提示已按产品要求移除（与 React 版一致）：
 * 组件保留为空渲染，避免各页 import 失效。
 */
export default defineComponent({
  name: 'HqDataSourceAlert',
  props: {
    mockMessage: { type: String, default: '' },
    apiMessage: { type: String, default: '' },
    mockDescription: { type: null, default: null },
    apiDescription: { type: null, default: null },
  },
  setup: () => () => null,
})
</script>
