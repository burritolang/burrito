// The output panel: ordinary program output, language diagnostics and execution-environment notices, kept visually distinct.
import type {Diagnostic, Outcome} from "../runtime/protocol.ts"

export interface OutputHooks {
  /** Jump to a diagnostic's source location. Returns false when that is no longer possible (the source has changed). */
  onJump(diagnostic: Diagnostic): boolean
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function summaryFor(outcome: Outcome): string {
  const ms = (value: number) => (value < 1 ? "under 1 ms" : value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(1)} s`)
  switch (outcome.status) {
    case "finished": return `Finished in ${ms(outcome.ms)}`
    case "diagnostic": return outcome.diagnostic.code ? `Stopped by diagnostic ${outcome.diagnostic.code}` : "Stopped by an interpreter error"
    case "stopped": return outcome.reason === "user" ? "Stopped" : outcome.reason === "timeout" ? "Stopped: time limit" : outcome.reason === "memory-limit" ? "Stopped: memory limit" : "Stopped: output limit"
    case "environment-failure": return "Runtime problem"
  }
}

export class OutputView {
  private readonly root: HTMLElement
  private readonly hooks: OutputHooks
  private text: Text | null = null

  constructor(root: HTMLElement, hooks: OutputHooks) {
    this.root = root
    this.hooks = hooks
    root.dataset.placeholder = "Program output appears here. Press Run."
  }

  clear(): void {
    this.root.replaceChildren()
    this.text = null
  }

  /** Append program output. Keeps the view pinned to the end only if the reader was already at the end. */
  appendStdout(chunk: string): void {
    if (!chunk) return
    const pinned = this.isPinned()
    if (!this.text) {
      const span = el("span", "out-stdout")
      this.text = document.createTextNode("")
      span.append(this.text)
      this.root.append(span)
    }
    this.text.appendData(chunk)
    if (pinned) this.scrollToEnd()
  }

  /** A plain notice that is not tied to a run outcome (for example "source too large"). */
  showNotice(title: string, message: string): void {
    this.block("out-env", title, message)
  }

  showOutcome(outcome: Outcome): void {
    switch (outcome.status) {
      case "finished":
        return
      case "diagnostic":
        return this.showDiagnostic(outcome.diagnostic)
      case "stopped":
        return this.block("out-env", outcome.reason === "user" ? "Stopped" : outcome.reason === "timeout" ? "Time limit reached" : outcome.reason === "memory-limit" ? "Memory limit reached" : "Output limit reached", outcome.message)
      case "environment-failure":
        return this.block("out-env", "Runtime problem", outcome.message, "This is a problem with the execution environment, not with your program.")
    }
  }

  private showDiagnostic(d: Diagnostic): void {
    const block = el("div", "out-block out-diagnostic")
    const title = el("div", "out-title")
    const label = d.kind === "python"
      ? `Interpreter error${d.name ? `: ${d.name}` : ""}`
      : `${d.code ? `[${d.code}] ` : ""}${d.name ?? "Diagnostic"}`
    title.append(el("span", undefined, label))
    const located = d.position !== undefined && d.line !== undefined && d.column !== undefined
    if (located) {
      const jump = el("button", "out-jump", `Go to line ${d.line}, column ${d.column}`)
      jump.type = "button"
      jump.addEventListener("click", () => {
        if (!this.hooks.onJump(d)) { jump.disabled = true; jump.textContent = "Source changed since this run" }
      })
      title.append(jump)
    }
    block.append(title, el("pre", undefined, d.text))
    if (d.kind === "python") block.append(el("p", "out-note", "The interpreter raised this without a source position, so it cannot be shown in the editor."))
    if (d.kind === "burrito-unformattable") block.append(el("p", "out-note", "Burrito could not format its own diagnostic (an error-reporting defect in the interpreter). Shown as reported."))
    this.append(block)
  }

  private block(kind: string, title: string, message: string, note?: string): void {
    const block = el("div", `out-block ${kind}`)
    block.append(el("div", "out-title", title), el("pre", undefined, message))
    if (note) block.append(el("p", "out-note", note))
    this.append(block)
  }

  private append(block: HTMLElement): void {
    const pinned = this.isPinned()
    this.root.append(block)
    this.text = null                                   // output after a block starts a new span, preserving order
    if (pinned) this.scrollToEnd()
  }

  private isPinned(): boolean { return this.root.scrollTop + this.root.clientHeight >= this.root.scrollHeight - 24 }
  private scrollToEnd(): void { this.root.scrollTop = this.root.scrollHeight }
}
