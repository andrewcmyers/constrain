const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const root = path.resolve(__dirname, '..')
const legacyCore = path.join(root, 'constrain.js')
const legacyTrees = path.join(root, 'constrain-trees.js')
const typedCore = path.join(__dirname, 'dist/constrain.js')
const typedTrees = path.join(__dirname, 'dist/constrain-trees.js')

function setup(core, extension) {
    const labels = []
    const context = new Proxy({
        printMedia: false,
        measureText: text => ({width: String(text).length * 7}),
        fillText: text => labels.push(String(text)),
    }, {
        get(target, name) { return target[name] ?? (() => {}) },
    })
    class Canvas {
        id = 'case_LL_LR'
        style = {}
        getContext() { return context }
        addEventListener() {}
        getBoundingClientRect() { return {width: 500, height: 180, left: 0, top: 0} }
    }
    const canvas = new Canvas()
    const objects = {'case_LL_LR': canvas, code: {}, constrain_code: {}}
    const browser = vm.createContext({
        assert,
        console: {log() {}, error() {}},
        HTMLCanvasElement: Canvas,
        document: {
            readyState: 'complete',
            getElementById: id => objects[id],
            getElementsByTagName: tag => tag === 'canvas' ? [canvas] : [],
            addEventListener() {},
        },
        window: {
            getComputedStyle: () => ({backgroundColor: 'white'}),
            innerWidth: 500, visualViewport: {width: 500},
        },
        setTimeout: () => 0, setInterval: () => 0, clearInterval() {},
    })
    for (const filename of [path.join(root, 'numeric-1.2.6.js'), core, extension]) {
        vm.runInContext(fs.readFileSync(filename, 'utf8'), browser, {filename})
    }
    return {browser, labels}
}

function runExample(core, extension) {
    const {browser, labels} = setup(core, extension)
    const factory = browser.Constrain.Figure.prototype.tree
    const trees = []
    browser.Constrain.Figure.prototype.tree = function (...args) {
        const tree = factory.apply(this, args)
        trees.push(tree)
        return tree
    }

    const file = path.join(root, 'examples/ll_lr.html')
    for (const [, script] of fs.readFileSync(file, 'utf8').matchAll(/<script(?:\s+id=constrain_code)?>([\s\S]*?)<\/script>/g)) {
        vm.runInContext(script, browser, {filename: file, timeout: 5000})
    }

    assert.equal(trees.length, 2)
    const figure = trees[0].figure
    const frames = Array.from(figure.Frames, frame => {
        labels.length = 0
        figure.currentFrame = frame
        figure.renderFrame(false)
        assert.ok(labels.includes('LL case') && labels.includes('LR case'))
        return {
            length: frame.length,
            roots: trees.map(tree => tree.getFrameRoot(frame).getValue()),
            edges: trees.map(tree => Array.from(tree.getFrameEdges(frame),
                ([parent, child]) => [parent.getValue(), child.getValue()])),
        }
    })
    assert.deepEqual(frames.map(frame => frame.roots), [['z', 'z'], ['y', 'z'], ['y', 'z'], ['y', 'y']])
    return frames
}

assert.deepEqual(runExample(typedCore, typedTrees), runExample(legacyCore, legacyTrees))

function checkTreeEdits(core, extension) {
    const {browser} = setup(core, extension)
    vm.runInContext(`
        const edges = new Constrain.Trees.Edges()
        edges.addEdge("root", "a", 0).addEdge("root", "b", 1)
        edges.addEdges(["root", "c"], ["a", "leaf"])
        assert.equal(edges.getOutgoing("root").join(","), "a,b,c")
        edges.insertAfter("root", "extra", "root", "a")
        assert.equal(edges.getOutgoing("root").join(","), "a,extra,b,c")
        edges.replaceEdge("root", "new", "root", "extra")
        assert.equal(edges.getOutgoing("root").join(","), "a,new,b,c")
        assert.equal(edges.getParentNode("leaf"), "a")

        const figure = new Constrain.Figure("case_LL_LR")
        const initial = figure.addFrame("initial")
        class Style extends Constrain.Trees.TreeStyle {
            drawNode(f, value) { return value === undefined ? f.point() : f.label(value) }
            glue(f) {
                assert.equal(f, figure)
                return f.variable("tree glue")
            }
        }
        const tree = new Constrain.Trees.AnimatedTree(figure, new Style(), "root", ["left", "leaf"], "right")
        assert.equal(tree.view().frame, initial)
        const root = tree.getFrameRoot(initial)
        assert.equal(tree.view().rootPosition(), root.positions.get(initial))
        const cold = new Constrain.Trees.Edges()
        const right = tree.view().findNode("right")
        cold.addEdge(root, right)
        assert.equal(root.findNode(cold, "right"), right)
        assert.equal(tree.view(figure.addFrame("hold")).rootPosition(), root.positions.get(initial))

        const before = tree.constraints.get(initial).length
        tree.addConstraints(initial, figure.equal(1, 1))
        assert.equal(tree.constraints.get(initial).length, before + 1)

        const added = tree.addFrame(100, "add")
        added.addLeaf("added", "root", 2)
        assert.equal(added.getEdges().getChildren(root).map(node => node.getValue()).join(","), "left,right,added")
        assert.equal(tree.view(initial).findNode("added"), null)

        const replaced = tree.addFrame(100, "replace")
        replaced.replaceLeaf("added", "new")
        assert.equal(replaced.findNode("added"), null)
        assert.equal(replaced.findNode("new").getValue(), "new")

        const spliced = tree.addFrame(100, "splice")
        spliced.spliceNode("left")
        assert.equal(spliced.findNode("left"), null)
        assert.equal(spliced.getEdges().getChildren(root).map(node => node.getValue()).join(","), "leaf,right,new")

        const removed = tree.addFrame(100, "remove")
        removed.removeLeaf("new")
        assert.equal(removed.findNode("new"), null)
        const swapped = tree.addFrame(100, "swap")
        swapped.swapNodeWithParent("leaf")
        assert.equal(tree.getFrameRoot(swapped.frame).getValue(), "leaf")
        const rootSwap = tree.addFrame(100, "root has no parent")
        rootSwap.swapNodeWithParent("leaf")
        assert.equal(tree.getFrameRoot(rootSwap.frame).getValue(), "leaf")
        assert.equal(rootSwap.getEdges().getParentNode(rootSwap.findNode("root")).getValue(), "leaf")

        figure.currentFrame = figure.addFrame("late tree")
        const lateTree = figure.tree(new Style(), "late root", "late child")
        assert.equal(lateTree.view().frame, figure.currentFrame)
        assert.equal(lateTree.view().findNode("late child").getValue(), "late child")
        assert.throws(() => lateTree.getFrameEdges(initial), /No tree configuration/)
    `, browser, {timeout: 5000})
}

checkTreeEdits(legacyCore, legacyTrees)
checkTreeEdits(typedCore, typedTrees)
console.log('AVL example matches the original. Tree frames, ordered edges, and edits passed in both builds.')
