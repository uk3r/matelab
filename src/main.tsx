import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// One-time move of data saved under the app's old name ("outpost.*" → "matelab.*").
for (const key of Object.keys(localStorage)) {
  if (!key.startsWith('outpost.')) continue
  const renamed = 'matelab.' + key.slice('outpost.'.length)
  if (localStorage.getItem(renamed) === null) localStorage.setItem(renamed, localStorage.getItem(key)!)
  localStorage.removeItem(key)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
