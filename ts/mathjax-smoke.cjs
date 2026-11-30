const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const root = path.resolve(__dirname, '..')
const drew = []
const calls = []
const svg = {
    width: {baseVal: {unitType: 4, valueInSpecifiedUnits: 4}},
    height: {baseVal: {unitType: 3, valueInSpecifiedUnits: 2}},
}
let output = svg
const svgText = '<svg xmlns="http://www.w3.org/2000/svg"><text>π</text></svg>'
const ctx = new Proxy({
    printMedia: false,
    drawImage: (...args) => drew.push(args),
}, {
    get(target, key) { return target[key] ?? (() => {}) },
})

class Canvas {
    id = 'math'
    style = {}
    getContext() { return ctx }
    addEventListener() {}
    getBoundingClientRect() { return {width: 100, height: 80} }
}

class Image {
    complete = false
    naturalWidth = 0
    addEventListener(event, callback, options) {
        assert.equal(event, 'load')
        assert.equal(options.once, true)
        this.loaded = callback
    }
}

const browser = vm.createContext({
    assert, console, svg, svgText, HTMLCanvasElement: Canvas,
    SVGLength: {SVG_LENGTHTYPE_EMS: 3, SVG_LENGTHTYPE_EXS: 4},
    XMLSerializer: class { serializeToString(element) { assert.equal(element, svg); return svgText } },
    MathJax: {
        texReset() { calls.push('reset') },
        tex2svg(formula, {display}) {
            calls.push([formula, display])
            return {querySelector: name => {
                assert.equal(name, 'svg')
                return output
            }}
        },
    },
    document: {
        readyState: 'complete',
        createElement(tag) { assert.equal(tag, 'img'); return new Image() },
    },
    window: {
        getComputedStyle: () => ({backgroundColor: 'white'}),
        innerWidth: 100, visualViewport: {width: 100},
    },
    setTimeout: () => 0, setInterval: () => 0, clearInterval() {},
})
for (const filename of [
    path.join(root, 'numeric-1.2.6.js'),
    path.join(__dirname, 'dist/constrain.js'),
    path.join(__dirname, 'dist/constrain-mathjax.js'),
]) {
    vm.runInContext(fs.readFileSync(filename, 'utf8'), browser, {filename})
}

vm.runInContext(`
    const figure = new Constrain.Figure(new HTMLCanvasElement())
    figure.setFontSize("20px")
    const inline = figure.mathJax("a + b", false).at(30, 40)
    const display = figure.mathJax("c").at(75, 40)
    assert.equal(inline.svg, svg)
    assert.equal(inline.img.svgSource, svg)
    assert.equal(decodeURIComponent(inline.img.src.split(",")[1]), svgText)

    figure.start()
    assert.ok(Math.abs(Constrain.evaluate(inline.w()) - 40) < 0.001)
    assert.ok(Math.abs(Constrain.evaluate(inline.h()) - 40) < 0.001)
`, browser)
assert.deepEqual(calls, ['reset', ['a + b', false], 'reset', ['c', true]])
assert.deepEqual(drew, [])

ctx.printMedia = true
vm.runInContext('inline.render()', browser)
assert.equal(drew[0][0].svgSource, svg)
ctx.printMedia = false
drew.length = 0

vm.runInContext(`
    let redraws = 0
    figure.delayedRender = () => { redraws++ }
    Object.assign(inline.img, {complete: true, naturalWidth: 32})
    inline.img.loaded()
    assert.equal(redraws, 1)
    figure.renderFrame(false)
`, browser)
assert.equal(drew.length, 1)
assert.equal(drew[0][0].svgSource, svg)
assert.ok(drew[0].slice(1).every((value, i) => Math.abs(value - [10, 20, 40, 40][i]) < 0.001))

output = null
vm.runInContext(`
    const graphicCount = figure.Graphics.length
    assert.throws(() => figure.mathJax("bad output"), /MathJax did not return SVG output/)
    assert.equal(figure.Graphics.length, graphicCount)
`, browser)
console.log('MathJax display mode, CSS sizing, image loading, and PDF SVG handoff passed.')
