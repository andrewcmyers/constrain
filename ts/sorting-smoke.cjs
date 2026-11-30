const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const root = path.resolve(__dirname, '..')
const original = path.join(root, 'constrain-sorting.js')
const compiled = path.join(__dirname, 'dist/constrain-sorting.js')

function setup(core, sorting, values = []) {
    const labels = []
    const context = new Proxy({
        printMedia: false,
        measureText: text => ({width: String(text).length * 9}),
        fillText: text => labels.push(String(text)),
    }, {
        get(target, key) { return target[key] ?? (() => {}) },
    })
    class Canvas {
        id = 'sort_canvas'
        style = {}
        getContext() { return context }
        addEventListener() {}
        getBoundingClientRect() { return {width: 700, height: 150, left: 0, top: 0} }
    }
    const canvas = new Canvas()
    const elements = {
        sort_canvas: canvas,
        data: {value: values.join(','), addEventListener() {}},
        sortBtn: {addEventListener() {}},
    }
    const browser = vm.createContext({
        assert,
        console: {log() {}, error() {}},
        HTMLCanvasElement: Canvas,
        document: {getElementById: id => elements[id], readyState: 'complete'},
        window: {
            getComputedStyle: () => ({backgroundColor: 'white'}),
            innerWidth: 700, visualViewport: {width: 700},
        },
        setTimeout: () => 0, setInterval: () => 0, clearInterval() {},
        alert: message => assert.fail(message),
    })
    for (const filename of [path.join(root, 'numeric-1.2.6.js'), core, sorting]) {
        vm.runInContext(fs.readFileSync(filename, 'utf8'), browser, {filename})
    }
    return {browser, labels}
}

function runExample(filename, values, core, sorting) {
    const {browser, labels} = setup(core, sorting, values)
    const factory = browser.Constrain.Figure.prototype.sortingArray
    let row
    browser.Constrain.Figure.prototype.sortingArray = function (data) {
        row = factory.call(this, data)
        return row
    }

    const file = path.join(root, 'examples', filename)
    const html = fs.readFileSync(file, 'utf8')
    for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
        vm.runInContext(script, browser, {filename: file, timeout: 5000})
    }

    assert.ok(row instanceof browser.Constrain.SortingArray)
    const result = Array.from({length: row.length}, (_, slot) => row.valueAt(slot))
    const figure = row.figure
    const firstLabels = [...new Set(labels)].sort()
    labels.length = 0
    figure.currentFrame = figure.Frames.at(-1)
    figure.renderFrame(false)
    const lastLabels = [...new Set(labels)].sort()
    assert.deepEqual(result, [...values].sort((a, b) => a - b))
    assert.deepEqual(firstLabels, lastLabels)
    assert.deepEqual(lastLabels, [...new Set(values.map(String))].sort())
    const centers = result.map((_, slot) => browser.Constrain.evaluate(row.boxAt(slot).x()))
    for (let slot = 1; slot < centers.length; slot++) {
        assert.ok(centers[slot - 1] < centers[slot], 'boxes are rendered in slot order')
    }
    return {
        result,
        frames: Array.from(figure.Frames, frame => [frame.length, frame.autoAdvance]),
    }
}

const originalCore = path.join(root, 'constrain.js')
const compiledCore = path.join(__dirname, 'dist/constrain.js')
for (const filename of ['sort.html', 'quicksort.html']) {
    for (const values of [[5, 3, 8, 1, 9, 2, 7, 4], [3, 3, -1, 1, 3, -1]]) {
        assert.deepEqual(
            runExample(filename, values, compiledCore, compiled),
            runExample(filename, values, originalCore, original),
        )
    }
}

const {browser} = setup(compiledCore, compiled)
vm.runInContext(`
    const figure = new Constrain.Figure("sort_canvas")
    const initial = figure.addFrame("initial")
    const source = ["c", "a", "b"]
    const row = new Constrain.SortingArray(figure, source)
    assert.equal(row.posConstraints[0].frame, initial)
    const originalBox = row.boxAt(0)
    row.insert(0, 2).swap(0, 1)
    assert.equal(row.boxAt(2), originalBox)
    assert.equal(row.valueAt(0), "b")
    assert.equal(row.valueAt(1), "a")
    assert.equal(row.valueAt(2), "c")
    assert.equal(source.join(","), "c,a,b")
`, browser)

console.log('Insertion sort and quicksort match the original, including frame timing and rendered labels.')
