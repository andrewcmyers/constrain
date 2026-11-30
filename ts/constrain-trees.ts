"use strict"

namespace Constrain {
    export interface Figure {
        /// Create an animated tree from a root and nested child specifications.
        tree<T>(style: Trees.TreeStyle<T> | null | undefined, root: T | undefined,
                ...children: Trees.TreeChild<T>[]): Trees.AnimatedTree<T>
    }

    export interface Styles {
        drawNode?: Trees.TreeStyle["drawNode"]
        drawEdge?: Trees.TreeStyle["drawEdge"]
        decorateRoot?: Trees.TreeStyle["decorateRoot"]
        glue?: Trees.TreeStyle["glue"]
    }
}

// Animated trees. Load the core script before this extension.
namespace Constrain.Trees {
    const DEBUG = false

    export type TreeBranch<T> = readonly [value: T | undefined, ...children: TreeChild<T>[]]
    export type TreeChild<T> = T | undefined | TreeBranch<T>
    export type Edge<N> = [source: N, destination: N]
    type TreeConstraint = Exclude<ConstraintInput, unknown[]>
    type FrameConstraint = Exclude<ReturnType<Figure["after"]>, unknown[]> & {description?: string}

    function isBranch<T>(child: TreeChild<T>): child is TreeBranch<T> {
        return Array.isArray(child)
    }

    // A mutable, ordered set of edges [src, dst]
    export class Edges<N = Node> implements Iterable<Edge<N>> {
        readonly edges: Edge<N>[]
        private outgoing?: Map<N, N[]>

        constructor(oldEdges?: Edges<N>) {
            this.edges = oldEdges ? oldEdges.edges.slice() : []
        }

        // Add an edge at position i among the children of n1, or append it.
        addEdge(n1: N, n2: N, i?: number): this {
            let index = this.edges.length
            if (i !== undefined) {
                let seen = 0
                for (let j = 0; j < this.edges.length; j++) {
                    if (seen === i) {
                        index = j
                        break
                    }
                    if (this.edges[j][0] == n1) seen++
                }
            }
            this.edges.splice(index, 0, [n1, n2])
            delete this.outgoing
            return this
        }
        // insert the edge [n1,n2] immediately before the edge [n3,n4]
        insertBefore(n1: N, n2: N, n3: N, n4: N): void {
            const edges = this.edges
            for (let i = 0; i < edges.length; i++) {
                let [src, dst] = edges[i]
                if (src == n3 && dst == n4) {
                    edges.splice(i, 0, [n1, n2])
                    delete this.outgoing
                    return
                }
            }
            console.error("failed to find an edge to insert before")
        }

        // insert edge [n1,n2] immediately after the edge [n3,n4]
        insertAfter(n1: N, n2: N, n3: N, n4: N): void {
            const edges = this.edges
            for (let i = 0; i < edges.length; i++) {
                let [src, dst] = edges[i]
                if (src == n3 && dst == n4) {
                    edges.splice(i+1, 0, [n1, n2])
                    delete this.outgoing
                    return
                }
            }
            console.error("failed to find an edge to insert after")
        }

