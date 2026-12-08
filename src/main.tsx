import { PORTFOLIO_MODE } from '../shared/features'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installDiagnostics } from './utils/diagnostics.ts'

installDiagnostics()

// Safari can ignore viewport scaling limits. Cancel its native gesture zoom
// without stopping the touch events MapLibre uses for its own pinch handling.
const preventPageGestureZoom = (event: Event) => event.preventDefault()
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, preventPageGestureZoom, { passive: false })
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      document.removeEventListener(type, preventPageGestureZoom)
    }
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (!PORTFOLIO_MODE && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('Could not register service worker', error)
    })
  })
}
