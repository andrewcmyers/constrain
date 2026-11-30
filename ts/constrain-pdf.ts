"use strict"

// PDF printing for Constrain. Load the core and the jsPDF browser bundle first.
namespace Constrain.PDF {

export type FontWeight = number | string

type Font = [filename: string, family: string, variant: string, weight?: FontWeight, encoding?: string]
type FontFile = [filename: string, data: string]
type DeferredDrawing = () => Promise<unknown>
type SVGImage = HTMLImageElement & {svgSource?: SVGElement; rasterized?: HTMLCanvasElement}
type DrawImageArguments =
    | [image: CanvasImageSource, x: number, y: number]
    | [image: CanvasImageSource, x: number, y: number, width: number, height: number]
    | [image: CanvasImageSource, sx: number, sy: number, sw: number, sh: number,
        dx: number, dy: number, dw: number, dh: number]

interface PDFPoint {
    x: number
    y: number
}

interface PDFPathSegment {
    type: string
    x?: number
    y?: number
}

// jsPDF's canvas adapter exposes these internals in the version used by the examples.
type PDFContext = Figure["ctx"] & {
    ctx: {
        lineDash?: number[]
        lastPoint: PDFPoint
        transform: {sx: number; sy: number; shx: number; shy: number; tx: number; ty: number}
    }
    path: PDFPathSegment[]
}

interface PDFDocument {
    context2d: PDFContext
    internal: {Point: new (x: number, y: number) => PDFPoint}
    addFileToVFS(filename: string, data: string): void
    addFont(...font: Font): void
    clip(rule?: CanvasFillRule): void
    setLineDashPattern(pattern: number[]): void
    setPage(page: number): void
    svg?(element: SVGElement, options: {x: number; y: number; width: number; height: number}): Promise<unknown>
    save(filename: string): void
}

declare const jspdf: {
    jsPDF: new (options: {
        orientation: "l" | "p"
        unit: "px"
        format: [width: number, height: number]
        hot_fixes: string[]
    }) => PDFDocument
}

export const colorTable: Record<string, string> = {
    "aliceblue": "#f0f8ff",
    "antiquewhite": "#faebd7",
    "aqua": "#00ffff",
    "aquamarine": "#7fffd4",
    "azure": "#f0ffff",
    "beige": "#f5f5dc",
    "bisque": "#ffe4c4",
    "black": "#000000",
    "blanchedalmond": "#ffebcd",
    "blue": "#0000ff",
    "blueviolet": "#8a2be2",
    "brown": "#a52a2a",
    "burlywood": "#deb887",
    "cadetblue": "#5f9ea0",
    "chartreuse": "#7fff00",
    "chocolate": "#d2691e",
    "coral": "#ff7f50",
    "cornflowerblue": "#6495ed",
    "cornsilk": "#fff8dc",
    "crimson": "#dc143c",
    "cyan": "#00ffff",
    "darkblue": "#00008b",
    "darkcyan": "#008b8b",
    "darkgoldenrod": "#b8860b",
    "darkgray": "#a9a9a9",
    "darkgreen": "#006400",
    "darkkhaki": "#bdb76b",
    "darkmagenta": "#8b008b",
    "darkolivegreen": "#556b2f",
    "darkorange": "#ff8c00",
    "darkorchid": "#9932cc",
    "darkred": "#8b0000",
    "darksalmon": "#e9967a",
    "darkseagreen": "#8fbc8f",
    "darkslateblue": "#483d8b",
    "darkslategray": "#2f4f4f",
    "darkturquoise": "#00ced1",
    "darkviolet": "#9400d3",
    "deeppink": "#ff1493",
    "deepskyblue": "#00bfff",
    "dimgray": "#696969",
    "dodgerblue": "#1e90ff",
    "firebrick": "#b22222",
    "floralwhite": "#fffaf0",
    "forestgreen": "#228b22",
    "fuchsia": "#ff00ff",
    "gainsboro": "#dcdcdc",
    "ghostwhite": "#f8f8ff",
    "gold": "#ffd700",
    "goldenrod": "#daa520",
    "gray": "#808080",
    "green": "#008000",
    "greenyellow": "#adff2f",
    "honeydew": "#f0fff0",
    "hotpink": "#ff69b4",
    "indianred ": "#cd5c5c",
    "indigo": "#4b0082",
    "ivory": "#fffff0",
    "khaki": "#f0e68c",
    "lavender": "#e6e6fa",
    "lavenderblush": "#fff0f5",
    "lawngreen": "#7cfc00",
    "lemonchiffon": "#fffacd",
    "lightblue": "#add8e6",
    "lightcoral": "#f08080",
    "lightcyan": "#e0ffff",
    "lightgoldenrodyellow": "#fafad2",
    "lightgrey": "#d3d3d3",
    "lightgreen": "#90ee90",
    "lightpink": "#ffb6c1",
    "lightsalmon": "#ffa07a",
    "lightseagreen": "#20b2aa",
    "lightskyblue": "#87cefa",
    "lightslategray": "#778899",
    "lightsteelblue": "#b0c4de",
    "lightyellow": "#ffffe0",
    "lime": "#00ff00",
    "limegreen": "#32cd32",
    "linen": "#faf0e6",
    "magenta": "#ff00ff",
    "maroon": "#800000",
    "mediumaquamarine": "#66cdaa",
    "mediumblue": "#0000cd",
    "mediumorchid": "#ba55d3",
    "mediumpurple": "#9370d8",
    "mediumseagreen": "#3cb371",
    "mediumslateblue": "#7b68ee",
    "mediumspringgreen": "#00fa9a",
    "mediumturquoise": "#48d1cc",
    "mediumvioletred": "#c71585",
    "midnightblue": "#191970",
    "mintcream": "#f5fffa",
    "mistyrose": "#ffe4e1",
    "moccasin": "#ffe4b5",
    "navajowhite": "#ffdead",
    "navy": "#000080",
    "oldlace": "#fdf5e6",
    "olive": "#808000",
    "olivedrab": "#6b8e23",
    "orange": "#ffa500",
    "orangered": "#ff4500",
    "orchid": "#da70d6",
    "palegoldenrod": "#eee8aa",
    "palegreen": "#98fb98",
    "paleturquoise": "#afeeee",
    "palevioletred": "#d87093",
    "papayawhip": "#ffefd5",
    "peachpuff": "#ffdab9",
    "peru": "#cd853f",
    "pink": "#ffc0cb",
    "plum": "#dda0dd",
    "powderblue": "#b0e0e6",
    "purple": "#800080",
    "rebeccapurple": "#663399",
    "red": "#ff0000",
    "rosybrown": "#bc8f8f",
    "royalblue": "#4169e1",
    "saddlebrown": "#8b4513",
    "salmon": "#fa8072",
    "sandybrown": "#f4a460",
    "seagreen": "#2e8b57",
    "seashell": "#fff5ee",
    "sienna": "#a0522d",
    "silver": "#c0c0c0",
    "skyblue": "#87ceeb",
    "slateblue": "#6a5acd",
    "slategray": "#708090",
    "snow": "#fffafa",
    "springgreen": "#00ff7f",
    "steelblue": "#4682b4",
    "tan": "#d2b48c",
    "teal": "#008080",
    "thistle": "#d8bfd8",
    "tomato": "#ff6347",
    "turquoise": "#40e0d0",
    "violet": "#ee82ee",
    "wheat": "#f5deb3",
    "white": "#ffffff",
    "whitesmoke": "#f5f5f5",
    "yellow": "#ffff00",
    "yellowgreen": "#9acd32"
}

// How much larger than its final size a fallback bitmap image is rendered.
const RASTER_OVERSAMPLING = 4

/// Rasterize a loaded image for embedding in the PDF, or return null while it is loading.
function rasterize(img: SVGImage, width: number, height: number): HTMLCanvasElement | null {
    if (!img.complete || !img.naturalWidth) return null
    let canvas = img.rasterized
    if (!canvas || canvas.width < width || canvas.height < height) {
        canvas = document.createElement("canvas")
        canvas.width = Math.max(1, Math.ceil(width))
        canvas.height = Math.max(1, Math.ceil(height))
        const ctx = canvas.getContext("2d")
        if (!ctx) return null
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        img.rasterized = canvas
    }
    return canvas
}

/// Set up the PDF document's canvas adapter and queue any vector SVG drawing.
function configureContext(
    output: PDFDocument, screen: Figure["ctx"], figure: Figure, deferred: DeferredDrawing[]
): void {
    const context = output.context2d
    const Point = output.internal.Point
    const drawBitmap = (context.drawImage as (...args: DrawImageArguments) => void).bind(context)
    const drawSvg = output.svg?.bind(output)

    context.printMedia = true

    // jsPDF's canvas adapter does not apply the figure's scale to the dash pattern.
    context.setLineDash = pattern => {
        const dash = Array.from(pattern)
        context.ctx.lineDash = dash
        output.setLineDashPattern(dash.map(length => length * figure.scale))
    }
    context.getLineDash = () => {
        const pattern = context.ctx.lineDash ?? []
        return pattern.length % 2 === 0 ? pattern : pattern.concat(pattern)
    }

    // Use browser measurements to keep the PDF text layout consistent with the canvas.
    context.measureText = text => {
        screen.font = context.font
        return screen.measureText(text)
    }
    // Omit the extra path segment inserted by jsPDF's closePath().
    context.closePath = () => {
        let first = new Point(0, 0)
        const path = context.path
        for (let i = path.length - 1; i >= 0; i--) {
            const start = path[i + 1]
            if (path[i].type === "begin" && typeof start?.x === "number" && typeof start.y === "number") {
                first = new Point(start.x, start.y)
                path.push({type: "lt", x: first.x, y: first.y})
                break
            }
        }
        path.push({type: "close"})
        context.ctx.lastPoint = first
    }
    context.rect = (x, y, width, height) => {
        if ([x, y, width, height].some(Number.isNaN)) {
            throw new Error("Invalid arguments passed to jsPDF.context2d.rect")
        }
        context.moveTo(x, y)
        context.lineTo(x + width, y)
        context.lineTo(x + width, y + height)
        context.lineTo(x, y + height)
        context.closePath()
    }
    context.clip = (rule?: CanvasFillRule | Path2D) => {
        output.clip(typeof rule === "string" ? rule : undefined)
    }
    context.drawImage = (...args: DrawImageArguments) => {
        const img = args[0] as SVGImage
        const svg = img?.svgSource
        if (!svg || args.length !== 5) {
            drawBitmap(...args)
            return
        }

        const [, x, y, width, height] = args
        const m = context.ctx.transform
        const px = m.sx * x + m.shx * y + m.tx
        const py = m.shy * x + m.sy * y + m.ty
        const pw = m.sx * width
        const ph = m.sy * height
        if (drawSvg) {
            deferred.push(() => drawSvg(svg, {x: px, y: py, width: pw, height: ph}))
            return
        }

        const raster = rasterize(img, pw * RASTER_OVERSAMPLING, ph * RASTER_OVERSAMPLING)
        if (raster) {
            drawBitmap(raster, x, y, width, height)
        } else {
            console.error("Constrain: cannot draw SVG images (such as MathJax math) into PDF." +
                " Load the svg2pdf.js plugin for jsPDF to get vector output.")
        }
    }
}

/// Export a figure as a PDF, with optional embedded fonts.
export class PrintJob {
    readonly figure: Figure
    readonly fonts: Font[] = []
    readonly fontFiles: FontFile[] = []

