# Constrain in TypeScript

This directory contains the TypeScript implementation of the core library and its PDF, sorting, tree, MathJax, and Reveal.js extensions. See the [reference manual](../doc/index.html) for the figure API.

From the repository root, build with TypeScript 5.6 or later.

```sh
tsc -p ts
```

The build writes the core and extension scripts and their declarations to `ts/dist`. To use the generated JavaScript in a browser, load Numeric.js first, then the generated script. The script provides the same global `Constrain` object as the original. Load any JavaScript extensions after it.

Include `ts/dist/constrain.d.ts` in your TypeScript project's inputs to use the typed global.

```ts
const figure = new Constrain.Figure('demo')
const square = figure.square('steelblue').setW(40).at(80, 50)
figure.align('center', 'center', square, figure.canvasRect())
figure.start()
```

Build the core with the settings in `ts/tsconfig.json`. The source checks for implicit `any` and uses `strictNullChecks: false` for state inherited from the JavaScript library. The generated declarations can be consumed by projects that enable `strict`. Some internal Numeric.js operations use explicit dynamic types for values whose shape depends on the expression and differentiation mode.

## PDF export

For PDF export, load the jsPDF browser bundle and the compiled `constrain.js` before `ts/dist/constrain-pdf.js`. The extension provides `Constrain.PDF.PrintJob` and `Constrain.PDF.PrintButton`. The optional svg2pdf.js plugin, loaded after jsPDF, renders MathJax images as vector graphics in the PDF.

Include both `ts/dist/constrain.d.ts` and `ts/dist/constrain-pdf.d.ts` when using the PDF API from TypeScript. With a rendered figure, `await new Constrain.PDF.PrintJob(figure).print()` saves the current frame.

## Animated sorting

Load `ts/dist/constrain-sorting.js` after the core script. Include `ts/dist/constrain-sorting.d.ts` alongside the core declaration for TypeScript callers. Both `figure.sortingArray(values)` and `new Constrain.SortingArray(figure, values)` accept numeric or string arrays and preserve their element type.

For a browser check, use the compiled core and sorting scripts in a copy of [the insertion-sort example](../examples/sort.html) or [the quicksort example](../examples/quicksort.html).

## Animated trees

Load `ts/dist/constrain-trees.js` after the core script, and include `ts/dist/constrain-trees.d.ts` alongside the core declaration. Create a tree with `figure.tree(style, root, ...children)` or `new Constrain.Trees.AnimatedTree(figure, style, root, ...children)`. Each subtree is written as `[value, ...children]`. An `undefined` value represents a placeholder node.

Use `Constrain.Trees.TreeStyle<T>` to specify how values of type `T` are drawn, or pass `null` to use the figure's style callbacks. With no custom `drawNode` callback, supply layout objects for nonempty nodes. Apply tree edits in animation-frame order using `tree.view(frame)` or `tree.addFrame(duration)`.

For a browser check, load the compiled core and tree scripts in a copy of [the AVL rotation example](../examples/ll_lr.html).

## MathJax formulas

Load `ts/dist/constrain-mathjax.js` after the core script. Include its declaration alongside the core declaration for TypeScript callers. Load the MathJax TeX-to-SVG browser bundle and wait for `MathJax.startup.promise` before calling `figure.mathJax(formula)`. Pass `false` as the second argument for inline math.

The formula uses the figure's current font size. For vector PDF output, load jsPDF and svg2pdf.js as described above. For a browser check, use the compiled core and MathJax scripts in a copy of [the MathJax example](../tests/mathjax.html).

## Reveal.js presentations

Load `ts/dist/constrain-reveal.js` after the core script and the bundled upstream Reveal.js 6 script `reveal.js/dist/reveal.js`. Create your figures and then call `ConstrainReveal.initialize()`. Include `ts/dist/constrain-reveal.d.ts` for TypeScript callers.

The initializer accepts a directory path or an options object. In a presentation under `examples/`, use `ConstrainReveal.initialize({directory: "..", history: false, width: 960, height: 640})` to resolve the bundled plugins from the repository root and set the deck dimensions. With no path supplied, plugins are resolved relative to the presentation. For a browser check, use the compiled scripts in a copy of [the Reveal demo](../examples/reveal-demo.html).

## Checks

To compare the TypeScript build with the JavaScript original and check the generated declarations, run the following from the repository root after building.

```sh
node ts/smoke.cjs
node ts/pdf-smoke.cjs
node ts/sorting-smoke.cjs
node ts/trees-smoke.cjs
node ts/mathjax-smoke.cjs
node ts/reveal-smoke.cjs
tsc --noEmit --strict --target ES2020 ts/dist/constrain.d.ts ts/dist/constrain-*.d.ts ts/types-smoke.ts
```
