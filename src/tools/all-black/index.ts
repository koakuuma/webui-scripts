import { createApp } from 'vue'
import { motion } from '../../motion/vue'
import App from './App.vue'
import './style.scss'

createApp(App).use(motion).mount('#app')