const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const documents = []
const rasters = []
let drawSvg

class CanvasContext {
    constructor() {
        this.ctx = {transform: {sx: 2, sy: 2, shx: 0, shy: 0, tx: 4, ty: 6}}
        this.path = []
        this.bitmaps = []
    }

    moveTo(x, y) { this.path.push({type: 'mt', x, y}) }
    lineTo(x, y) { this.path.push({type: 'lt', x, y}) }
    drawImage(...args) { this.bitmaps.push(args) }
}

class MockPDF {
    constructor(options) {
        this.options = options
        this.context2d = new CanvasContext()
        this.internal = {Point: class Point { constructor(x, y) { this.x = x; this.y = y } }}
        this.fonts = []
        this.files = []
        this.svg = drawSvg
        documents.push(this)
    }

    addFont(...font) { this.fonts.push(font) }
    addFileToVFS(...file) { this.files.push(file) }
    setLineDashPattern(pattern) { this.dashes = Array.from(pattern) }
    setPage(page) { this.page = page }
    save(filename) { this.filename = filename }
}

const browser = vm.createContext({
    console,
    jspdf: {jsPDF: MockPDF},
    document: {
        createElement(tag) {
            assert.equal(tag, 'canvas')
            const canvas = {getContext: () => ({drawImage() {}})}
            rasters.push(canvas)
            return canvas
        },
    },
})
for (const filename of ['../numeric-1.2.6.js', 'dist/constrain.js', 'dist/constrain-pdf.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, filename), 'utf8'), browser, {filename})
}
const {PrintJob, PrintButton} = browser.Constrain.PDF

function makeFigure(draw) {
    const screen = {}
    return {
        width: 100, height: 80, scale: 2, ctx: screen, screen,
        renderFrame(animating) {
            assert.equal(animating, false)
            if (this.ctx.printMedia) draw(this.ctx)
            else assert.equal(this.ctx, screen)
        },
    }
}

async function main() {
    assert.ok(PrintButton.prototype instanceof browser.Constrain.Button)

    let finishFirstVector
    drawSvg = function(svg, placement) {
        assert.equal(this.page, 1)
        this.vector = {svg, placement: {...placement}}
        if (svg.id === 'first') {
            return new Promise(resolve => { finishFirstVector = resolve })
        }
        return Promise.resolve()
    }

    const vectorFigure = makeFigure(ctx => {
        ctx.setLineDash([3])
        assert.deepEqual(Array.from(ctx.getLineDash()), [3, 3])
        ctx.path = [{type: 'begin'}]
        ctx.rect(1, 2, 3, 4)
        assert.deepEqual(Array.from(ctx.path, segment => segment.type), ['begin', 'mt', 'lt', 'lt', 'lt', 'lt', 'close'])
        ctx.drawImage({svgSource: {id: 'first'}}, 1, 2, 10, 20)
    })
    const job = new PrintJob(vectorFigure)
    assert.equal(job.addFontFile('font.ttf', 'font data').addFont('font.ttf', 'Custom', 'normal', 400), job)
    const firstPrint = job.print()
    const first = documents[0]
    assert.equal(vectorFigure.ctx, vectorFigure.screen)
    assert.equal(first.filename, undefined)
    assert.deepEqual(Array.from(first.options.format), [200, 160])
    assert.deepEqual(first.dashes, [6])
    assert.deepEqual(first.files, [['font.ttf', 'font data']])
    assert.deepEqual(first.fonts, [['font.ttf', 'Custom', 'normal', 400, undefined]])

    const secondFigure = makeFigure(ctx => ctx.drawImage({svgSource: {id: 'second'}}, 5, 6, 7, 8))
    await new PrintJob(secondFigure).print()
    const second = documents[1]
    assert.equal(second.filename, 'constrain-figure.pdf')
    assert.equal(first.filename, undefined)
    assert.equal(second.vector.svg.id, 'second')
    assert.equal(first.vector.svg.id, 'first')
    assert.deepEqual(first.vector.placement, {x: 6, y: 10, width: 20, height: 40})
    finishFirstVector()
    await firstPrint
    assert.equal(first.filename, 'constrain-figure.pdf')

    drawSvg = undefined
    const image = {svgSource: {}, complete: true, naturalWidth: 10}
    const photo = {}
    const rasterFigure = makeFigure(ctx => {
        ctx.drawImage(photo, 1, 2)
        ctx.drawImage(image, 1, 2, 10, 5)
        ctx.drawImage(image, 1, 2, 10, 10)
        ctx.drawImage(image, 1, 2, 10, 5)
    })
    await new PrintJob(rasterFigure).print()
    const raster = documents[2]
    assert.equal(rasters.length, 2)
    assert.deepEqual(rasters.map(canvas => [canvas.width, canvas.height]), [[80, 40], [80, 80]])
    assert.deepEqual(raster.context2d.bitmaps.map(([input]) => input), [photo, rasters[0], rasters[1], rasters[1]])

    const failingFigure = makeFigure(() => { throw new Error('render failed') })
    await assert.rejects(new PrintJob(failingFigure).print(), /render failed/)
    assert.equal(failingFigure.ctx, failingFigure.screen)
    assert.equal(documents[3].filename, undefined)
    console.log('PDF font registration, vector and bitmap exports, and canvas restoration passed.')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
