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

const root = createRoot(document.getElementById('root')!)
root.render(<StatusPage kind="loading" fullPage message="Opening your space…" />)
void applyUpdateOnLoad().then((reloading) => {
  if (reloading) return
  root.render(
    <StrictMode>
      <AppErrorBoundary fullPage>
        {['/', '/index.html'].includes(window.location.pathname) ? <App /> : <StatusPage kind="not-found" fullPage />}
      </AppErrorBoundary>
    </StrictMode>,
  )
})
