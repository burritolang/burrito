// Draggable divider between the editor and execution panels. Horizontal on desktop, vertical when the layout is stacked.
import {SPLIT_MAX, SPLIT_MIN, clamp} from "../app/prefs.ts"

export interface SplitterOptions {
  workspace: HTMLElement
  splitter: HTMLElement
  editorPanel: HTMLElement
  ratio: number
  defaultRatio: number
  onChange(ratio: number): void
}

const STACKED_DEFAULT = 0.5
export const STACK_QUERY = "(max-width: 600px), (max-width: 860px) and (min-height: 560px)"   // keep in step with app.css

export function setupSplitter(o: SplitterOptions): void {
  const stacked = window.matchMedia(STACK_QUERY)
  let ratio = o.ratio
  // Stacked (phone) layout: the output needs more room than on a wide screen, so an untouched (default) ratio means 50% there.
  const shown = () => (stacked.matches && ratio === o.defaultRatio ? STACKED_DEFAULT : ratio)
  const show = () => {
    o.editorPanel.style.flexBasis = `${(shown() * 100).toFixed(2)}%`  // CSS min sizes still protect both panels
    o.splitter.setAttribute("aria-valuenow", String(Math.round(shown() * 100)))
  }
  const apply = (value: number) => { ratio = clamp(value, SPLIT_MIN, SPLIT_MAX); show() }
  const syncOrientation = () => { o.splitter.setAttribute("aria-orientation", stacked.matches ? "horizontal" : "vertical"); show() }
  apply(ratio)
  syncOrientation()
  stacked.addEventListener("change", syncOrientation)

  o.splitter.addEventListener("pointerdown", (event) => {
    event.preventDefault()
    o.splitter.setPointerCapture(event.pointerId)
    o.splitter.classList.add("dragging")
    document.body.classList.add("dragging")
    document.body.classList.toggle("vertical", stacked.matches)
  })
  o.splitter.addEventListener("pointermove", (event) => {
    if (!o.splitter.hasPointerCapture(event.pointerId)) return
    const rect = o.workspace.getBoundingClientRect()
    apply(stacked.matches ? (event.clientY - rect.top) / rect.height : (event.clientX - rect.left) / rect.width)
  })
  const finish = (event: PointerEvent) => {
    if (!o.splitter.hasPointerCapture(event.pointerId)) return
    o.splitter.releasePointerCapture(event.pointerId)
    o.splitter.classList.remove("dragging")
    document.body.classList.remove("dragging", "vertical")
    o.onChange(ratio)
  }
  o.splitter.addEventListener("pointerup", finish)
  o.splitter.addEventListener("pointercancel", finish)
  o.splitter.addEventListener("dblclick", () => { apply(o.defaultRatio); o.onChange(ratio) })
  o.splitter.addEventListener("keydown", (event) => {
    const back = stacked.matches ? "ArrowUp" : "ArrowLeft", forward = stacked.matches ? "ArrowDown" : "ArrowRight"
    if (event.key === back) apply(shown() - 0.02)
    else if (event.key === forward) apply(shown() + 0.02)
    else if (event.key === "Home") apply(SPLIT_MIN)
    else if (event.key === "End") apply(SPLIT_MAX)
    else if (event.key === "Enter") apply(o.defaultRatio)
    else return
    event.preventDefault()
    o.onChange(ratio)
  })
}
