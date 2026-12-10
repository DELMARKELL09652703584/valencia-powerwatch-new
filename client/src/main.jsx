import '@fontsource-variable/geist'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startAppUpdates } from './lib/appUpdate.js'
import './index.css'
import App from './routes/App.jsx'

startAppUpdates()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
