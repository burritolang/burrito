// Main-thread API: one worker at a time, cancel = terminate + respawn (optionally from a pre-warmed standby).
export class BurritoRunner {
  constructor({workerUrl, base, zip, runner, standby = false, interrupt = false}) {
    const abs = (u) => new URL(u, document.baseURI).href   // the worker resolves relative URLs against its own path
    this.cfg = {workerUrl: abs(workerUrl), base: abs(base), zip: abs(zip), runner: abs(runner)}
    this.useStandby = standby
    this.useInterrupt = interrupt
    this.spare = null
    this.active = this._spawn()
    if (standby) this.spare = this._spawn()
  }

  _spawn() {
    const worker = new Worker(this.cfg.workerUrl, {type: "module"})
    const slot = {worker, t0: performance.now(), pending: null, timings: null}
    slot.ready = new Promise((resolve, reject) => { slot._ready = resolve; slot._fail = reject })
    if (this.useInterrupt) slot.interrupt = new Uint8Array(new SharedArrayBuffer(1))
    worker.onmessage = ({data}) => {
      if (data.type === "ready") { slot.timings = {...data.timings, wallMs: performance.now() - slot.t0}; slot._ready(slot.timings) }
      else if (data.type === "fatal") { slot._fail(new Error(data.error)); slot.pending?.resolve({ok: false, kind: "fatal", text: data.error}) }
      else if (data.type === "stdout") slot.pending?.onOutput?.(data.text, performance.now())
      else if (data.type === "done") { const p = slot.pending; slot.pending = null; clearTimeout(p?.timer); p?.resolve({...data.result, ms: data.ms, heapMB: data.heapMB}) }
    }
    worker.postMessage({type: "init", base: this.cfg.base, zip: this.cfg.zip, runner: this.cfg.runner, interruptBuffer: slot.interrupt?.buffer ? slot.interrupt : undefined})
    return slot
  }

  ready() { return this.active.ready }

  async run(source, {stdin = [], onOutput, timeoutMs, maxOutputChars} = {}) {
    const slot = this.active
    await slot.ready
    if (slot.interrupt) slot.interrupt[0] = 0
    return new Promise((resolve) => {
      let outChars = 0
      const pending = {resolve, onOutput: (text, now) => {
        outChars += text.length
        if (maxOutputChars && outChars > maxOutputChars) { onOutput?.(text.slice(0, Math.max(0, text.length - (outChars - maxOutputChars))), now); this.cancel("output limit exceeded"); return }
        onOutput?.(text, now)
      }}
      if (timeoutMs) pending.timer = setTimeout(() => this.cancel(`time limit of ${timeoutMs} ms exceeded`), timeoutMs)
      slot.pending = pending
      slot.worker.postMessage({type: "run", id: 1, source, stdin})
    })
  }

  // Hard stop: works for any program, including one blocked inside a long native call. Costs a new worker.
  cancel(reason = "cancelled") {
    const old = this.active
    const t = performance.now()
    old.worker.terminate()
    const pending = old.pending; old.pending = null
    clearTimeout(pending?.timer)
    this.active = (this.useStandby && this.spare) ? this.spare : this._spawn()
    this.spare = this.useStandby ? this._spawn() : null
    this.lastCancel = {reason, terminateMs: performance.now() - t}
    pending?.resolve({ok: false, kind: "cancelled", text: reason})
  }

  // Soft stop (needs cross-origin isolation + SharedArrayBuffer): raises KeyboardInterrupt inside Python.
  interrupt() { if (this.active.interrupt) this.active.interrupt[0] = 2 }

  dispose() { this.active.worker.terminate(); this.spare?.worker.terminate() }
}
