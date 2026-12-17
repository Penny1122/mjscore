import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { stripExternalParam } from './lib/inAppBrowser'

// 從 LINE 改用外部瀏覽器打開時，網址上的 openExternalBrowser=1 拿掉
const cleanUrl = stripExternalParam(window.location.href)
if (cleanUrl) window.history.replaceState(window.history.state, '', cleanUrl)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
