import './utils/cryptoPolyfill'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Antd from 'ant-design-vue'
import 'ant-design-vue/dist/reset.css'
import App from './App.vue'
import router from './router'
import './styles/global.css'

dayjs.locale('zh-cn')

const app = createApp(App)
app.config.errorHandler = (err, _instance, info) => {
  console.error(`[vue-error] ${info}: ${(err as Error)?.stack ?? String(err)}`)
}
app.use(createPinia())
app.use(Antd)
app.use(router)
app.mount('#app')