        // Replace edge [n3, n4] with [n1, n2]
        replaceEdge(n1: N, n2: N, n3: N, n4: N): void {
            const edges = this.edges
            for (let i = 0; i < edges.length; i++) {
                let [src, dst] = edges[i]
                if (src == n3 && dst == n4) {
                    edges[i] = [n1, n2]
                    delete this.outgoing
                    return
                }
            }
        }
        // The parent of this node. If there is more than
        // one predecessor, the earliest one in the list is
        // returned.
        getParentNode(node: N): N | undefined {
            for (const e of this.getEdges()) {
                let [src, dst] = e
                if (dst == node) return src
            }
        }
        // The children of this node, in order
        getChildren(node: N): N[] {
            const result = []
            for (const e of this.getEdges()) {
                let [src, dst] = e
                if (src == node) result.push(dst)
            }
            return result
        }
        // Return the index of a node with respect to its parents.
        // The indices of child nodes start from 0.
        childIndex(node: N, parentNode: N): number {
            let seen = 0
            for (const e of this.getEdges()) {
                const [src, dst] = e
                if (src == parentNode) {
                    if (dst == node) return seen
                    seen++
                }
            }
            return -1;
        }
        // Child node n of `node`, or null if none such
        nthChild(node: N, n: number): N | null {
            let seen = 0
            for (const e of this.getEdges()) {
                const [src, dst] = e
                if (src == node) {
                    if (seen == n) return dst
                    seen++
                }
            }
            return null
        }
        // The leftmost descendant of this node
        leftmostDescendant(node: N): N {
            const outgoing = this.getOutgoing(node)
            if (outgoing.length == 0) return node
            return this.leftmostDescendant(outgoing[0])
        }
        // The rightmost descendant of this node
        rightmostDescendant(node: N): N {
            const outgoing = this.getOutgoing(node)
            if (outgoing.length == 0) return node
            return this.rightmostDescendant(outgoing[outgoing.length - 1])
        }
        deepestDescendants(node: N): [nodes: N[], depth: number] {
            const outgoing = this.getOutgoing(node)
            let best = [node], depth = 0
            for (const c of outgoing) {
                const [ns, d] = this.deepestDescendants(c)
                if (d+1 > depth) {
                    depth = d+1
                    best = ns
                } else if (d+1 == depth) {
                    best = best.concat(ns)
                }
            }
            return [best, depth]
        }
        getEdges(): Edge<N>[] {
            return this.edges
        }
        [Symbol.iterator](): IterableIterator<Edge<N>> {
            return this.edges.values()
        }

        // array of destination nodes for outgoing edges from n.
        // Do not mutate.
        getOutgoing(n: N): readonly N[] {
            this.buildOutgoing()
            return this.outgoing.get(n) || []
        }
        addEdges(...edges: Edge<N>[]): void {
            for (const [src, dst] of edges) this.addEdge(src, dst)
        }
        removeEdge(n1: N, n2: N): void {
            const edges = this.edges
            delete this.outgoing
            for (let i = 0; i < edges.length; i++) {
                let [src, dst] = edges[i]
                if (n1 == src && n2 == dst) {
                    edges.splice(i, 1)
                    return
                }
            }
        }
        buildOutgoing(): void {
            if (this.outgoing) return
            this.outgoing = new Map()
            for (const e of this.edges) {
                let [src, dst] = e
                let a = this.outgoing.get(src)
                if (!a) {
                    a = []
                    this.outgoing.set(src, a)
                }
                a.push(dst)
            }
        }
    }

    export class Node<T = unknown> {
        readonly value: T | undefined
        readonly gobj: LayoutObject
        readonly positions = new Map<Frame, Point>()

        constructor(tree: AnimatedTree<T>, value?: T) {
            this.value = value
            // A node is associated with a particular graphical object
            this.gobj = tree.style.drawNode(tree.figure, value)
        }

        // Descendant node with value v or null if no such node exists.
        findNode(edges: Edges<Node<T>>, v: T | undefined): Node<T> | null {
            if (v == this.value) return this
            const outgoing = edges.getOutgoing(this)
            for (const c of outgoing) {
                const result = c.findNode(edges, v)
                if (result) return result
            }
            return null
        }
        getValue(): T | undefined {
            return this.value
        }
        graphic(): LayoutObject {
            return this.gobj
        }
        toString() {
            return "Node(" + this.value + ")"
        }
    }

    // A TreeStyle encapsulates choices about how trees are graphically rendered
    export class TreeStyle<T = unknown> {
        constructor(_figure?: Figure) {}

        // Create a graphical object representing the tree node.
        drawNode(figure: Figure, value: T | undefined): LayoutObject {
            if (!value) return figure.point()
            if (value instanceof LayoutObject) return value
            throw new TypeError("Tree values require a drawNode style that produces a layout object")
        }

        // Create a graphical object representing the edge from node n1 to node n2
        drawEdge(figure: Figure, n1: Node<T>, n2: Node<T>): LayoutInput { return figure.connector(n1.gobj, n2.gobj) }

        // Optionally create some graphical objects indicating that n is the
        // root node. They are not included in the tree's bounding box
        decorateRoot(figure: Figure, n: Node<T>): LayoutObject | null | void {}

