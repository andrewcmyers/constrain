"use strict"

// Connect Constrain figures to the navigation hooks in the bundled Reveal.js.
namespace ConstrainReveal {

export interface Options {
    /// Directory containing the bundled reveal.js directory.
    directory?: string
    slideNumber?: boolean | string
    history?: boolean
    controls?: boolean
    progress?: boolean
    center?: boolean
    margin?: number
    width?: number | string
    height?: number | string
    /// Legacy spelling of height, used only when height is omitted.
    heigth?: number | string
}

type Direction = "prev" | "next" | "left" | "right" | "up" | "down"
type NavigationAlias = `navigate${Capitalize<Direction>}`
type Navigate = (options?: {skipFragments?: boolean}) => void

interface Plugin {
    id: string
    init?: (deck: RevealDeck) => void
}

interface Configuration {
    slideNumber: boolean | string
    history: boolean
    controls: boolean
    progress: boolean
    center: boolean
    margin: number
    scrollActivationWidth: number
    width: number | string
    height: number | string
    plugins: Plugin[]
    dependencies: {src: string; callback: () => void}[]
    autoSlideMethod: () => void
    keyboard: Record<number, () => void>
}

interface RevealDeck extends Record<Direction | NavigationAlias, Navigate> {
    on(event: "ready" | "slidechanged", listener: () => void): void
    getCurrentSlide(): HTMLElement | null | undefined
    getIndices(): {h: number; v?: number}
    getConfig(): {rtl: boolean}
    isOverview(): boolean
    isScrollView(): boolean
    isFirstSlide(): boolean
    isLastSlide(): boolean
    slide(horizontal: number, vertical?: number, fragment?: number): void
}

declare const Reveal: RevealDeck & {
    initialize(configuration: Configuration): Promise<unknown>
    registerPlugin(plugin: Plugin | (() => Plugin)): void
}
declare const RevealMarkdown: (() => Plugin) | undefined
declare const RevealNotes: (() => Plugin) | undefined

let initialized = false
let slideFigures: Constrain.Figure[] = []

/// Stop figures that left the slide and start figures that entered it.
function updateSlide(deck: RevealDeck): void {
    const previous = slideFigures
    const slide = deck.getCurrentSlide()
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

function visibleFragmentSteps(slide: HTMLElement | null | undefined): number {
    return new Set(Array.from(slide?.querySelectorAll(".fragment.visible") ?? [], fragment =>
        fragment.getAttribute("data-fragment-index") ?? fragment)).size
}

/// Start a figure at the state already shown by the slide's fragments.
function startFigure(figure: Constrain.Figure, visibleSteps: number): void {
    if (isFragment(figure)) {
        const finalFrame = figure.canvas.classList.contains("visible")
            ? figure.Frames[figure.Frames.length - 1]
            : undefined
        figure.start(finalFrame)
        return
    }
    figure.start(visibleSteps > 0 ? frameAtStep(figure, visibleSteps) : undefined)
}

function frameAtStep(figure: Constrain.Figure, steps: number): Constrain.Frame | undefined {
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

function isFragment(figure: Constrain.Figure): boolean {
    return figure.canvas.classList.contains("fragment")
}

/// Move the eligible figures and report whether a fragment handled navigation.
function moveFigures(deck: RevealDeck, action: "advance" | "rewind"): boolean {
    const previousStep = action === "rewind" ? visibleFragmentSteps(deck.getCurrentSlide()) - 1 : -1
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

// Reveal passes the live deck to plugins. Its browser global holds a copy
// of the API, so install the hooks on both.
const figureNavigation: Plugin = {
    id: "constrain",
    init(deck: RevealDeck): void {
        const directions = [
            ["prev", "navigatePrev"], ["next", "navigateNext"],
            ["left", "navigateLeft"], ["right", "navigateRight"],
            ["up", "navigateUp"], ["down", "navigateDown"],
        ] as const
        for (const [direction, alias] of directions) {
            const navigate = deck[direction].bind(deck)
            const wrapped: Navigate = options => {
                if (!options?.skipFragments && !deck.isOverview() && !deck.isScrollView()) {
                    const rtl = deck.getConfig().rtl
                    const forward = direction === "next" || direction === "down" ||
                        (direction === "left" && rtl) || (direction === "right" && !rtl)
                    if (moveFigures(deck, forward ? "advance" : "rewind")) return
                }
                navigate(options)
            }
            Reveal[direction] = Reveal[alias] = deck[direction] = deck[alias] = wrapped
        }

        deck.on("slidechanged", () => updateSlide(deck))
        deck.on("ready", () => updateSlide(deck))
        let resizePending = false
        window.addEventListener("resize", () => {
            if (resizePending) return
            resizePending = true
            setTimeout(() => {
                resizePending = false
                for (const figure of slideFigures) {
                    if (figure.currentFrame && figure.canvas.offsetWidth > 0 && figure.canvas.offsetHeight > 0) {
                        figure.renderFrame(false)
                    }
                }
            }, 1000/Constrain.Figure_defaults.FRAMERATE)
        })
    },
}

/// Initialize Reveal.js and connect it to the figures on each slide.
export function initialize(options?: string | Options): void {
    if (initialized) return
    initialized = true

    const settings: Options = typeof options === "string" ? {directory: options} : options ?? {}
    const directory = settings.directory || "."
    const pluginPath = directory.replace(/\/$/, "") + "/reveal.js/dist/plugin"
    Reveal.initialize({
        slideNumber: settings.slideNumber ?? false,
        history: settings.history ?? true,
        controls: settings.controls ?? false,
        progress: settings.progress ?? false,
        center: settings.center ?? false,
        margin: settings.margin ?? 0,
        scrollActivationWidth: 0,
        width: settings.width ?? 1024,
        height: settings.height ?? settings.heigth ?? 768,
        plugins: [figureNavigation],
        dependencies: [
            {src: pluginPath + "/markdown.js", callback: () => {
                if (typeof RevealMarkdown !== "undefined") Reveal.registerPlugin(RevealMarkdown)
            }},
            {src: pluginPath + "/notes.js", callback: () => {
                if (typeof RevealNotes !== "undefined") Reveal.registerPlugin(RevealNotes)
            }},
        ],
        autoSlideMethod: () => Reveal.next(),
        keyboard: {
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
}

}