    constructor(figure: Figure) {
        this.figure = figure
    }

    /// Register a font to use when rendering the PDF.
    addFont(filename: string, family: string, variant: string, fontWeight?: FontWeight, encoding?: string): this {
        this.fonts.push([filename, family, variant, fontWeight, encoding])
        return this
    }

    /// Register the data for a font file in jsPDF's virtual file system.
    addFontFile(filename: string, data: string): this {
        this.fontFiles.push([filename, data])
        return this
    }

    /// Save the figure as constrain-figure.pdf after any vector SVG drawing completes.
    async print(): Promise<void> {
        const figure = this.figure
        const screen = figure.ctx
        const output = new jspdf.jsPDF({
            orientation: figure.width > figure.height ? "l" : "p",
            unit: "px",
            format: [figure.width * figure.scale, figure.height * figure.scale],
            hot_fixes: ["px_scaling"],
        })
        for (const file of this.fontFiles) output.addFileToVFS(...file)
        for (const font of this.fonts) output.addFont(...font)

        const deferred: DeferredDrawing[] = []
        configureContext(output, screen, figure, deferred)
        figure.ctx = output.context2d
        try {
            figure.renderFrame(false)
        } finally {
            figure.ctx = screen
            figure.renderFrame(false)
        }

        // SVG drawing lands on top of the figure, after the screen context has been restored.
        output.setPage(1)
        for (const draw of deferred) await draw()
        output.save("constrain-figure.pdf")
    }
}

/// Add an interactive button that saves its figure as a PDF.
export class PrintButton extends Button {
    readonly printJob: PrintJob

