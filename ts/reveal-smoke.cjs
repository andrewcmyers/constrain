const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const root = path.resolve(__dirname, '..')
const legacy = fs.readFileSync(path.join(root, 'constrain-reveal.js'), 'utf8')
const typed = fs.readFileSync(path.join(__dirname, 'dist/constrain-reveal.js'), 'utf8')

function setup(source) {
    const listeners = new Map()
    const state = {slide: undefined, index: 1, forwards: 0, backwards: 0, init: 0, jumps: [], rtl: false, registeredPlugins: [], options: undefined}
    const pending = []
    let resize
    const liveDeck = {
        on(event, callback) {
            if (!listeners.has(event)) listeners.set(event, [])
            listeners.get(event).push(callback)
        },
        getCurrentSlide: () => state.slide,
        getIndices: () => ({h: state.index, v: 2}),
        getConfig: () => ({rtl: state.rtl}),
        isOverview: () => false,
        isScrollView: () => false,
        isFirstSlide: () => state.index === 0,
        isLastSlide: () => state.index === 2,
        slide: (...indices) => state.jumps.push(indices),
        next(options) { assert.equal(this, liveDeck); state.forwards++; state.options = options },
        prev(options) { assert.equal(this, liveDeck); state.backwards++; state.options = options },
    }
    liveDeck.down = liveDeck.right = liveDeck.next
    liveDeck.up = liveDeck.left = liveDeck.prev
    const Reveal = {
        ...liveDeck,
        initialize(config) {
            state.init++
            state.config = config
            for (const dependency of config.dependencies) dependency.callback()
            for (const plugin of config.plugins) plugin.init(liveDeck)
        },
        registerPlugin(plugin) { state.registeredPlugins.push(plugin().id) },
    }

    function figure(...classes) {
        const tokens = new Set(classes)
        const Frames = Array.from({length: 3}, (_, index) => ({index, length: 0, autoAdvance: false}))
        return {
            Frames,
            canvas: {classList: {contains: value => tokens.has(value)}, getAttribute: () => '1', offsetWidth: 300, offsetHeight: 200},
            draws: 0,
            renderFrame(animating) { assert.equal(animating, false); this.draws++ },
            tokens,
            currentFrame: undefined,
            starts: 0, ends: 0, stops: 0,
            start(settledFrame) {
                this.starts++
                this.settled = settledFrame !== undefined
                this.currentFrame = {...(settledFrame ?? this.Frames[0])}
            },
            endCurrentFrame() { this.ends++ },
            stopTimer() { this.stops++ },
            isComplete() { return this.currentFrame.index === 2 },
            isReset() { return this.currentFrame.index === 0 },
            advance(groupAutomaticFrames) {
                assert.equal(groupAutomaticFrames, true)
                this.currentFrame.index++
                return true
            },
            rewind(groupAutomaticFrames) {
                assert.equal(groupAutomaticFrames, true)
                this.currentFrame.index--
                return true
            },
        }
    }

    const regular = figure(), fragment = figure('fragment'), second = figure()
    function slide(...figures) {
        const visibleFragments = []
        return {
            visibleFragments,
            querySelectorAll: selector => selector === 'canvas'
                ? figures.map(figure => figure.canvas)
                : visibleFragments,
        }
    }
    const firstSlide = slide(regular, fragment)
    const secondSlide = slide(second)
    const browser = vm.createContext({
        console: {log() {}}, Reveal,
        RevealMarkdown: () => ({id: 'markdown'}), RevealNotes: () => ({id: 'notes'}),
        Constrain: {Figures: [regular, fragment, second], Figure_defaults: {FRAMERATE: 60}},
        window: {addEventListener(event, callback) { assert.equal(event, 'resize'); resize = callback }},
        setTimeout(callback) { pending.push(callback) },
    })
    vm.runInContext(source, browser)
    return {
        Reveal, liveDeck, state, regular, fragment, second, firstSlide, secondSlide, browser,
        emit(event) { for (const listener of listeners.get(event) ?? []) listener({type: event}) },
        initialize: browser.ConstrainReveal.initialize,
        resize() { resize() },
        flushRender() { for (const draw of pending.splice(0)) draw() },
    }
}

function forwardFlow(source) {
    const {Reveal, state, regular, fragment, firstSlide, emit, initialize} = setup(source)
    initialize('..')
    state.slide = firstSlide
    emit('ready')
    Reveal.navigateNext()
    assert.equal(regular.currentFrame.index, 1)
    assert.equal(fragment.currentFrame.index, 0)
    fragment.tokens.add('current-fragment')
    Reveal.navigateNext()
    Reveal.navigateRight()
    assert.equal(regular.currentFrame.index, 1)
    assert.equal(fragment.currentFrame.index, 2)
    Reveal.navigateNext()
    return [regular.currentFrame.index, fragment.currentFrame.index, state.forwards]
}
assert.deepEqual(forwardFlow(typed), forwardFlow(legacy))

