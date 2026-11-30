// Check the DFP quasi-Newton minimizer (uncmin algorithm 2) on standard test
// problems, with BFGS as a baseline, in both the JS and TS builds. Optionally
// also runs an older constrain.js for comparison.
//
//   node tests/node/dfp-test.cjs [path/to/older/constrain.js]
//
const fs = require('fs'), vm = require('vm'), path = require('path')
const root = path.resolve(__dirname, '..', '..')
function load(file) {
  const sb = vm.createContext({ console: {log(){}, error(){}, warn(){}},
    document: {getElementById: () => null}, setTimeout: () => 0, setInterval: () => 0,
    window: {addEventListener() {}, getComputedStyle: () => ({})}, HTMLCanvasElement: class {} })
  vm.runInContext(fs.readFileSync(path.join(root, 'numeric-1.2.6.js'), 'utf8'), sb)
  vm.runInContext(fs.readFileSync(file, 'utf8'), sb)
  return sb.Constrain
}
// Problems: f(x) and gradient
const problems = {
  'quadratic (ill-conditioned)': { x0: [3, -2, 1], min: [1, 2, 3],
    f: x => (x[0]-1)**2 + 10*(x[1]-2)**2 + 100*(x[2]-3)**2,
    g: x => [2*(x[0]-1), 20*(x[1]-2), 200*(x[2]-3)] },
  'rosenbrock': { x0: [-1.2, 1], min: [1, 1],
    f: x => 100*(x[1]-x[0]**2)**2 + (1-x[0])**2,
    g: x => [-400*x[0]*(x[1]-x[0]**2) - 2*(1-x[0]), 200*(x[1]-x[0]**2)] },
  'rosenbrock 4D': { x0: [-1.2, 1, -1.2, 1], min: [1, 1, 1, 1],
    f: x => { let s = 0; for (let i = 0; i < 3; i++) s += 100*(x[i+1]-x[i]**2)**2 + (1-x[i])**2; return s },
    g: x => { const g = [0,0,0,0]; for (let i = 0; i < 3; i++) { g[i] += -400*x[i]*(x[i+1]-x[i]**2) - 2*(1-x[i]); g[i+1] += 200*(x[i+1]-x[i]**2) } return g } },
}
const builds = { 'JS': path.join(root, 'constrain.js'), 'TS': path.join(root, 'ts/dist/constrain.js') }
if (process.argv[2]) builds['older JS'] = path.resolve(process.argv[2])
for (const [bname, file] of Object.entries(builds)) {
  const C = load(file)
  for (const [alg, code] of [['BFGS', 1], ['DFP', 2]]) {
    if (alg == 'BFGS' && bname != 'JS') continue
    for (const [pname, p] of Object.entries(problems)) {
      const fg = (x, wantG) => wantG ? [p.f(x), p.g(x)] : p.f(x)
      let out
      try {
        const r = C.uncmin(code, fg, p.x0, undefined, {maxIterations: 2000})
        const err = Math.max(...r.solution.map((v, i) => Math.abs(v - p.min[i])))
        out = `iters=${String(r.iterations).padStart(4)}  f=${r.f.toExponential(2)}  |x-x*|=${err.toExponential(2)}  ${err < 1e-4 ? 'OK' : 'NOT CONVERGED'}  ${r.message}`
      } catch (e) { out = 'THREW ' + e.message }
      console.log(`${bname.padEnd(18)} ${alg.padEnd(5)} ${pname.padEnd(28)} ${out}`)
    }
  }
}
