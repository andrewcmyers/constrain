(() => {

  function svg_length(len, fontSize) {
    const v = len.valueInSpecifiedUnits
    switch (len.unitType) {
        case 0: return v
        case 1: return v
        case 2: return v
        case 3: return v * fontSize
        case 4: return v * fontSize / 2
        case 5: return v
        case 6: return v * (96/2.54)
        case 7: return v * (96/25.4)
        case 8: return v * 96
        case 9: return v * (4/3)
        case 10: return v * 16
    }
  }

  class MathJaxImage extends Constrain.Graphic {
    constructor(figure, input, displayMath = true) {
        MathJax.texReset()
        const svg = MathJax.tex2svg(input, {display: displayMath}).querySelector("svg")
        if (!svg) throw new Error("MathJax did not return SVG output")

        const data = new XMLSerializer().serializeToString(svg)
        const fontSize = figure.fontSizePixels(figure.currentStyle())
        const w = svg_length(svg.width.baseVal, fontSize),
              h = svg_length(svg.height.baseVal, fontSize)
        super(figure)

        this.svg = svg
        this.img = document.createElement('img')
        // Attaching the source SVG lets constrain-pdf.js draw this image as
        // vector graphics; jsPDF itself has no SVG decoder.
        this.img.svgSource = svg
        this.img.addEventListener("load", () => {
            if (figure.is_started && figure.is_ready) figure.delayedRender()
        }, {once: true})
        this.img.src = "data:image/svg+xml;base64, " + window.btoa(unescape(encodeURIComponent(data)))

        figure.equal(this.x1(), figure.plus(this.x0(), w))
        figure.equal(this.y1(), figure.plus(this.y0(), h))
        // console.log(`MathJax figure size: ${this.img.width} x ${this.img.height}: ${data}`)
    }
    render() {
        const ctx = this.figure.ctx
        if (!ctx.printMedia && (!this.img.complete || !this.img.naturalWidth)) return
        const [x0, x1, y0, y1] = Constrain.evaluate([this.x0(), this.x1(), this.y0(), this.y1()])

        // console.log(`Rendering MathJax content at (${x0}, ${y0})`)
        ctx.drawImage(this.img, x0, y0, x1 - x0, y1 - y0)
    }
  }

  Constrain.Figure.prototype.mathJax = function(texmath, displayMath) {
    return new MathJaxImage(this, texmath, displayMath)
  }

})()