function checkNavigation(source) {
    const deck = setup(source)
    const {Reveal, liveDeck, state, regular, fragment, second, firstSlide, secondSlide, emit, initialize, browser} = deck
    initialize({directory: '../assets/', width: 960, height: 600, history: false, controls: true})
    assert.equal(state.config.dependencies[0].src, '../assets/reveal.js/dist/plugin/markdown.js')
    assert.deepEqual(state.registeredPlugins, ['markdown', 'notes'])
    assert.equal(liveDeck.left, Reveal.left)
    assert.equal(liveDeck.left, liveDeck.navigateLeft)
    assert.equal(state.config.width, 960)
    assert.equal(state.config.height, 600)
    assert.equal(state.config.history, false)
    assert.equal(state.config.controls, true)
    assert.equal(Object.hasOwn(browser, 'canvases'), false)

    state.slide = firstSlide
    emit('slidechanged')
    emit('ready')
    initialize()
    assert.equal(regular.starts, 1)
    assert.equal(fragment.starts, 1)
    assert.equal(state.init, 1)
    assert.equal(state.config.scrollActivationWidth, 0)

    Reveal.next()
    assert.equal(regular.currentFrame.index, 1)
    fragment.tokens.add('current-fragment')
    liveDeck.right()
    assert.equal(fragment.currentFrame.index, 1)
    assert.equal(state.forwards, 1)
    liveDeck.left()
    assert.equal(fragment.currentFrame.index, 0)
    assert.equal(regular.currentFrame.index, 1)
    assert.equal(state.backwards, 0)
    Reveal.prev()
    assert.equal(regular.currentFrame.index, 0)
    assert.equal(state.backwards, 1)

    state.config.keyboard[78]()
    state.config.keyboard[80]()
    assert.deepEqual(state.jumps, [[2, 2, 0], [0, 2, 0]])

    fragment.tokens.delete('current-fragment')
    state.rtl = true
    liveDeck.left({skipFragments: true})
    assert.equal(state.options.skipFragments, true)
    assert.equal(regular.currentFrame.index, 0)
    liveDeck.left()
    assert.equal(regular.currentFrame.index, 1)
    state.config.autoSlideMethod()
    assert.equal(regular.currentFrame.index, 2)

    state.slide = secondSlide
    emit('slidechanged')
    assert.equal(regular.ends, 1)
    assert.equal(regular.stops, 1)
    assert.equal(fragment.ends, 1)
    assert.equal(second.starts, 1)

    deck.resize()
    deck.resize()
    deck.flushRender()
    assert.equal(second.draws, 1)
    assert.equal(regular.draws, 0)
    second.canvas.offsetWidth = 0
    deck.resize()
    deck.flushRender()
    assert.equal(second.draws, 1)
}

function checkReturnToSlide(source) {
    const {Reveal, state, regular, fragment, firstSlide, secondSlide, emit, initialize} = setup(source)
    regular.Frames[1].length = 1000
    regular.Frames[2].autoAdvance = true
    regular.Frames.push({index: 3, length: 0, autoAdvance: false})
    initialize()
    state.slide = firstSlide
    emit('ready')
    assert.equal(regular.currentFrame.index, 0)

    state.slide = secondSlide
    emit('slidechanged')
    // Two visible elements share one Reveal step.
    firstSlide.visibleFragments.push({getAttribute: () => '0'}, {getAttribute: () => '0'})
    state.slide = firstSlide
    emit('slidechanged')
    assert.equal(regular.currentFrame.index, 2)
    assert.equal(regular.settled, true)
    assert.equal(fragment.currentFrame.index, 0)

    state.slide = secondSlide
    emit('slidechanged')
    firstSlide.visibleFragments.push(fragment.canvas)
    fragment.tokens.add('visible')
    state.slide = firstSlide
    emit('slidechanged')
    assert.equal(regular.currentFrame.index, 3)
    assert.equal(fragment.currentFrame.index, 2)
    assert.equal(fragment.settled, true)

    firstSlide.visibleFragments.push({getAttribute: () => '2'}, {getAttribute: () => '3'})
    regular.currentFrame = regular.Frames[3]
    Reveal.prev()
    assert.equal(regular.currentFrame.index, 3)
    assert.equal(state.backwards, 1)

    state.slide = secondSlide
    emit('slidechanged')
    firstSlide.visibleFragments.length = 0
    fragment.tokens.delete('visible')
    state.slide = firstSlide
    emit('slidechanged')
    assert.equal(regular.currentFrame.index, 0)
    assert.equal(regular.settled, false)
}

checkNavigation(legacy)
checkNavigation(typed)
checkReturnToSlide(legacy)
checkReturnToSlide(typed)
console.log('Reveal navigation, fragment handling, initialization options, and slide changes passed in both builds.')
