import { VPTheme } from '@mussi/vitepress-theme'
import Home from './components/Home.vue'
import './styles/iina.css'

export default {
  ...VPTheme,
  enhanceApp({ app }) {
    app.component('Home', Home)
  },
}
