import { KEYBIND_ACTIONS, formatKey, isReservedKey } from './Keybinds.js'
import { getSettings, setKeybind, onSettingsChange } from './Settings.js'

// These keys already have a fixed role outside the editable action list.
const FIXED_CODES = new Set([
  'Enter',
  ...Array.from({ length: 9 }, (_, i) => `Digit${i + 1}`)
])

export function initKeybindSettings({ settingsModal, isTouch }) {
  const generalPanel = document.getElementById('settingsGeneralPanel')
  const controlPanel = document.getElementById('settingsControlPanel')
  const pcPanel = document.getElementById('pcKeybindPanel')
  const mobilePanel = document.getElementById('mobileOverlayPanel')
  const grid = document.getElementById('keybindGrid')
  const status = document.getElementById('keybindStatus')
  const tabs = [...settingsModal.querySelectorAll('[data-settings-tab]')]
  let listening = null

  function render() {
    if (isTouch) return
    grid.replaceChildren()
    for (const action of KEYBIND_ACTIONS) {
      const row = document.createElement('div')
      row.className = 'keybindRow'
      const label = document.createElement('span')
      label.className = 'keybindLabel'
      label.textContent = action.label
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'keybindBtn'
      button.dataset.keybind = action.id
      const keys = getSettings().keybinds[action.id] || action.defaults
      const text = listening === action.id ? 'PRESS KEY…' : keys.map(formatKey).join(' / ')
      button.textContent = text
      button.classList.toggle('listening', listening === action.id)
      button.setAttribute('aria-label', `Change ${action.label} keybind`)
      row.append(label, button)
      grid.append(row)
    }
    status.textContent = listening
      ? 'PRESS A KEY — ESC TO CANCEL'
      : 'CLICK A KEYBIND TO REPLACE IT'
  }

  function cancel() {
    if (!listening) return
    listening = null
    render()
  }

  function activateTab(name) {
    if (listening) cancel()
    for (const tab of tabs) {
      const active = tab.dataset.settingsTab === name
      tab.classList.toggle('active', active)
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
    }
    generalPanel.classList.toggle('hidden', name !== 'general')
    controlPanel.classList.toggle('hidden', name !== 'control')
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => activateTab(tab.dataset.settingsTab))
    tab.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.code)) return
      e.preventDefault()
      const index = tabs.indexOf(tab)
      const next = tabs[(index + (e.code === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]
      activateTab(next.dataset.settingsTab)
      next.focus()
    })
  }

  grid.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-keybind]')
    if (!button || isTouch) return
    listening = button.dataset.keybind
    render()
    grid.querySelector(`[data-keybind="${listening}"]`)?.focus()
  })

  // Capture while rebinding so Escape cancels instead of closing Settings,
  // and the captured key never reaches the game controls.
  document.addEventListener('keydown', (e) => {
    if (!listening) return
    if (settingsModal.classList.contains('hidden')) { cancel(); return }
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat) return
    if (e.code === 'Escape') { cancel(); return }
    if (FIXED_CODES.has(e.code) || isReservedKey(e.code)) {
      status.textContent = 'RESERVED KEY — CHOOSE ANOTHER'
      return
    }
    const action = listening
    const conflict = KEYBIND_ACTIONS.find(({ id }) =>
      id !== action && getSettings().keybinds[id].includes(e.code)
    )
    if (conflict) {
      status.textContent = `CONFLICT WITH ${conflict.label}`
      return
    }
    setKeybind(action, [e.code])
    listening = null
    render()
    status.textContent = 'KEYBIND SAVED'
  }, true)

  onSettingsChange((_, keys) => {
    if (keys.includes('reset') && listening) listening = null
    if (!listening) render()
  })

  pcPanel.classList.toggle('hidden', isTouch)
  mobilePanel.classList.toggle('hidden', !isTouch)
  activateTab('general')
  render()

  return { cancel, activateTab }
}
