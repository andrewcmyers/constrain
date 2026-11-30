const {execFileSync} = require('child_process')
// Compare BFGS and L-BFGS on several examples using bench.cjs (median of 3 runs).
//
//   node tests/node/bench-all.cjs ll_lr.html quicksort.html sort.html ...
//
const path = require('path')
const examples = process.argv.slice(2)
const REPS = 3
const run = (ex, alg) => JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'bench.cjs'), ex, alg], {maxBuffer: 1 << 28}).toString())
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
console.log('example'.padEnd(20), 'frames solves maxvars | BFGS ms   iters fail | L-BFGS ms  iters fail | ratio | max layout diff')
for (const ex of examples) {
  const res = {}
  try {
    for (const alg of ['UNCMIN_BFGS', 'UNCMIN_LBFGS']) {
      const runs = []
      for (let i = 0; i < REPS; i++) runs.push(run(ex, alg))
      if (runs[0].error) throw new Error(runs[0].error + ' ' + runs[0].errors.join('; '))
      res[alg] = {...runs[0], ms: median(runs.map(r => r.solveMs))}
    }
  } catch (e) { console.log(ex.padEnd(20), 'SKIPPED:', e.message.slice(0, 150)); continue }
  const b = res.UNCMIN_BFGS, l = res.UNCMIN_LBFGS
  let diff = 0
  b.finals.forEach((fv, i) => fv.forEach((x, j) => { const y = l.finals[i][j]; if (x != null && y != null) diff = Math.max(diff, Math.abs(x - y)) }))
  console.log(ex.padEnd(20), String(b.frames).padStart(6), String(b.solves).padStart(6), String(b.nvarsMax).padStart(7), '|',
    b.ms.toFixed(0).padStart(7), String(b.iterations).padStart(7), String(b.failed).padStart(4), '|',
    l.ms.toFixed(0).padStart(9), String(l.iterations).padStart(6), String(l.failed).padStart(4), '|',
    (l.ms / b.ms).toFixed(2).padStart(5), '|', diff.toExponential(1), b.errors.length ? ' errs: ' + b.errors[0].slice(0, 60) : '')
}
