import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { StatusPage } from './components/StatusPage'
import './features/Today.css'
import './AppLayout.css'
import './PageMotion.css'
import { applyUpdateOnLoad } from './services/appUpdate'
import { pwa } from './services/pwa'

pwa.captureInstall()
const root = createRoot(document.getElementById('root')!)
root.render(<StatusPage kind="loading" fullPage message="Opening your space…" />)
void applyUpdateOnLoad().then((reloading) => {
  if (reloading) return
  if (import.meta.env.PROD) pwa.startOffline()
  root.render(
    <StrictMode>
      <AppErrorBoundary fullPage>
        {['/', '/index.html'].includes(window.location.pathname) ? <App /> : <StatusPage kind="not-found" fullPage />}
      </AppErrorBoundary>
    </StrictMode>,
  )
})
if (import.meta.hot) import.meta.hot.dispose(() => pwa.dispose())
