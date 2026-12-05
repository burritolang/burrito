// Modal dialogs built on the native <dialog> element (focus trapping, Escape to close, restores focus).
const dialog = () => document.getElementById("dialog") as HTMLDialogElement

interface Choice { value: string; label: string; kind?: "primary" | "danger" }

/** Cancels the dialog that is showing now; null when none is. A dialog's answer comes from its own button press (or from being
 *  closed without one), never from a close event that belongs to an earlier dialog: `close()` delivers its event in a later task,
 *  so the next dialog can already be open when the previous one's event arrives. */
let cancelActive: (() => void) | null = null

function ask(title: string, message: string, choices: Choice[], cancelValue: string): Promise<string> {
  const d = dialog()
  d.querySelector("#dialog-title")!.textContent = title
  d.querySelector("#dialog-message")!.textContent = message
  const actions = d.querySelector("#dialog-actions")!
  cancelActive?.()                                       // a dialog still showing is replaced: it counts as cancelled
  return new Promise((resolve) => {
    let answered = false
    const settle = (value: string) => {
      if (answered) return
      answered = true
      cancelActive = null
      d.removeEventListener("close", onClose)
      resolve(value)
    }
    // Escape (or anything else that closes the dialog without a button) means "cancel". A close event that arrives while the
    // dialog is open again is a late one from the previous dialog and says nothing about this one.
    const onClose = () => { if (!d.open) settle(cancelValue) }
    actions.replaceChildren(...choices.map((choice) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = `btn${choice.kind === "danger" ? " btn-danger" : choice.kind === "primary" ? " btn-run" : ""}`
      button.textContent = choice.label
      button.addEventListener("click", () => { settle(choice.value); d.close() })
      return button
    }))
    cancelActive = () => settle(cancelValue)
    d.addEventListener("close", onClose)
    if (!d.open) d.showModal()
    ;(actions.querySelector(".btn-run, .btn:not(.btn-danger)") as HTMLElement | null)?.focus()
  })
}

export type ReplaceChoice = "cancel" | "replace" | "download"

/** The current document has unsaved changes; ask before replacing it. */
export const confirmReplace = (what: string): Promise<ReplaceChoice> =>
  ask("Replace the current source?", `You have changes that have not been downloaded. ${what} will replace them.`,
    [{value: "cancel", label: "Cancel"}, {value: "download", label: "Download, then replace", kind: "primary"}, {value: "replace", label: "Replace", kind: "danger"}], "cancel") as Promise<ReplaceChoice>

export const notify = (title: string, message: string): Promise<string> => ask(title, message, [{value: "ok", label: "OK", kind: "primary"}], "ok")
