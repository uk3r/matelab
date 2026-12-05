// Light/dark theme: saved choice, else the device's preference.
export type Theme = 'dark' | 'light'
const KEY = 'matelab.theme'

export function currentTheme(): Theme {
  return (document.documentElement.dataset.theme as Theme) ?? 'dark'
}

export function initTheme() {
  const saved = localStorage.getItem(KEY) as Theme | null
  const system: Theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.dataset.theme = saved ?? system
}

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  localStorage.setItem(KEY, t)
}
