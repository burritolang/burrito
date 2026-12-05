// Appearance and editor settings popover (theme, font size, line wrapping).
import {FONT_MAX, FONT_MIN} from "../app/prefs.ts"
import type {Prefs, ThemeChoice} from "../app/prefs.ts"

export interface SettingsBinding {
  prefs: Prefs
  onChange(prefs: Prefs): void
}

export function setupSettings(binding: SettingsBinding): void {
  const button = document.getElementById("settings-button") as HTMLButtonElement
  const popover = document.getElementById("settings-popover") as HTMLElement
  const radios = [...popover.querySelectorAll<HTMLInputElement>('input[name="theme"]')]
  const smaller = document.getElementById("font-smaller") as HTMLButtonElement
  const larger = document.getElementById("font-larger") as HTMLButtonElement
  const fontValue = document.getElementById("font-size-value") as HTMLOutputElement
  const wrap = document.getElementById("wrap-lines") as HTMLInputElement

  const render = () => {
    for (const radio of radios) radio.checked = radio.value === binding.prefs.theme
    fontValue.textContent = `${binding.prefs.fontSize} px`
    smaller.disabled = binding.prefs.fontSize <= FONT_MIN
    larger.disabled = binding.prefs.fontSize >= FONT_MAX
    wrap.checked = binding.prefs.wrap
  }
  const update = (patch: Partial<Prefs>) => { binding.prefs = {...binding.prefs, ...patch}; render(); binding.onChange(binding.prefs) }
  render()

  const setOpen = (open: boolean) => {
    popover.hidden = !open
    button.setAttribute("aria-expanded", String(open))
    if (open) (popover.querySelector("input:checked, button") as HTMLElement | null)?.focus()
  }
  button.addEventListener("click", () => setOpen(Boolean(popover.hidden)))
  document.addEventListener("pointerdown", (event) => { if (!Boolean(popover.hidden) && !popover.contains(event.target as Node) && !button.contains(event.target as Node)) setOpen(false) })
  popover.addEventListener("keydown", (event) => { if (event.key === "Escape") { setOpen(false); button.focus() } })
  popover.addEventListener("focusout", (event) => { const next = event.relatedTarget as Node | null; if (next && !popover.contains(next) && next !== button) setOpen(false) })
  for (const radio of radios) radio.addEventListener("change", () => { if (radio.checked) update({theme: radio.value as ThemeChoice}) })
  smaller.addEventListener("click", () => update({fontSize: Math.max(FONT_MIN, binding.prefs.fontSize - 1)}))
  larger.addEventListener("click", () => update({fontSize: Math.min(FONT_MAX, binding.prefs.fontSize + 1)}))
  wrap.addEventListener("change", () => update({wrap: wrap.checked}))
}
