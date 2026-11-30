// Run an example's real animation loop in Node with real timers and a fake canvas,
// clicking "advance" whenever a frame finishes. Reports, per frame: frame rate,
// solver time and iterations, and the sizes of figure state that could leak
// (variables, constraints, graphics, solver callbacks, variable dependent sets,
// live setInterval timers). At the end, reports where any live timers were
// created and which call sites keep creating new cached expressions.
// Used to find the dependent-set and zoom-timer leaks that slowed ll_lr.html.
//
//   node tests/node/live.cjs <example.html> [js|ts|path/to/constrain.js] [CYCLES]
//
// "ts" uses the compiled TypeScript port in ts/dist (build it first).
const fs = require('fs'), vm = require('vm'), path = require('path')
const root = path.resolve(__dirname, '..', '..')
const [example, build = 'js', cyclesArg] = process.argv.slice(2)
const CYCLES = +(cyclesArg || 15)
const exampleFile = path.join(root, 'examples', example)
const html = fs.readFileSync(exampleFile, 'utf8')
const el = (tag, id) => ({ tagName: tag.toUpperCase(), nodeName: tag.toUpperCase(), id, style: {}, innerText: '', value: '',
  classList: {add() {}, remove() {}}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null },
  appendChild: c => c, getBoundingClientRect: () => ({width: 500, height: 180, left: 0, top: 0, right: 500, bottom: 180}) })
let ctxCalls = 0
const ctx = new Proxy({ measureText: t => ({width: String(t).length * 7}), getTransform: () => ({a: 1, d: 1}) },
  { get(t, k) { if (k in t) return t[k]; return () => { ctxCalls++ } }, set(t, k, v) { t[k] = v; return true } })
class Canvas { constructor(id) { Object.assign(this, el('canvas', id)); this.width = 500; this.height = 180 } getContext() { return ctx } }
const canvases = [...html.matchAll(/<canvas([^>]*)>/g)].map(m => new Canvas((m[1].match(/\bid\s*=\s*"?([\w-]+)"?/) || [, ''])[1]))
const listeners = {count: 0}
const timers = {intervals: new Set(), timeouts: 0, stacks: new Map()}
const sandbox = vm.createContext({
  console: {log() {}, warn() {}, info() {}, error() {}}, Node: class {}, HTMLCanvasElement: Canvas, Image: class {},
  document: { readyState: 'complete', getElementById: id => canvases.find(c => c.id == id) || el('div', id),
    getElementsByTagName: t => t == 'canvas' ? canvases : [], addEventListener() { listeners.count++ }, createElement: t => el(t, '') },
  setTimeout: (f, ms) => { timers.timeouts++; return setTimeout(f, ms) }, clearTimeout,
  setInterval: (f, ms) => { const h = setInterval(f, ms); timers.intervals.add(h); timers.stacks.set(h, new Error().stack.split('\n').slice(2, 5).map(l => l.trim()).join(' <- ')); return h },
  clearInterval: h => { timers.intervals.delete(h); timers.stacks.delete(h); clearInterval(h) },
  addEventListener() { listeners.count++ }, removeEventListener() {},
  getComputedStyle: () => ({backgroundColor: '#fff'}), innerWidth: 1200, innerHeight: 800, visualViewport: {width: 1200, scale: 1}, devicePixelRatio: 1,
})
sandbox.window = sandbox
const map = build == 'ts' ? {'constrain.js': 'ts/dist/constrain.js', 'constrain-trees.js': 'ts/dist/constrain-trees.js'} : {}
if (build != 'js' && build != 'ts') map['constrain.js'] = path.resolve(build) // alternate core build
for (const [, src] of html.matchAll(/<script[^>]*\bsrc\s*=\s*"([^"]+)"/g)) {
  if (/^https?:/.test(src) || !/\.js$/.test(src)) continue
  const base = path.basename(src)
  const file = map[base] ? path.resolve(root, map[base]) : path.resolve(path.dirname(exampleFile), src)
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, {filename: file})
}
const C = sandbox.Constrain, P = C.Figure.prototype
let renders = 0, solveMs = 0, solves = 0, iters = 0, maxSolveMs = 0
const origRFV = P.renderFromValues; P.renderFromValues = function () { renders++; return origRFV.call(this) }
const origUV = P.updateValuation; P.updateValuation = function (...a) {
  const t0 = performance.now(); const r = origUV.apply(this, a); const dt = performance.now() - t0
  solveMs += dt; maxSolveMs = Math.max(maxSolveMs, dt); solves++; iters += this.totalIterations || 0; return r }
