// Minecraft-style 9-slot hotbar UI.
import { ITEM_DEFS } from './ItemRegistry.js'

export class Hotbar {
  constructor(container, onSelect) {
    this.onSelect = onSelect
    this.slots = Array.from({ length: 9 }, () => null) // {id,count}
    this.selected = 0
    this.container = container
    this.elements = []
    container.innerHTML = ''
    for (let i = 0; i < 9; i++) {
      const el = document.createElement('div')
      el.className = 'slot' + (i === 0 ? ' selected' : '')
      el.innerHTML = `<span class="key">${i + 1}</span>`
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); this.select(i) })
      container.appendChild(el)
      this.elements.push(el)
    }
    this.refresh()
  }

  select(i) {
    if (i < 0 || i > 8) return
    this.selected = i
    this.elements.forEach((el, j) => el.classList.toggle('selected', j === i))
    if (this.onSelect) this.onSelect(i, this.current())
    this.refresh()
  }
  cycle(dir) {
    let n = this.selected
    for (let tries = 0; tries < 9; tries++) {
      n = (n + dir + 9) % 9
      if (this.slots[n]) break
    }
    this.select(n)
  }
  current() { return this.slots[this.selected] }
  currentId() { const c = this.current(); return c ? c.id : null }

  add(id, count = 1) {
    const def = ITEM_DEFS[id]
    if (!def) return false
    if (def.stackable) {
      // fill existing stack first
      for (const s of this.slots) {
        if (s && s.id === id && s.count < (def.maxStack || 64)) {
          s.count = Math.min(def.maxStack || 64, s.count + count)
          this.refresh()
          return true
        }
      }
    }
    const empty = this.slots.findIndex((s) => !s)
    if (empty < 0) return false
    this.slots[empty] = { id, count: def.stackable ? count : 1 }
    this.refresh()
    return true
  }
  has(id) { return this.slots.some((s) => s && s.id === id) }
  countOf(id) { return this.slots.reduce((a, s) => a + (s && s.id === id ? s.count : 0), 0) }
  consume(id, n = 1) {
    for (let i = 0; i < 9; i++) {
      const s = this.slots[i]
      if (s && s.id === id) {
        s.count -= n
        if (s.count <= 0) this.slots[i] = null
        if (i === this.selected) this.select(i) // refresh highlight/name
        this.refresh()
        return true
      }
    }
    return false
  }
  refresh() {
    this.slots.forEach((s, i) => {
      const el = this.elements[i]
      const key = el.querySelector('.key')
      el.innerHTML = ''
      el.appendChild(key)
      if (!s) return
      const def = ITEM_DEFS[s.id]
      const icon = document.createElement('span')
      icon.innerHTML = def.icon
      el.appendChild(icon)
      if (s.count > 1) {
        const c = document.createElement('span')
        c.className = 'count'; c.textContent = s.count
        el.appendChild(c)
      }
      if (s.id === 'flashlight' && this.batteryGetter) {
        const b = document.createElement('span'); b.className = 'batt'
        b.innerHTML = `<i style="width:${Math.round(this.batteryGetter() * 100)}%"></i>`
        el.appendChild(b)
      }
    })
  }
}
