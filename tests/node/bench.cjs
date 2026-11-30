// Headless solver benchmark for one example in examples/. Runs the example's
// figure code against a fake canvas, then solves every frame deterministically:
// one full solve per static frame, and STEPS warm-started solves through each
// animated frame. Prints a JSON summary (solve time, iterations, failures,
// final valuations, constraint losses).
//
//   node tests/node/bench.cjs <example.html> [UNCMIN_BFGS|UNCMIN_LBFGS|...] [STEPS]
//
// Set LBFGS_M=<n> in the environment to override the L-BFGS history length.
// Requires a working Node (see ts/README.md); uses the JS build (constrain.js).
const fs = require('fs'), vm = require('vm'), path = require('path')
const root = path.resolve(__dirname, '..', '..')
const [example, algName = 'UNCMIN_BFGS', stepsArg] = process.argv.slice(2)
const STEPS = +(stepsArg || 10)
const exampleFile = path.join(root, 'examples', example)
const html = fs.readFileSync(exampleFile, 'utf8')

function htmlValue(id) {
  if (!id) return ''
  const re = new RegExp('<(input|select|textarea)[^>]*\\bid\\s*=\\s*"?' + id + '"?[^>]*>', 'i')
  const m = html.match(re)
  if (!m) return ''
  if (m[1].toLowerCase() == 'input') { const v = m[0].match(/\bvalue\s*=\s*("([^"]*)"|'([^']*)'|(\S+))/i); return v ? (v[2] ?? v[3] ?? v[4]) : '' }
  const rest = html.slice(m.index + m[0].length)
  if (m[1].toLowerCase() == 'textarea') return rest.slice(0, rest.search(/<\/textarea/i))
  const body = rest.slice(0, rest.search(/<\/select/i))
  const opts = [...body.matchAll(/<option([^>]*)>/gi)]
  const sel = opts.find(o => /\bselected\b/i.test(o[1])) || opts[0]
  const v = sel && sel[1].match(/value\s*=\s*"?([^"\s>]+)/i)
  return v ? v[1] : ''
}
function elementStub(tag, id) {
  const el = { value: htmlValue(id),
    tagName: tag.toUpperCase(), nodeName: tag.toUpperCase(), id, style: {}, innerText: '', textContent: '', children: [],
    classList: {add() {}, remove() {}, contains() { return false }},
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null },
    appendChild(c) { return c }, removeChild() {}, play() {}, pause() {}, load() {},
    getBoundingClientRect() { return {width: 600, height: 400, left: 0, top: 0, right: 600, bottom: 400} },
    querySelector() { return null }, querySelectorAll() { return [] },
  }
  return el
}
const ctx = new Proxy({ measureText: t => ({width: String(t).length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3}),
                        getTransform: () => ({a: 1, b: 0, c: 0, d: 1, e: 0, f: 0}),
                        createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}}),
                        createPattern: () => ({}), getImageData: () => ({data: []}), isPointInPath: () => false },
  { get(t, k) { return k in t ? t[k] : () => {} }, set(t, k, v) { t[k] = v; return true } })
class Canvas { constructor(id) { Object.assign(this, elementStub('canvas', id)); this.width = 600; this.height = 400 }
  getContext() { return ctx } }
const canvasIds = [...html.matchAll(/<canvas([^>]*)>/g)].map(m => (m[1].match(/\bid\s*=\s*"?([\w-]+)"?/) || [, ''])[1])
const canvases = canvasIds.map(id => new Canvas(id))
const elements = {}
const document = {
  readyState: 'complete',
  getElementById: id => canvases.find(c => c.id == id) || (elements[id] ||= elementStub('div', id)),
  getElementsByTagName: tag => tag.toLowerCase() == 'canvas' ? canvases : [],
  querySelector: () => null, querySelectorAll: () => [],
  createElement: tag => tag == 'canvas' ? new Canvas('') : elementStub(tag, ''),
  addEventListener() {}, removeEventListener() {}, body: elementStub('body', 'body'), documentElement: elementStub('html', 'html'),
  fonts: {load: () => Promise.resolve(), ready: Promise.resolve()},
}
const quiet = {log() {}, warn() {}, info() {}, debug() {}, error(...a) { errors.push(a.join(' ')) }}
const errors = []
const sandbox = vm.createContext({
  console: quiet, document, HTMLCanvasElement: Canvas, Node: class {}, Image: class { constructor() { Object.assign(this, elementStub('img', '')) } },
  Audio: class { play() { return Promise.resolve() } pause() {} }, Path2D: class { constructor() {} addPath() {} moveTo() {} lineTo() {} closePath() {} },
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
  performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
  navigator: { userAgent: 'node' }, devicePixelRatio: 1,
  addEventListener() {}, removeEventListener() {}, alert() {},
  getComputedStyle: () => ({backgroundColor: '#fff', getPropertyValue: () => ''}),
  innerWidth: 1200, innerHeight: 800, visualViewport: {width: 1200, height: 800, scale: 1},
  matchMedia: () => ({matches: false, addEventListener() {}}),
})
sandbox.window = sandbox
sandbox.globalThis = sandbox

