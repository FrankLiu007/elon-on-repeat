import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { registerSW } from './pwa'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('#root not found')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// 注册 Service Worker（离线 + 缓存音频）。
// 不 await：它是增强能力，晚一点就绪不影响首屏；内部已经吞掉所有异常。
void registerSW()