        // Amount of glue space to insert on either side of the tree, which is
        // weakly set equal to 0. The default implementation is that there is no glue.
        glue(figure: Figure): Expr { return 0 }
    }

    // An AnimatedTree is a tree of nodes that can be animated over
    // multiple frames in ways that change the structure of the tree.
    // Transitions between different structures are smoothly animated.
    // The tree is laid out vertically with the root at the top.
    export class AnimatedTree<T = unknown> extends Box {
        currentFrame: Frame
        style: TreeStyle<T>
        readonly vertSpacings = new Map<Frame, Variable>()
        readonly horzSpacings = new Map<Frame, Variable>()
        readonly roots = new Map<Frame, Node<T>>()
        readonly edges = new Map<Frame, Edges<Node<T>>>()
        readonly constraints = new Map<Frame, TreeConstraint[]>()
        readonly bbox = this
        inclusiveAfters = new Set<FrameConstraint>()
        exclusiveAfters = new Set<FrameConstraint>()
        deferConstraints = false

        // Create a tree with the given root and list of children. Children
        // may be arrays that recursively specify subtrees in the same way.
        // The conversion of the tree data into graphical objects is specified
        // by the style parameter, which is a TreeStyle. If 'null' is passed
        // as the tree style, the figure style provides the tree styling operations
        // instead.
        constructor(figure: Figure, style: TreeStyle<T> | null | undefined, root: T | undefined,
                    ...children: TreeChild<T>[]) {
            super(figure)
            figure.ensureFrame()
            const frame = this.currentFrame = figure.currentFrame ?? figure.Frames[0]
            if (style) {
                this.style = style
            } else {
                this.style = new TreeStyle<T>(figure)
                if (figure.hasStyle('drawNode'))
                    this.style.drawNode = figure.getStyle('drawNode')
                if (figure.hasStyle('drawEdge'))
                    this.style.drawEdge = figure.getStyle('drawEdge')
                if (figure.hasStyle('decorateRoot'))
                    this.style.decorateRoot = figure.getStyle('decorateRoot')
                if (figure.hasStyle('glue'))
                    this.style.glue = figure.getStyle('glue')
            }
            const rootNode = new Node(this, root)
            this.roots.set(frame, rootNode)
            // this.edges.get(i) is the edge structure of the graph in frame i
            const edges = new Edges<Node<T>>()
            this.edges.set(frame, edges)
            this.createNodes(frame, rootNode, ...children)
            this.frameConstraints(frame)
        }
        render() {
            // no extra rendering required
        }
        // Create tree nodes and edges based on the specification node + children
        // edges are created in the specified frame.
        createNodes(frame: Frame, node: Node<T>, ...children: TreeChild<T>[]): void {
            for (const c of children) {
                let cnode: Node<T>
                if (isBranch(c)) {
                    const [value, ...descendants] = c
                    cnode = new Node(this, value)
                    this.createNodes(frame, cnode, ...descendants)
                } else {
                    cnode = new Node(this, c)
                }
                this.addEdge(frame, node, cnode)
            }
        }
        // Add an edge from node n1 to node n2 in the specified frame
        addEdge(frame: Frame, n1: Node<T>, n2: Node<T>): void {
            const edges = this.getFrameEdges(frame)
            edges.addEdge(n1, n2)
        }
        addConstraints(frame: Frame, ...constraints: TreeConstraint[]): void {
            const existing = this.constraints.get(frame)
            if (existing) existing.push(...constraints)
            else this.constraints.set(frame, constraints)
        }
        getFrameEdges(frame: Frame): Edges<Node<T>> {
            return this.frameValue(this.edges, frame)
        }
        getFrameRoot(frame: Frame): Node<T> {
            return this.frameValue(this.roots, frame)
        }
        private frameValue<V extends Edges<Node<T>> | Node<T>>(values: Map<Frame, V>, frame: Frame): V {
            for (let current: Frame | null = frame; current; current = this.figure.prevFrame(current)) {
                const value = values.get(current)
                if (value !== undefined) return value
            }
            throw new RangeError("No tree configuration for " + frame)
        }
        getFramePos(frame: Frame, node: Node<T>): Point | null {
            for (let current: Frame | null = frame; current; current = this.figure.prevFrame(current)) {
                const position = node.positions.get(current)
                if (position) return position
            }
            return null
        }
        // Set up the constraints and connectors for this node in the given frame,
        // assuming the specified edges exist in the frame.
        frameNodeConstraints(frame: Frame, node: Node<T>, edges: Edges<Node<T>>,
                             horzSpacing: Expr, vertSpacing: Expr): void {
            let prev_sib: Node<T> | null = null
            const constraints = this.constraints.get(frame)
            const f = this.figure
            constraints || console.error("No constraints for " + frame)
            if (node.positions && node.positions.get(frame)) {
                console.error("cycle detected")
                return
            }
            let pos = f.point()
            node.positions.set(frame, pos)
            const outgoing = edges.getOutgoing(node)
            // console.log("outgoing from " + node.value + ":" + outgoing.map(n => n.value).join(","))
            for (const c of outgoing) {
                this.frameNodeConstraints(frame, c, edges, horzSpacing, vertSpacing)
                const cpos = c.positions.get(frame)
                if (c.value !== undefined) {
                    if (DEBUG)
                      this.inclusiveAfters.add(f.after(frame,
                        f.connector(pos, cpos).setStrokeStyle("#acf").setLineDash([3,3])
                      ))
                    const a: FrameConstraint = f.after(frame, this.style.drawEdge(f, node, c))
                    a.description = "Connecting in frame " + frame.index + " parent " + node.value + " to child " + c.value
                    // console.log(a.description)
                    this.exclusiveAfters.add(a)
                }

                const vconstr: FrameConstraint = f.after(frame,
                    f.equal(f.minus(cpos.y(), pos.y()), vertSpacing))
                vconstr.description = 'vertical separation of ' + node.value + ' and ' + c.value
                constraints.push(vconstr)
                this.inclusiveAfters.add(vconstr)
                if (prev_sib) {
                    const sib_rightmost = edges.rightmostDescendant(prev_sib),
                          c_leftmost =  edges.leftmostDescendant(c)
                          // console.log("because of siblings " + prev_sib + " and " + c + ", separating " + sib_rightmost.value + " and "  + c_leftmost.value)
                    const hconstr: FrameConstraint = f.after(frame,
                        f.equal(f.minus(c_leftmost.positions.get(frame).x(),
                                                  sib_rightmost.positions.get(frame).x()),
                                     f.plus(f.times(0.5, sib_rightmost.gobj.w()),
                                                 f.times(0.5, c_leftmost.gobj.w()),
                                                 horzSpacing)))
                    hconstr.description = 'Horizontal spacing of children of ' + node.value
                    constraints.push(hconstr)
                    this.inclusiveAfters.add(hconstr)
                }
                prev_sib = c
            }
            switch (outgoing.length) {
                case 0: break
                case 1: constraints.push(f.equal(pos.x(), outgoing[0].positions.get(frame).x()))
                        // console.log("frame " + frame.index + ": stacking " + node.value + " on " + outgoing[0].value)
                        break
                default:
                     constraints.push(f.equal(pos.x(),
                         f.average(outgoing[0].positions.get(frame).x(),
                                 outgoing[outgoing.length-1].positions.get(frame).x())))
            }
            /*
                const r = f.rectangle().at(obj_group).setStrokeStyle("orange").setFillStyle(null)
                f.sameSize(r, obj_group)
            */
            constraints.push(...f.align("none", "center",
                                    ...outgoing.map(c => c.positions.get(frame))))

            const pf = f.prevFrame(frame),
                  prevpos = pf && this.getFramePos(pf, node),
                  gobj = node.gobj,
                  target = gobj.target(),
                  gobj_constrs = prevpos
                    ? f.after(frame, f.equal(target, f.smooth(frame, prevpos, pos)))
                    : f.after(frame, f.equal(target, pos))
            this.exclusiveAfters.add(gobj_constrs)
            constraints.push(gobj_constrs)
        }
        // copy edges from the previous frame to this frame
        copyEdges(frame: Frame): void {
            const prevEdges = this.getFrameEdges(frame),
                  newEdges = new Edges(prevEdges)
            this.edges.set(frame, newEdges)
        }
        // Make the animation for this frame be swapping this node with its parent
        swapNodeWithParent(frame: Frame, node: Node<T>): void {
            const prevEdges = this.getFrameEdges(frame),
                  newEdges = new Edges(prevEdges)
            const oldRoot = this.getFrameRoot(frame)
            const parentNode = prevEdges.getParentNode(node)
            if (!parentNode) return
            for (const e of prevEdges.getEdges()) {
                let [src, dst] = e
                if (src == parentNode && dst != node) {
                    newEdges.replaceEdge(node, dst, src, dst)
                } else if (dst == node && src != parentNode) {
                    newEdges.replaceEdge(src, parentNode, src, dst)
                } else if (src == node) {
                    newEdges.replaceEdge(parentNode, dst, src, dst)
                } else if (dst == parentNode) {
                    newEdges.replaceEdge(src, node, src, dst)
                }
            }
            newEdges.replaceEdge(node, parentNode, parentNode, node)
            this.edges.set(frame, newEdges)
            this.roots.set(frame, oldRoot == parentNode ? node : oldRoot)
            if (!this.deferConstraints) this.frameConstraints(frame)
        }
        emptyLeaf(): Node<T> {
            return new Node(this, undefined)
        }
        rotateNodeWithParent(frame: Frame, node: Node<T>): void {
        //        gp          gp
        //         |           |
        //         p    R      n
        //        / \  ---→   / \
        //       n   c ←---  a   p
        //      / \      L      / \
        //      a  b           b   c
            const prevEdges = this.getFrameEdges(frame),
                  newEdges = new Edges(prevEdges)
            const oldRoot = this.getFrameRoot(frame),
                  parentNode = prevEdges.getParentNode(node)
            if (!parentNode) return
            const gparentNode = prevEdges.getParentNode(parentNode),
                  rightRotate = (prevEdges.childIndex(node, parentNode) == 0)
            if (rightRotate) {
                const b = prevEdges.nthChild(node, 1)
                if (b) {
                    newEdges.replaceEdge(node, parentNode, node, b)
                    newEdges.replaceEdge(parentNode, b, parentNode, node)
                } else { // leaf
                    newEdges.addEdge(node, this.emptyLeaf())
                    newEdges.addEdge(node, parentNode)
                    newEdges.replaceEdge(parentNode, this.emptyLeaf(), parentNode, node)
                }
            } else {
                const b = prevEdges.nthChild(node, 0)
                if (b) {
                    newEdges.replaceEdge(parentNode, b, parentNode, node)
                    newEdges.replaceEdge(node, parentNode, node, b)
                } else {
                    newEdges.addEdge(node, parentNode)
                    newEdges.addEdge(node, this.emptyLeaf())
                    newEdges.replaceEdge(parentNode, this.emptyLeaf(), parentNode, node)
                }
            }
            if (gparentNode) {
                newEdges.replaceEdge(gparentNode, node, gparentNode, parentNode)
            }
            this.edges.set(frame, newEdges)
            this.roots.set(frame, oldRoot == parentNode ? node : oldRoot)
            if (!this.deferConstraints) this.frameConstraints(frame)
        }
        // In the specified frame, remove the leaf node `node`. If node2 is provided
        // replace with that node.
        removeLeaf(frame: Frame, node: Node<T>, node2?: Node<T>): void {
            const prevEdges = this.getFrameEdges(frame),
                  newEdges = new Edges(prevEdges),
                  oldRoot = this.getFrameRoot(frame)
            const parent = prevEdges.getParentNode(node)
            if (node2) {
                newEdges.replaceEdge(parent, node2, parent, node)
            } else {
                newEdges.removeEdge(parent, node)
            }
            this.edges.set(frame, newEdges)
            this.roots.set(frame, oldRoot)
            if (!this.deferConstraints) this.frameConstraints(frame)
        }
        // In the specified frame, create a new leaf node containing value at
        // the given position in the children of the given parent node.
        // Children at that position or later have their position increased. If
        // position is omitted, the new leaf is added as the last child.
        addLeaf(frame: Frame, value: T | undefined, parentNode: Node<T>, position?: number): void {
            const prevEdges = this.getFrameEdges(frame),
                  newEdges = new Edges(prevEdges)
            const node = new Node(this, value)
            const visible: FrameConstraint = this.figure.after(frame, node.gobj)
            visible.description = 'Graphical object for added leaf ' + value
            newEdges.addEdge(parentNode, node, position)
            this.edges.set(frame, newEdges)
            if (!this.deferConstraints) this.frameConstraints(frame)
        }
        spliceNode(frame: Frame, node: Node<T>): void {
            const prevEdges = this.getFrameEdges(frame),
                  newEdges = new Edges(prevEdges),
                  parentNode = prevEdges.getParentNode(node),
                  children = prevEdges.getChildren(node)
            const child = children[0]
            newEdges.replaceEdge(parentNode, child, parentNode, node)
            newEdges.removeEdge(node, child)
            this.edges.set(frame, newEdges)
            if (!this.deferConstraints) this.frameConstraints(frame)
        }
        frameConstraints(frame: Frame): void {
            const f = this.figure
            if (this.constraints.get(frame)) {
                console.error("Oops, already have constraints for frame " + frame)
            }
            this.deferConstraints = false
            // Make all current tree constraints end either before this frame
            // starts or on this frame, depending on whether they are graphical
            // constraints or geometric ones.
            if (this.exclusiveAfters) this.exclusiveAfters.forEach(a => a.endBefore(frame))
            if (this.inclusiveAfters) this.inclusiveAfters.forEach(a => a.endWith(frame))
            this.exclusiveAfters = new Set<FrameConstraint>()
            this.inclusiveAfters = new Set<FrameConstraint>()

            // Now set up constraints for this frame
            const constraints: TreeConstraint[] = []
            const edges = this.getFrameEdges(frame)
            const root = this.getFrameRoot(frame),
                  lchild = edges.leftmostDescendant(root),
                  rchild = edges.rightmostDescendant(root)

            this.constraints.set(frame, constraints)
            const horzSpacing = f.variable("horzSpacing" + frame.index),
                  vertSpacing = f.variable("vertSpacing" + frame.index)
            this.horzSpacings.set(frame, horzSpacing)
            this.vertSpacings.set(frame, vertSpacing)
            f.after(frame,
                f.geq(horzSpacing, 0),
                f.geq(vertSpacing, 0))
              .forEach(a => this.inclusiveAfters.add(a))
            this.frameNodeConstraints(frame, root, edges, horzSpacing, vertSpacing)
            let rootpos = root.positions.get(frame)
            let top = f.plus(rootpos.y(), f.times(-0.5, root.gobj.h()))
            const decoration = this.style.decorateRoot(f, root)
            if (decoration) {
                const a: FrameConstraint = f.after(frame, decoration)
                a.description = 'Root decoration for ' + root.value
                this.exclusiveAfters.add(a)
                top = f.min(top, decoration.y0())
            }
            const glue = this.style.glue(f),
                  [ddescendants] = edges.deepestDescendants(root)

            const deepest: Expr[] = []
            ddescendants.forEach(c => {
                deepest.push(f.plus(c.positions.get(frame).y(),
                                    f.minus(c.gobj.y1(), c.gobj.target().y())))
                if (DEBUG)
                  f.inFrame(frame,
                    f.circle().setW(5).setFillStyle("green").at(
                        c.positions.get(frame).x(),
                            f.plus(c.positions.get(frame).y(), f.minus(c.gobj.y1(), c.gobj.target().y()))))
            })
            const prevFrame = this.figure.prevFrame(frame)
            if (prevFrame && prevFrame.index >= this.currentFrame.index) {
               const [pddescendants] = this.getFrameEdges(prevFrame)
                                                .deepestDescendants(this.getFrameRoot(prevFrame))
               pddescendants.forEach(c =>  {
                  deepest.push(f.plus(this.getFramePos(frame, c).y(),
                                    f.minus(c.gobj.y1(), c.gobj.target().y())))
                  if (DEBUG)
                    f.inFrame(frame,
                      f.circle().setW(5).setFillStyle("red").at(
                        c.positions.get(frame).x(),
                            f.plus(this.getFramePos(frame, c).y(),
                                    f.minus(c.gobj.y1(), c.gobj.target().y()))))
               })
            }
            const bottom = f.max(...deepest)
            const bbox_constraints = f.after(frame,
                f.geq(glue, 0),
                f.equal(glue, 0).changeCost(0.001),
                f.equal(this.y0(), top),
                f.equal(f.plus(glue, this.x0()), f.minus(lchild.positions.get(frame).x(),
                                                        f.times(0.5, lchild.gobj.w()))),
                f.equal(f.minus(this.x1(), glue), f.plus(rchild.positions.get(frame).x(),
                                                        f.times(0.5, rchild.gobj.w()))),
                f.equal(this.y1(), bottom)
            )
            for (const a of bbox_constraints) {
                this.inclusiveAfters.add(a)
                constraints.push(a)
            }
        }
        findNode(v: T | undefined): Node<T> | null {
            for (const frame of this.roots.keys()) {
                const result = this.getFrameRoot(frame)
                                 .findNode(this.getFrameEdges(frame), v)
                if (result) return result
            }
            return null
        }
        view(frame?: Frame): TreeView<T> {
            return new TreeView(this, frame)
        }
        addFrame(length: number, name?: string | number): TreeView<T> {
            return new TreeView(this,
                this.figure.addFrame(name || "tree_animation").setLength(length))
        }
    }