// Load local <script src> files (core library with chosen default algorithm).
for (const [, src] of html.matchAll(/<script[^>]*\bsrc\s*=\s*"([^"]+)"/g)) {
  if (/^https?:/.test(src) || !/\.js$/.test(src)) continue
  const file = path.resolve(path.dirname(exampleFile), src)
  let code = fs.readFileSync(file, 'utf8')
  if (path.basename(file) == 'constrain.js') {
    const def = 'const algorithm = UNCMIN_BFGS'
    if (!code.includes(def)) throw new Error('default algorithm line not found')
    code = code.replace(def, 'const algorithm = ' + algName)
  }
  vm.runInContext(code, sandbox, {filename: file})
}
// Build figures: run inline scripts, but don't let start() kick off rendering yet.
const C = sandbox.Constrain
const realStart = C.Figure.prototype.start
C.Figure.prototype.start = function () { this.is_started = true; this.ensureFrame(); this.currentFrame = this.Frames[0] }
const realMin = C.Figure.prototype.minimizeConstraintLoss
const sizes = []
const losses = []
C.Figure.prototype.minimizeConstraintLoss = function (valuation, ...rest) {
  sizes.push(valuation.length)
  const r = realMin.call(this, valuation, ...rest)
  if (valuation.length) { const t0 = performance.now(); losses.push(this.totalCost(r[0])); lossMs += performance.now() - t0 }
  return r
}
let lossMs = 0
for (const [, body] of html.matchAll(/<script(?![^>]*\bsrc)[^>]*>([\s\S]*?)<\/script>/g)) {
  try { vm.runInContext(body, sandbox) } catch (e) { errors.push('inline script: ' + e.message) }
}
const figures = C.Figures.filter(f => f.Frames && f.Frames.length)
if (process.env.LBFGS_M) for (const f of figures) f.minimizationOptions.LBFGS_M = +process.env.LBFGS_M
if (!figures.length) { console.log(JSON.stringify({example, error: 'no figures', errors: errors.slice(0, 3)})); process.exit(0) }

// Drive every frame deterministically, timing only the solver calls.
const ACC = 1e-6
let solveMs = 0, iterations = 0, solves = 0, failed = 0, nvarsMax = 0
const finals = []
function solveAt(f, t, incremental) {
  f.currentTime = f.renderTime = t
  f.setupCanvas()
  const t0 = performance.now()
  const ok = f.updateValuation(ACC, incremental)
  solveMs += performance.now() - t0 - lossMs; lossMs = 0
  iterations += f.totalIterations || 0; solves++; if (!ok) failed++
    f.unnumberVariables()
  return f.recordValuation(true)
}
for (const f of figures) {
  f.currentFrame = f.Frames[0]
  for (let fi = 0; fi < f.Frames.length; fi++) {
    f.currentFrame = f.Frames[fi]
    delete f.components // as startCurrentFrame does
    if (f.currentFrame.length > 0) {
      for (let k = 1; k <= STEPS; k++) solveAt(f, k / STEPS, k > 1)
    } else {
      solveAt(f, 1, false)
    }
    const v = f.recordValuation(true)
    finals.push(Array.from(v, x => typeof x == 'number' ? x : NaN))
  }
}
console.log(JSON.stringify({example, alg: algName, figures: figures.length, frames: figures.reduce((a, f) => a + f.Frames.length, 0),
  solves, failed, iterations, solveMs, nvarsMax: Math.max(0, ...sizes), minimizations: sizes.length, maxLoss: Math.max(0, ...losses), sumLoss: losses.reduce((a, b) => a + b, 0), varNames: figures[0].Variables.map(v => String(v)), finals, errors: errors.slice(0, 3)}))