const addSites = {}; let sampling = false, sampleN = 0, freshCount = 0; const everSeen = new WeakSet()
const VarP = Object.getPrototypeOf(C.Variable.prototype) && C.Variable.prototype
const origAdd = VarP.addDependent
VarP.addDependent = function (expr) {
  const fresh = !everSeen.has(expr); everSeen.add(expr); if (fresh && sampling) freshCount++
  if (sampling && fresh && (sampleN++ % 50 == 0)) {
    const st = new Error().stack.split('\n').slice(2, 10).map(l => l.trim().replace(/\(.*\/([^/]+:\d+):\d+\)/, '($1)')).join(' <- ')
    addSites[st] = (addSites[st] || 0) + 1
  }
  return origAdd.call(this, expr)
}
setTimeout(() => { sampling = true }, 3000)
for (const [, body] of html.matchAll(/<script(?![^>]*\bsrc)[^>]*>([\s\S]*?)<\/script>/g)) { try { vm.runInContext(body, sandbox) } catch (e) {} }
const f = C.Figures[0]
const size = x => x == null ? '-' : (x.size ?? x.length ?? Object.keys(x).length)
const stats = () => ({ vars: size(f.Variables), cons: size(f.Constraints), graphics: size(f.Graphics), cbs: size(f.solverCallbacks),
  deps: [...f.Variables].reduce((a, v) => a + (v.dependents ? v.dependents.size : 0), 0), timeDeps: f.timeVar && f.timeVar.dependents ? f.timeVar.dependents.size : '-',
  intervals: timers.intervals.size, listeners: listeners.count, exprCache: f.exprCache ? size(f.exprCache) : undefined })
let cycle = 0, frameIdx = 0, tFrame = performance.now()
const rows = []
function report(label) {
  const dt = (performance.now() - tFrame) / 1000
  rows.push({cycle, frame: label, secs: +dt.toFixed(2), fps: +(renders / dt).toFixed(1), solves, iters, solveMs: Math.round(solveMs), maxSolveMs: Math.round(maxSolveMs), ...stats()})
  renders = solves = iters = solveMs = maxSolveMs = 0; tFrame = performance.now()
}
// Poll: when the current animated frame is done (no interval running), click advance.
let idleSince = null
const poll = setInterval(() => {
  const busy = f.interval !== undefined || f.backgroundSolver
  if (busy) { idleSince = null; return }
  if (idleSince == null) { idleSince = performance.now(); return }
  if (performance.now() - idleSince < 200) return
  idleSince = null
  report(f.currentFrame ? f.currentFrame.index ?? f.Frames.indexOf(f.currentFrame) : '?')
  const atLast = !f.nextFrame()
  if (atLast) { cycle++; if (cycle >= CYCLES) { clearInterval(poll); finish(); return } }
  f.advance() // at the last frame this triggers complete() + repeat fade + reset()
}, 50)
function finish() {
  console.log(`${example} [${build}]`)
  console.table(rows.filter(r => r.frame !== 0 || r.cycle == 0).map(r => r))
  const byStack = {}
  for (const st of timers.stacks.values()) byStack[st] = (byStack[st] || 0) + 1
  const kinds = {}, owners = {}
  for (const v of f.Variables) for (const e of v.dependents) { const k = e.constructor.name; kinds[k] = (kinds[k] || 0) + 1 }
  console.log('dependents by expression class:', JSON.stringify(Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 12)))
  const top = [...f.Variables].sort((a, b) => b.dependents.size - a.dependents.size).slice(0, 5)
  for (const v of top) { const sample = [...v.dependents].slice(-3).map(e => String(e).slice(0, 120)); console.log(String(v), v.dependents.size, JSON.stringify(sample)) }
  console.log('expressions registering for the first time after warm-up:', freshCount, '; by call site (sampled 1/50):')
  for (const [st, n] of Object.entries(addSites).sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(n, st)
  console.log('live intervals by creation site:'); for (const [st, n] of Object.entries(byStack)) console.log(n, st)
  process.exit(0)
}
setTimeout(() => { console.log('timeout'); finish() }, 15 * 60 * 1000)
