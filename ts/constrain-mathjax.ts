"use strict"

// Render TeX in Constrain figures using MathJax's SVG output.
namespace Constrain {

export interface Figure {
    /// Create a graphic from a TeX formula at the current figure font size.
    /// Wait for MathJax's TeX-to-SVG startup before calling this method.
    mathJax(formula: string, displayMath?: boolean): MathJaxImage
}

declare const MathJax: {
    texReset(): void
    tex2svg(formula: string, options: {display: boolean}): HTMLElement
}

type MathJaxBitmap = HTMLImageElement & {svgSource: SVGSVGElement}

/// Convert an SVG length to figure pixels at the supplied font size.
function svgLengthInPixels(length: SVGLength, fontSize: number): number {
    const value = length.valueInSpecifiedUnits
    switch (length.unitType) {
        case SVGLength.SVG_LENGTHTYPE_EMS: return value * fontSize
        case SVGLength.SVG_LENGTHTYPE_EXS: return value * fontSize / 2
        case SVGLength.SVG_LENGTHTYPE_CM: return value * (96 / 2.54)
        case SVGLength.SVG_LENGTHTYPE_MM: return value * (96 / 25.4)
        case SVGLength.SVG_LENGTHTYPE_IN: return value * 96
        case SVGLength.SVG_LENGTHTYPE_PT: return value * (4 / 3)
        case SVGLength.SVG_LENGTHTYPE_PC: return value * 16
        default: return value
    }
}

class MathJaxImage extends Graphic {
    readonly svg: SVGSVGElement
    readonly img: MathJaxBitmap

    constructor(figure: Figure, formula: string, displayMath = true) {
        MathJax.texReset()
        const svg = MathJax.tex2svg(formula, {display: displayMath}).querySelector("svg")
        if (!svg) throw new Error("MathJax did not return SVG output")

        const data = new XMLSerializer().serializeToString(svg)
        const fontSize = figure.fontSizePixels(figure.currentStyle())
        const width = svgLengthInPixels(svg.width.baseVal, fontSize)
        const height = svgLengthInPixels(svg.height.baseVal, fontSize)
        super(figure)

        this.svg = svg
        // Keep the original SVG available for vector PDF export.
        this.img = Object.assign(document.createElement("img"), {svgSource: svg})
        this.img.addEventListener("load", () => {
            if (figure.is_started && figure.is_ready) figure.delayedRender()
        }, {once: true})
        this.img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(data)

        figure.equal(this.x1(), figure.plus(this.x0(), width))
        figure.equal(this.y1(), figure.plus(this.y0(), height))
    }

    render(): void {
        const ctx = this.figure.ctx
        if (!ctx.printMedia && (!this.img.complete || !this.img.naturalWidth)) return

        const [x0, x1, y0, y1] = evaluate([this.x0(), this.x1(), this.y0(), this.y1()]) as number[]
        ctx.drawImage(this.img, x0, y0, x1 - x0, y1 - y0)
    }
}

Figure.prototype.mathJax = function(this: Figure, formula: string, displayMath?: boolean): MathJaxImage {
    return new MathJaxImage(this, formula, displayMath)
}

}