    constructor(figure: Figure) {
        super(figure)
        this.printJob = new PrintJob(figure)
    }
    render() {
        const ctx = this.figure.ctx
        if (ctx.printMedia) return
        const s = this.size
        ctx.beginPath()
        const x = evaluate(this.x()) as number,
              y = evaluate(this.y()) as number
        ctx.save()
        ctx.translate(x - s * 0.5, y - s*0.3)
        Paths.roundedRect(ctx, 0, s, 0, s*0.8, s*0.1)
        if (this.pressed)
            ctx.fillStyle = "#888"
        else
            ctx.fillStyle = this.fillStyle
        ctx.fill()
        ctx.strokeStyle = this.strokeStyle
        ctx.lineWidth = s/10
        ctx.setLineDash([])
        ctx.stroke()

        ctx.translate(s * 0.5, s*0.4)
        ctx.fillStyle = "white"
        ctx.beginPath()
        ctx.fillRect(-8, -8, 16, 16)
        ctx.strokeStyle = "black"
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(-4, -3)
        ctx.lineTo(6, -3)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(-6, 0)
        ctx.lineTo(6, 0)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(-6, 3)
        ctx.lineTo(4, 3)
        ctx.stroke()
        ctx.fillStyle = "#444"
        ctx.font = "10px Helvetica, Arial"
        ctx.fillText("PDF", -8, 0)
        ctx.restore()
    }
    activate() {
        this.printJob.print().catch(e =>
            console.error("Constrain: PDF generation failed", e))
    }
    addFont(filename: string, family: string, variant: string, fontWeight?: FontWeight, encoding?: string): this {
        this.printJob.addFont(filename, family, variant, fontWeight, encoding)
        return this
    }
    addFontFile(filename: string, data: string): this {
        this.printJob.addFontFile(filename, data)
        return this
    }
}

}
