const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const original = path.join(root, 'constrain.js')
const compiled = path.join(__dirname, 'dist', 'constrain.js')
const read = filename => fs.readFileSync(filename, 'utf8')
function run(core, checkPortRegressions = false) {
    const calls = []
    const context = new Proxy({
        measureText: text => ({width: String(text).length * 6}),
    }, {
        get(target, key) {
            if (key in target) return target[key]
            return (...args) => calls.push([key, ...args])
        },
    })
    class Canvas {
        id = 'figure'
        style = {}
        getContext() { return context }
        addEventListener() {}
        getBoundingClientRect() { return {width: 300, height: 200, left: 0, top: 0} }
    }
    const canvas = new Canvas()
    const retries = new Map()
    let nextTimer = 0
    const sandbox = vm.createContext({
        console,
        HTMLCanvasElement: Canvas,
        document: {readyState: 'complete', getElementById: name => name === canvas.id ? canvas : null},
        setTimeout(callback) { retries.set(++nextTimer, callback); return nextTimer },
        clearTimeout(id) { retries.delete(id) },
        setInterval: () => 0, clearInterval: () => {},
        window: {
            getComputedStyle: () => ({backgroundColor: '#fff'}),
            addEventListener() {},

            innerWidth: 300, visualViewport: {width: 300},
        },
    })
    vm.runInContext(read(path.join(root, 'numeric-1.2.6.js')), sandbox)
    vm.runInContext(read(core), sandbox)
    const publicKeys = Object.keys(sandbox.Constrain).sort()
    vm.runInContext(read(path.join(root, 'constrain-graph.js')), sandbox)
    const results = vm.runInContext(`
        const f = new Constrain.Figure("figure")
        const [first, second] = f.addFrame("first", "second")
        const box = f.square("red").setW(20).at(45, 60)
        f.label("Hello").at(120, 90)
        const end = f.point(85, 105)
        f.line(box.center(), end).setEndArrow("arrow").addLabel("edge")
        f.after(second, f.equal(box.w(), 20))
        const g = f.makeGraph()
        const hasGraph = g instanceof Constrain.Graph
        let x
        f.output(box.x(), value => { x = value })
        f.start()
        f.renderFrame(false)
        const before = [x, Constrain.evaluate(box.y()), Constrain.evaluate(box.w())]
        f.currentFrame = second
        f.renderFrame(false)
        JSON.stringify({
            before,
            after: [x, Constrain.evaluate(box.y()), Constrain.evaluate(box.w())],
            hasGraph, frames: [first.name, second.name],
            gradients: Constrain.evaluate(new Constrain.Times(3, 4), [0], true)
        })
    `, sandbox)
    const navigation = vm.runInContext(`
        const timed = new Constrain.Figure("figure")
        const [start, manual, automatic, last] = timed.addFrame("start", "manual", "automatic", "last")
        manual.setLength(1000)
        automatic.setLength(1000).setAutoAdvance(true)
        last.setLength(1000)
        timed.renderFrame = () => {}
        timed.ready()
        timed.currentFrame = start
        const state = () => [timed.currentFrame.name, timed.currentTime, timed.interval !== undefined]
        const steps = []
        timed.advance(true)
        steps.push(state())
        timed.endCurrentFrame()
        steps.push(state())
        timed.endCurrentFrame()
        timed.advance(true)
        steps.push(state())
        timed.rewind(true)
        steps.push(state())
        timed.rewind(true)
        steps.push(state())
        timed.advance(true)
        timed.advance(true)
        steps.push(state())
        timed.rewind()
        steps.push(state())
        timed.start()
        timed.stop()
        timed.start(last)
        timed.ready()
        steps.push(state())
        timed.start()
        steps.push(state())
        JSON.stringify(steps)
    `, sandbox)
    assert.deepEqual(JSON.parse(navigation), [
        ['manual', 0, true],
        ['automatic', 0, true],
        ['last', 0, true],
        ['automatic', 1, false],
        ['start', 1, false],
        ['last', 0, true],
        ['automatic', 0, true],
        ['last', 1, false],
        ['start', 0, false],
    ])
    vm.runInContext(`
        const incremental = new Constrain.Figure("figure")
        const a = new Constrain.Variable(incremental, "first")
        const b = new Constrain.Variable(incremental, "second")
        incremental.costEqual(1, incremental.times(a, a), 4)
        incremental.costEqual(1, incremental.times(b, b), 9)
        incremental.output(a, () => {})
        incremental.output(b, () => {})
        incremental.registerCallback(new Constrain.SolverCallback("yield immediately", () => true))
        incremental.start()
    `, sandbox)
    assert.equal(vm.runInContext('a.renderValue !== undefined && b.renderValue !== undefined', sandbox), true)
    assert.equal(retries.size, 1)
    vm.runInContext('incremental.renderFrame(false)', sandbox)
    assert.equal(retries.size, 1)
    vm.runInContext('incremental.stopTimer()', sandbox)
    assert.equal(retries.size, 0)
    if (checkPortRegressions) {
        const solution = vm.runInContext(`
            Constrain.uncmin(Constrain.UNCMIN_BFGS, ([x], doGrad) => {
                const loss = (x - 3) ** 2
                return doGrad ? [loss, undefined] : loss
            }, [0]).solution[0]
        `, sandbox)
        assert.ok(Math.abs(solution - 3) < 1e-6)
        const labelHeight = vm.runInContext('Constrain.evaluate(f.label("Scaled", "14px").h())', sandbox)
        assert.equal(labelHeight, 14)
    }
    return {publicKeys, results: JSON.parse(results), calls: JSON.parse(JSON.stringify(calls))}
}
const oldRun = run(original)
const typedRun = run(compiled, true)
assert.deepEqual(typedRun.publicKeys, oldRun.publicKeys)
assert.deepEqual(typedRun.results, oldRun.results)
assert.deepEqual(typedRun.calls, oldRun.calls)
assert.deepEqual(typedRun.results.before, [45, 60, 20])
console.log('Browser globals, solver results, canvas drawing calls, frame filters, and graph loading match.')
