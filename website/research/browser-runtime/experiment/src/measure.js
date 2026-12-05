// Browser measurements used by the report (lifecycle, cancellation, responsiveness, streaming, limits).
// Loaded by index.html as window.measure; every part returns plain JSON and creates/disposes its own workers.
//   const m = window.measure;  await m.coldStart();  await m.responsiveness();  ...  or  await m.all()
// Run with the pane VISIBLE: hidden tabs throttle requestAnimationFrame and would distort the responsiveness part.
// `interruptBuffer` needs cross-origin isolation (serve with `python3 tools/serve.py 8742 --coi`); it reports
// `skipped` otherwise. Standby workers and the interrupt buffer are measured as evaluated alternatives only.
const round = (n, d = 1) => +n.toFixed(d)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

export function install(window) {
  const make = (extra = {}) => new window.BurritoRunner({...window.cfg, ...extra})
  const bigLoop = (n, m) => {                 // a CPU-bound Burrito program, roughly n*m iterations
    const list = (k) => "[" + Array.from({length: k}, (_, i) => i).join(", ") + "]"
    return `total = 0\nouter = ${list(n)}\ninner = ${list(m)}\nfor a in outer:\n    for b in inner:\n        total = total + a * b - 1\nprintln(total)\n`
  }
  const measure = {
    environment: () => ({userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency, crossOriginIsolated: window.crossOriginIsolated, sharedArrayBuffer: typeof SharedArrayBuffer !== "undefined"}),

    async coldStart() {                       // first run may hit the HTTP cache cold; repeat runs show the cached case
      const runs = []
      for (let i = 0; i < 3; i++) {
        const runner = make(), t = performance.now()
        const timings = await runner.ready()
        runs.push({...Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, round(v)])), readyAfterMs: round(performance.now() - t)})
        runner.dispose()
      }
      return runs
    },

    async typicalRun() {
      const runner = make(); await runner.ready()
      const source = await window.loadCorpus("project_main"), worker = [], roundTrip = []
      for (let i = 0; i < 20; i++) { const t = performance.now(); const r = await runner.run(source); roundTrip.push(performance.now() - t); worker.push(r.ms) }
      runner.dispose()
      return {program: "project_main (the project's own main.brt)", runs: 20, workerMedianMs: round(median(worker), 2), roundTripMedianMs: round(median(roundTrip), 2), roundTripMaxMs: round(Math.max(...roundTrip), 2)}
    },

    async heavyRun() {                        // the CPU-bound programs used for the Node comparison
      const runner = make(); await runner.ready()
      const out = {}
      for (const name of ["perf_loops", "flood_output"]) {
        const source = await window.loadCorpus(name), times = []
        let chunks = 0
        for (let i = 0; i < 3; i++) { const t = performance.now(); const r = await runner.run(source, {onOutput: () => chunks++}); times.push(performance.now() - t); if (!r.ok) throw new Error(name + " failed") }
        out[name] = {roundTripMedianMs: round(median(times)), runs: times.map((t) => round(t)), outputMessagesPerRun: Math.round(chunks / 3)}
      }
      runner.dispose()
      return out
    },

    async responsiveness() {                  // longest main-thread gap while a ~2 s program runs in the worker, plus a control
      const track = async (work) => {
        let last = performance.now(), maxGap = 0, frames = 0, stop = false
        const tick = () => { const now = performance.now(); maxGap = Math.max(maxGap, now - last); last = now; frames++; if (!stop) requestAnimationFrame(tick) }   // performance.now(), not the frame timestamp, which can predate a long task
        requestAnimationFrame(tick); await sleep(100); maxGap = 0
        const t = performance.now(); const value = await work(); const elapsed = performance.now() - t
        stop = true; await sleep(50)
        return {elapsedMs: round(elapsed), maxFrameGapMs: round(maxGap), frames, value}
      }
      const runner = make(); await runner.ready()
      const source = bigLoop(300, 1500)
      const during = await track(async () => (await runner.run(source)).ok)
      const control = await track(async () => { const end = performance.now() + 400; while (performance.now() < end); return "400 ms busy loop on the main thread" })
      runner.dispose()
      return {programDuring: during, control, note: "maxFrameGapMs is the longest time between animation frames (16.7 ms is a normal 60 fps frame)"}
    },

    async streaming() {                       // six steps of about 100-200 ms each; arrival times show output is incremental
      const runner = make(); await runner.ready()
      const source = "for i in [0, 1, 2, 3, 4, 5]:\n    x = factorial(30000)\n    println(\"step\", i)\n", arrivals = []
      const t = performance.now()
      const r = await runner.run(source, {onOutput: (text, now) => arrivals.push({atMs: round(now - t), chars: text.length})})
      runner.dispose()
      return {totalMs: round(performance.now() - t), ok: r.ok, chunks: arrivals.length, arrivals}
    },

    async cancellation() {                    // default mechanism: terminate the worker and create a new one
      const out = {}
      for (const name of ["hang_growing_loop", "hang_cpu_native"]) {
        const runner = make(); await runner.ready()
        const source = await window.loadCorpus(name)
        const pending = runner.run(source)
        await sleep(300)
        const t = performance.now(); runner.cancel("user stop"); const terminateCallMs = performance.now() - t
        const result = await pending
        const replacementReadyMs = (await runner.ready(), performance.now() - t)
        const next = await runner.run(await window.loadCorpus("project_main"))
        out[name] = {cancelledResult: result.kind, terminateCallMs: round(terminateCallMs, 2), replacementReadyMs: round(replacementReadyMs), nextRunOk: next.ok, nextRunMs: round(next.ms, 2)}
        runner.dispose()
      }
      return out
    },

    async limits() {                          // wall-clock limit and output cap are enforced by the page, not by Burrito
      const runner = make(); await runner.ready()
      let t = performance.now()
      const timeout = await runner.run(await window.loadCorpus("hang_growing_loop"), {timeoutMs: 2000})
      const timeoutElapsed = performance.now() - t
      await runner.ready()
      let received = 0; t = performance.now()
      const cap = await runner.run(await window.loadCorpus("flood_output"), {maxOutputChars: 200000, onOutput: (s) => { received += s.length }})
      const capElapsed = performance.now() - t
      runner.dispose()
      return {timeLimitMs: 2000, timeout: {kind: timeout.kind, text: timeout.text, elapsedMs: round(timeoutElapsed)},
              outputCap: {capChars: 200000, kind: cap.kind, text: cap.text, charsReceived: received, elapsedMs: round(capElapsed)}}
    },

    async isolation() {                       // a name defined by one run must not exist in the next run
      const runner = make(); await runner.ready()
      const a = await runner.run(await window.loadCorpus("isolation_a")), b = await runner.run(await window.loadCorpus("isolation_b"))
      runner.dispose()
      return {firstRun: {ok: a.ok}, secondRun: {ok: b.ok, kind: b.kind, code: b.code, name: b.name}}
    },

    async diagnostics() {                     // positions are code-point offsets; line/column are computed by the runner
      const runner = make(); await runner.ready()
      const r = await runner.run(await window.loadCorpus("err_unicode_pos"))
      runner.dispose()
      return {kind: r.kind, code: r.code, position: r.position, line: r.line, column: r.column, text: r.text}
    },

    async standby() {                         // EVALUATED, NOT ADOPTED: a pre-warmed spare worker makes the run after Stop instant
      const runner = make({standby: true}); await runner.ready()
      await sleep(3000)                       // let the spare finish starting
      const pending = runner.run(await window.loadCorpus("hang_growing_loop"))
      await sleep(300); runner.cancel("user stop"); await pending
      const t = performance.now(); const next = await runner.run(await window.loadCorpus("project_main")); const toResult = performance.now() - t
      runner.dispose()
      return {nextRunAfterStopMs: round(toResult, 1), nextRunOk: next.ok}
    },

    async interruptBuffer() {                 // EVALUATED, NOT ADOPTED: needs COOP/COEP headers and SharedArrayBuffer
      if (!window.crossOriginIsolated) return {skipped: "page is not cross-origin isolated (serve with: python3 tools/serve.py 8742 --coi)"}
      const runner = make({interrupt: true}); await runner.ready()
      const pending = runner.run(await window.loadCorpus("hang_cpu_native"))
      await sleep(500)
      const t = performance.now(); runner.interrupt(); const result = await pending; const latency = performance.now() - t
      const next = await runner.run(await window.loadCorpus("project_main"))
      runner.dispose()
      return {resultKind: result.kind, interruptLatencyMs: round(latency, 1), sameWorkerNextRunOk: next.ok, sameWorkerNextRunMs: round(next.ms, 2)}
    },

    async all() {
      const out = {environment: measure.environment()}
      for (const part of ["coldStart", "typicalRun", "heavyRun", "responsiveness", "streaming", "cancellation", "limits", "isolation", "diagnostics", "standby", "interruptBuffer"]) out[part] = await measure[part]()
      return out
    },
  }
  window.measure = measure
}
