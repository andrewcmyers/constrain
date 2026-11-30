"use strict"

// Figures can advance alongside Reveal fragments or occupy a fragment of their own.
var ConstrainReveal = function() {

    let initialized = false
    let slideFigures = []

    /// Stop figures that left the slide and start figures that entered it.
    function updateSlide() {
        const previous = slideFigures
        const slide = Reveal.getCurrentSlide()
        slideFigures = slide
            ? Array.from(slide.querySelectorAll("canvas")).flatMap(canvas => Constrain.Figures.filter(f => f.canvas === canvas))
            : []

        for (const figure of previous) {
            if (!slideFigures.includes(figure)) {
                figure.endCurrentFrame()
                figure.stopTimer()
            }
        }
        const visibleSteps = visibleFragmentSteps(slide)
        for (const figure of slideFigures) {
            if (!previous.includes(figure)) startFigure(figure, visibleSteps)
        }
    }

    function visibleFragmentSteps(slide) {
            return new Set(Array.from(slide?.querySelectorAll(".fragment.visible") ?? [], fragment =>
            fragment.getAttribute("data-fragment-index") ?? fragment)).size
    }

    /// Start a figure at the state already shown by the slide's fragments.
    function startFigure(figure, visibleSteps) {
        if (isFragment(figure)) {
            const finalFrame = figure.canvas.classList.contains("visible")
                ? figure.Frames[figure.Frames.length - 1]
                : undefined
            figure.start(finalFrame)
            return
        }
        figure.start(visibleSteps > 0 ? frameAtStep(figure, visibleSteps) : undefined)
    }

    function frameAtStep(figure, steps) {
        let frame = figure.Frames[0]
        for (const next of figure.Frames.slice(1)) {
            if (!next.autoAdvance || frame.length <= 0) {
                if (steps === 0) break
                steps--
            }
            frame = next
        }
        return frame
    }

    function isFragment(figure) {
        return figure.canvas.classList.contains("fragment")
    }

    /// Move the eligible figures and report whether a fragment handled navigation.
    function moveFigures(action) {
        const previousStep = action === "rewind" ? visibleFragmentSteps(Reveal.getCurrentSlide()) - 1 : -1
        const eligible = slideFigures.filter(figure => {
            if (!figure.currentFrame) return false
            if (isFragment(figure) && !figure.canvas.classList.contains("current-fragment")) return false
            if (action === "advance") return !figure.isComplete()
            // A slide can have more Reveal steps than a regular figure has frame groups.
            if (!isFragment(figure) && previousStep >= 0 && figure.currentFrame === frameAtStep(figure, previousStep)) {
                return false
            }
            return !figure.isReset()
        })
        // One Reveal step includes any frames that play automatically.
        const fragments = eligible.filter(isFragment)
        if (fragments.length === 0) {
            for (const figure of eligible) figure[action](true)
            return false
        }

        let moved = false
        for (const figure of fragments) {
            if (figure[action](true)) moved = true
        }
        return moved
    }

    /// Initialize the bundled Reveal.js and connect it to the figures on each slide.
    function initialize(options) {
        if (initialized) return

        const settings = typeof options === "string" ? {directory: options} : options ?? {}
        const directory = settings.directory || "."
        const pluginPath = directory.replace(/\/$/, "") + "/reveal.js/plugin"
        const left = Reveal.navigateLeft.bind(Reveal)
        const right = Reveal.navigateRight.bind(Reveal)

        // The bundled Reveal calls its internal left-navigation function for these keys.
        function rewindFromKeyboard(event) {
            if (event.ctrlKey || event.metaKey) {
                Reveal.slide(0)
            } else if (Reveal.isOverview()) {
                left()
            } else if (Reveal.getConfig().navigationMode === "linear") {
                Reveal.navigatePrev()
            } else {
                Reveal.left()
            }
        }

        Reveal.initialize({
            slideNumber: settings.slideNumber ?? false,
            history: settings.history ?? true,
            controls: settings.controls ?? false,
            progress: settings.progress ?? false,
            center: settings.center ?? false,
            margin: settings.margin ?? 0,
            width: settings.width ?? 1024,
            height: settings.height ?? settings.heigth ?? 768,
            dependencies: [
                {src: pluginPath + "/markdown/marked.js"},
                {src: pluginPath + "/markdown/markdown.js"},
                {src: pluginPath + "/notes/notes.js", async: true},
            ],
            keyboard: {
                37: rewindFromKeyboard,
                72: rewindFromKeyboard,
                // N and P jump by whole slides.
                78: () => {
                    if (Reveal.isLastSlide()) return
                    const {h, v} = Reveal.getIndices()
                    Reveal.slide(h + 1, v, 0)
                },
                80: () => {
                    if (Reveal.isFirstSlide()) return
                    const {h, v} = Reveal.getIndices()
                    Reveal.slide(h - 1, v, 0)
                },
            },
        })

        const next = Reveal.navigateNext.bind(Reveal)
        const previous = Reveal.navigatePrev.bind(Reveal)
        Reveal.navigateNext = Reveal.navigateRight = Reveal.next = () => {
            if (!moveFigures("advance")) next()
        }
        Reveal.navigatePrev = Reveal.navigateLeft = Reveal.prev = () => {
            if (!moveFigures("rewind")) previous()
        }

        Reveal.right = () => {
            if (!moveFigures("advance")) right()
        }
        Reveal.left = () => {
            if (!moveFigures("rewind")) left()
        }

        Reveal.addEventListener("slidechanged", updateSlide)
        Reveal.addEventListener("ready", updateSlide)
        updateSlide()
        Constrain.autoResize()
        initialized = true
    }

    return {initialize}
}()
