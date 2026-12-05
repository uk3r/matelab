import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/cormorant-garamond/500.css'
import '@fontsource/cormorant-garamond/600.css'
import '@fontsource/cormorant-garamond/500-italic.css'
import '@fontsource/archivo/400.css'
import '@fontsource/archivo/500.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './index.css'
import { initTheme } from './lib/theme'
import { initAccount } from './lib/account'

initTheme()

// One-time move of data saved under the app's old name ("outpost.*" → "matelab.*").
for (const key of Object.keys(localStorage)) {
  if (!key.startsWith('outpost.')) continue
  const renamed = 'matelab.' + key.slice('outpost.'.length)
  if (localStorage.getItem(renamed) === null) localStorage.setItem(renamed, localStorage.getItem(key)!)
  localStorage.removeItem(key)
}

// Load the signed-in account's data into this browser first, then start the app
// (App is imported afterwards because some modules read saved data as they load).
await initAccount()
const { default: App } = await import('./App.tsx')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
