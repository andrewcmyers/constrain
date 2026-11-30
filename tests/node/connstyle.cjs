// Check Connector.setConnectionStyle in the JS and TS builds: valid styles are
// set without error; invalid ones are rejected with an error.
//
//   node tests/node/connstyle.cjs
//
const fs = require('fs'), vm = require('vm'), path = require('path')
const root = path.resolve(__dirname, '..', '..')
for (const file of ['constrain.js', 'ts/dist/constrain.js']) {
  const errors = []
  const ctx = new Proxy({measureText: t => ({width: String(t).length * 6})}, {get: (t, k) => k in t ? t[k] : () => {}})
  class Canvas { id = 'c'; style = {}; getContext() { return ctx } addEventListener() {} getBoundingClientRect() { return {width: 300, height: 200, left: 0, top: 0} } }
  const c = new Canvas()
  const sb = vm.createContext({console: {log() {}, warn() {}, error: (...a) => errors.push(a.join(' '))}, HTMLCanvasElement: Canvas,
    document: {getElementById: () => c}, setTimeout: () => 0, setInterval: () => 0, clearInterval() {},
    window: {getComputedStyle: () => ({}), addEventListener() {}, innerWidth: 300, visualViewport: {width: 300}}})
  vm.runInContext(fs.readFileSync(path.join(root, 'numeric-1.2.6.js'), 'utf8'), sb)
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sb)
  const out = vm.runInContext(`
    const f = new Constrain.Figure('c'), a = f.square(), b = f.square(), conn = f.connector(a, b)
    const r = []
    for (const s of ['magnet', 'intersection', 'bogus']) { conn.setConnectionStyle(s); r.push(s + '->' + conn.connectionStyle) }
    r.join(', ')`, sb)
  console.log(file.padEnd(22), out, '| errors:', JSON.stringify(errors))
}
