// Modal dialogs built on the native <dialog> element (focus trapping, Escape to close, restores focus).
const dialog = () => document.getElementById("dialog") as HTMLDialogElement

interface Choice { value: string; label: string; kind?: "primary" | "danger" }

function ask(title: string, message: string, choices: Choice[], cancelValue: string): Promise<string> {
  const d = dialog()
  d.querySelector("#dialog-title")!.textContent = title
  d.querySelector("#dialog-message")!.textContent = message
  const actions = d.querySelector("#dialog-actions")!
  actions.replaceChildren(...choices.map((choice) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = `btn${choice.kind === "danger" ? " btn-danger" : choice.kind === "primary" ? " btn-run" : ""}`
    button.textContent = choice.label
    button.addEventListener("click", () => d.close(choice.value))
    return button
  }))
  return new Promise((resolve) => {
    d.returnValue = ""
    d.addEventListener("close", () => resolve(d.returnValue || cancelValue), {once: true})
    d.showModal()
    ;(actions.querySelector(".btn-run, .btn:not(.btn-danger)") as HTMLElement | null)?.focus()
  })
}

export type ReplaceChoice = "cancel" | "replace" | "download"

/** The current document has unsaved changes; ask before replacing it. */
export const confirmReplace = (what: string): Promise<ReplaceChoice> =>
  ask("Replace the current source?", `You have changes that have not been downloaded. ${what} will replace them.`,
    [{value: "cancel", label: "Cancel"}, {value: "download", label: "Download, then replace", kind: "primary"}, {value: "replace", label: "Replace", kind: "danger"}], "cancel") as Promise<ReplaceChoice>

export const notify = (title: string, message: string): Promise<string> => ask(title, message, [{value: "ok", label: "OK", kind: "primary"}], "ok")
