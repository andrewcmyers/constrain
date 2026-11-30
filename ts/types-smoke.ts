export {}

const figure = new Constrain.Figure('demo')
const frame: Constrain.Frame = figure.addFrame()
const frames: Constrain.Frame[] = figure.addFrame('from', 'to')
const shape: Constrain.Rectangle = figure.rectangle('white').setW(40).at(30, 50)
const where: [number, number] = Constrain.evaluate(figure.point(10, 20))
const variable = figure.variable('x', 10)
const observed: Promise<number> = figure.output(variable)
const [value, gradient]: [number, number[]] = Constrain.evaluate(variable, [10], true)
const text: Constrain.TextItem = figure.bold('hello')
figure.align('left', 'top', shape, figure.label(text))
figure.after(frame, shape)
figure.setStyle('lineWidth', 2)
const width: number = figure.getStyle('lineWidth')
// @ts-expect-error Unknown alignment
figure.align('up', 'top', shape)
// @ts-expect-error Invalid style value
figure.setStyle('lineWidth', 'wide')
// @ts-expect-error Expressions do not accept strings
figure.equal(variable, 'twenty')
// @ts-expect-error point expects a pair of coordinates
figure.point(10)

const printButton: Constrain.Button = new Constrain.PDF.PrintButton(figure)
const printJob = new Constrain.PDF.PrintJob(figure)
printJob.addFontFile('font.ttf', 'base64 font data').addFont('font.ttf', 'Family', 'normal', 400)
const saved: Promise<void> = printJob.print()
// @ts-expect-error Font data must be a string
printJob.addFontFile('font.ttf', 42)

figure.setStyle('slideTime', 400)
const numbers = figure.sortingArray([5, 3, 8])
const selected: number = numbers.valueAt(0)
const selectedBox: Constrain.Rectangle = numbers.boxAt(0)
numbers.highlight(2).markSorted(2).insert(2, 0).step({autoAdvance: false})
const words = new Constrain.SortingArray(figure, ['b', 'a'] as const)
const word: 'a' | 'b' = words.valueAt(0)
// @ts-expect-error Sorting values must be strings or numbers
figure.sortingArray([true])
// @ts-expect-error Slide time is in milliseconds
figure.setStyle('slideTime', 'slow')

class NumberTreeStyle extends Constrain.Trees.TreeStyle<number> {
    drawNode(f: Constrain.Figure, value: number | undefined): Constrain.LayoutObject {
        return value === undefined ? f.point() : f.label(String(value))
    }

    glue(f: Constrain.Figure): Constrain.Expr {
        return f.variable('glue')
    }
}

const numericTree = figure.tree(new NumberTreeStyle(), 3, [2, 1, undefined], 4)
const initialTreeView: Constrain.Trees.TreeView<number> = numericTree.view()
const nodeValue: number | undefined = initialTreeView.findNode(2)?.getValue()
const rootPosition: Constrain.Point | null = initialTreeView.rootPosition()
numericTree.addFrame(500).rotateNodeWithParent(2)
figure.setStyle('drawNode', (f, v: string | undefined) => v === undefined ? f.point() : f.label(v))
const namedTree: Constrain.Trees.AnimatedTree<string> = figure.tree(null, 'root', ['branch', 'leaf'])
const edges = new Constrain.Trees.Edges<string>()
edges.addEdges(['root', 'branch'], ['branch', 'leaf'])
// @ts-expect-error This tree contains numbers
initialTreeView.findNode('two')
// @ts-expect-error An edge has two endpoints
edges.addEdges(['root'])

const mathGraphic: Constrain.Graphic = figure.mathJax('a^2 + b^2 = c^2')
const inlineFormula = figure.mathJax('x+y', false)
const formulaSVG: SVGSVGElement = inlineFormula.img.svgSource
// @ts-expect-error The display setting is a boolean
figure.mathJax('x+y', 'inline')

const deckOptions: ConstrainReveal.Options = {directory: '..', width: 960, height: 640, history: false}
ConstrainReveal.initialize(deckOptions)
ConstrainReveal.initialize('..')
// @ts-expect-error The slide height is a number or a CSS size
ConstrainReveal.initialize({height: false})