    // A view of an AnimatedTree in a particular sequence of frames
    export class TreeView<T = unknown> {
        readonly tree: AnimatedTree<T>
        readonly frame: Frame

        constructor(tree: AnimatedTree<T>, frame?: Frame) {
            this.tree = tree
            this.frame = frame ?? tree.figure.currentFrame ?? tree.currentFrame
        }
        // Swap the position of the node with this value and that of its parent.
        swapNodeWithParent(value: T): void {
            this.tree.swapNodeWithParent(this.frame, this.requireNode(value))
        }
        // Perform a tree rotation to move the node with the specified value above
        // its current parent.
        rotateNodeWithParent(value: T): void {
            this.tree.rotateNodeWithParent(this.frame, this.requireNode(value))
        }
        getEdges(): Edges<Node<T>> {
            return this.tree.getFrameEdges(this.frame)
        }
        // Create a new leaf node containing value at the given position in the
        // children of the given parent node. Children at that position or later
        // have their position increased. If position is omitted, the new leaf
        // is added as the last child.
        addLeaf(value: T | undefined, parentValue: T, position?: number): void {
            this.tree.addLeaf(this.frame, value,
                              this.requireNode(parentValue), position)
        }
        // Remove the leaf node with this value.
        removeLeaf(value: T): void {
            const node = this.requireNode(value)
            this.tree.removeLeaf(this.frame, node)
        }
        replaceLeaf(value1: T | undefined, value2: T | undefined): void {
            const node = this.requireNode(value1)
            const node2 = new Node(this.tree, value2)
            this.tree.removeLeaf(this.frame, node, node2)
        }
        spliceNode(value: T): void {
            const node = this.requireNode(value)
            this.tree.spliceNode(this.frame, node)
        }
        rootGraphic(): LayoutObject {
            return this.tree.getFrameRoot(this.frame).gobj
        }
        rootPosition(): Point | null {
            return this.tree.getFramePos(this.frame, this.tree.getFrameRoot(this.frame))
        }
        findNode(v: T | undefined): Node<T> | null {
            return this.tree.getFrameRoot(this.frame).findNode(this.getEdges(), v)
        }
        findGraphic(v: T | undefined): LayoutObject {
            return this.requireNode(v).gobj
        }
        private requireNode(value: T | undefined): Node<T> {
            const node = this.findNode(value)
            if (!node) throw new RangeError("No node with value " + value + " in " + this.frame)
            return node
        }
    }

    Figure.prototype.tree = function<T>(this: Figure, style: TreeStyle<T> | null | undefined,
                                        root: T | undefined, ...children: TreeChild<T>[]): AnimatedTree<T> {
        return new AnimatedTree(this, style, root, ...children)
    }
}
