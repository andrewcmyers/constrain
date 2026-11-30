// Check the L-BFGS minimizer (uncmin algorithm 4) against BFGS on standard test
// problems in both the JS and TS builds, with and without an explicit LBFGS_M,
// plus warm starts from a saved history (including an empty one).
//
//   node tests/node/lbfgs-test.cjs
//
const fs = require('fs'), vm = require('vm'), path = require('path')
const root = path.resolve(__dirname, '..', '..')
function load(file) {
  const sb = vm.createContext({ console: {log(){}, error(){}, warn(){}}, document: {getElementById: () => null},
    setTimeout: () => 0, setInterval: () => 0, window: {addEventListener() {}, getComputedStyle: () => ({})}, HTMLCanvasElement: class {} })
  vm.runInContext(fs.readFileSync(path.join(root, 'numeric-1.2.6.js'), 'utf8'), sb)
  vm.runInContext(fs.readFileSync(file, 'utf8'), sb)
  return sb
}
const rosenN = N => ({ x0: Array.from({length: N}, (_, i) => i % 2 ? 1 : -1.2), min: Array(N).fill(1),
  f: x => { let s = 0; for (let i = 0; i < N-1; i++) s += 100*(x[i+1]-x[i]**2)**2 + (1-x[i])**2; return s },
  g: x => { const g = Array(N).fill(0); for (let i = 0; i < N-1; i++) { g[i] += -400*x[i]*(x[i+1]-x[i]**2) - 2*(1-x[i]); g[i+1] += 200*(x[i+1]-x[i]**2) } return g } })
const problems = {
  'quadratic (ill-cond.)': { x0: [3, -2, 1], min: [1, 2, 3],
    f: x => (x[0]-1)**2 + 10*(x[1]-2)**2 + 100*(x[2]-3)**2, g: x => [2*(x[0]-1), 20*(x[1]-2), 200*(x[2]-3)] },
  'rosenbrock 2D': rosenN(2), 'rosenbrock 4D': rosenN(4), 'rosenbrock 50D': rosenN(50),
}
for (const [bname, file] of [['JS', 'constrain.js'], ['TS', 'ts/dist/constrain.js']]) {
  const sb = load(path.join(root, file)), C = sb.Constrain
  for (const [alg, code, opts] of [['BFGS', 1, {}], ['LBFGS m=10', 4, {LBFGS_M: 10}], ['LBFGS no M', 4, {}]]) {
    for (const [pname, p] of Object.entries(problems)) {
      const fg = (x, w) => w ? [p.f(x), p.g(x)] : p.f(x)
      let out
      try {
        const r = C.uncmin(code, fg, p.x0, undefined, {maxIterations: 5000, ...opts})
        const err = Math.max(...r.solution.map((v, i) => Math.abs(v - p.min[i])))
        const hist = r.invHessian && r.invHessian.hist !== undefined ? ` hist=${r.invHessian.hist}` : ''
        out = `iters=${String(r.iterations).padStart(4)} |x-x*|=${err.toExponential(1)} ${err < 1e-4 ? 'OK' : 'NOT CONVERGED'}${hist}  ${r.message}`
      } catch (e) { out = 'THREW ' + e.message }
      console.log(`${bname} ${alg.padEnd(10)} ${pname.padEnd(22)} ${out}`)
    }
  }
  // Warm start: reuse returned L-BFGS state on a fresh solve
  const p = rosenN(4), fg = (x, w) => w ? [p.f(x), p.g(x)] : p.f(x)
  const r1 = C.uncmin(4, fg, p.x0, undefined, {LBFGS_M: 10})
  try { const r2 = C.uncmin(4, fg, [0, 0, 0, 0], undefined, {LBFGS_M: 10, Hinv: r1.invHessian}); console.log(`${bname} warm start: iters=${r2.iterations} ${r2.message}`) }
  catch (e) { console.log(`${bname} warm start: THREW ${e.message}`) }
  // Solve that is already at the minimum -> empty history; then reuse it
  const r3 = C.uncmin(4, fg, [1, 1, 1, 1], undefined, {LBFGS_M: 10})
  try { const r4 = C.uncmin(4, fg, [0, 0, 0, 0], undefined, {LBFGS_M: 10, Hinv: r3.invHessian}); console.log(`${bname} reuse empty history: iters=${r4.iterations} ${r4.message}`) }
  catch (e) { console.log(`${bname} reuse empty history (hist=${r3.invHessian.hist}): THREW ${e.constructor.name}: ${e.message}`) }
}
