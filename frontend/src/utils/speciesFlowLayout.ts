import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode, ElkPoint, ElkPort, LayoutOptions } from 'elkjs/lib/elk-api';
import { Position } from 'reactflow';
import type { Edge, Node } from 'reactflow';
import type { FlowDirection, SpeciesHandleSpec } from './speciesFlowGrouping';

const elk = new ELK();

export interface SpeciesLayoutDims {
    nodeWidth: number;
    nodeHeight: number;
}

interface Point {
    x: number;
    y: number;
}

const baseLayoutOptions = (direction: FlowDirection): LayoutOptions => ({
    'elk.algorithm': 'layered',
    'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
    'elk.padding': '[top=24,left=24,bottom=24,right=24]',

    // BRANDES_KOEPF centers nodes relative to their edges.
    'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',

    // Orthogonal routing is what lets ELK bend edges around unrelated nodes.
    'elk.edgeRouting': 'ORTHOGONAL',

    'elk.spacing.nodeNode': '56',
    'elk.spacing.edgeNode': '26',
    'elk.spacing.edgeEdge': '14',
    'elk.layered.spacing.nodeNodeBetweenLayers': '80',
    'elk.layered.spacing.edgeNodeBetweenLayers': '26',
    'elk.layered.spacing.edgeEdgeBetweenLayers': '14',

    'elk.edgeLabels.placement': 'CENTER',
    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
});

/** Rough text metrics, good enough for ELK to reserve room for a label. */
const labelSize = (text: string) => ({
    width: Math.max(24, text.length * 6 + 12),
    height: 16,
});

const edgeLabelText = (edge: Edge) => (typeof edge.label === 'string' ? edge.label.trim() : '');

const elkLabel = (id: string, text: string) =>
    text ? [{ id: `${id}-label`, text, ...labelSize(text) }] : undefined;

/**
 * Pass 1: position the nodes. Handle sides can only be derived once we know
 * where every node ended up, so routing happens in a second pass.
 */
export const layoutSpeciesFlowNodes = async (
    nodes: Node[],
    edges: Edge[],
    direction: FlowDirection,
    dims: SpeciesLayoutDims
): Promise<Node[]> => {
    const isHorizontal = direction === 'LR';

    const graph: ElkNode = {
        id: 'root',
        layoutOptions: baseLayoutOptions(direction),
        children: nodes.map((node) => ({
            id: node.id,
            width: dims.nodeWidth,
            height: dims.nodeHeight,
        })),
        edges: edges.map((edge) => ({
            id: edge.id,
            sources: [edge.source],
            targets: [edge.target],
            labels: elkLabel(edge.id, edgeLabelText(edge)),
        })),
    };

    const layout = await elk.layout(graph);
    const positions = new Map<string, Point>();
    layout.children?.forEach((child) => {
        positions.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
    });

    return nodes.map((node) => ({
        ...node,
        width: dims.nodeWidth,
        height: dims.nodeHeight,
        position: positions.get(node.id) ?? node.position,
        targetPosition: isHorizontal ? Position.Left : Position.Top,
        sourcePosition: isHorizontal ? Position.Right : Position.Bottom,
    }));
};

const portId = (nodeId: string, handleType: 'source' | 'target', handleId: string) =>
    `${nodeId}__${handleType}__${handleId}`;

const sourceEndpoint = (edge: Edge) =>
    edge.sourceHandle ? portId(edge.source, 'source', edge.sourceHandle) : edge.source;

const targetEndpoint = (edge: Edge) =>
    edge.targetHandle ? portId(edge.target, 'target', edge.targetHandle) : edge.target;

/** Turns a handle spec into an ELK port pinned to the same spot on the node. */
const toElkPort = (
    nodeId: string,
    handle: SpeciesHandleSpec,
    dims: SpeciesLayoutDims
): ElkPort => {
    const ratio = Math.min(Math.max(handle.offset / 100, 0), 1);
    let x = 0;
    let y = 0;

    switch (handle.position) {
        case Position.Top:
            x = dims.nodeWidth * ratio;
            y = 0;
            break;
        case Position.Bottom:
            x = dims.nodeWidth * ratio;
            y = dims.nodeHeight;
            break;
        case Position.Left:
            x = 0;
            y = dims.nodeHeight * ratio;
            break;
        default:
            x = dims.nodeWidth;
            y = dims.nodeHeight * ratio;
            break;
    }

    // Zero-sized so ELK anchors the port exactly on the handle position.
    return { id: portId(nodeId, handle.type, handle.id), x, y, width: 0, height: 0 };
};

const roundPoint = (point: ElkPoint): Point => ({
    x: Math.round(point.x * 100) / 100,
    y: Math.round(point.y * 100) / 100,
});

const EPS = 0.75;

/**
 * ELK can place a junction a fraction of a pixel off the port it feeds, which
 * shows up as a sub-pixel zigzag. Pull near-equal coordinates onto one line.
 */
const snapAxes = (points: Point[]): Point[] => {
    const result = points.map((point) => ({ ...point }));
    for (let i = 1; i < result.length; i++) {
        if (Math.abs(result[i].x - result[i - 1].x) < EPS) result[i].x = result[i - 1].x;
        if (Math.abs(result[i].y - result[i - 1].y) < EPS) result[i].y = result[i - 1].y;
    }
    return result;
};

/** Drops duplicate and collinear points so the drawn path stays simple. */
const simplify = (rawPoints: Point[]): Point[] => {
    const points = snapAxes(rawPoints);
    const deduped: Point[] = [];
    for (const point of points) {
        const last = deduped[deduped.length - 1];
        if (last && Math.abs(last.x - point.x) < EPS && Math.abs(last.y - point.y) < EPS) continue;
        deduped.push(point);
    }
    const result: Point[] = [];
    for (let i = 0; i < deduped.length; i++) {
        const prev = result[result.length - 1];
        const next = deduped[i + 1];
        if (prev && next) {
            const collinearX =
                Math.abs(prev.x - deduped[i].x) < EPS && Math.abs(deduped[i].x - next.x) < EPS;
            const collinearY =
                Math.abs(prev.y - deduped[i].y) < EPS && Math.abs(deduped[i].y - next.y) < EPS;
            if (collinearX || collinearY) continue;
        }
        result.push(deduped[i]);
    }
    return result;
};

/** Joins a trunk and a branch into one polyline, keeping the corner square. */
const stitch = (trunk: Point[], branch: Point[]): Point[] => {
    if (trunk.length === 0) return branch;
    if (branch.length < 2) return trunk;

    const join = trunk[trunk.length - 1];
    const rest = branch.slice(1).map((point) => ({ ...point }));
    const verticalStart = Math.abs(branch[1].x - branch[0].x) < EPS;
    if (verticalStart) rest[0].x = join.x;
    else rest[0].y = join.y;

    return [...trunk, ...rest];
};

interface Bundle {
    key: string;
    edges: Edge[];
    /** Junction endpoint the trunk runs to, or the branches run from. */
    junctionId: string;
    trunkId: string;
    /** 'source' bundles fan out from one point, 'target' bundles fan in to one. */
    kind: 'source' | 'target';
}

/**
 * Groups edges that leave the same connection point (or arrive at the same one)
 * carrying the same relationship, so they can share a trunk.
 */
const buildBundles = (edges: Edge[]): { bundles: Bundle[]; bundled: Set<string> } => {
    const bySource = new Map<string, Edge[]>();
    for (const edge of edges) {
        const key = `${edge.source}|${edge.sourceHandle ?? ''}|${edge.data?.groupKey ?? ''}`;
        bySource.set(key, [...(bySource.get(key) ?? []), edge]);
    }

    const bundles: Bundle[] = [];
    const bundled = new Set<string>();
    let index = 0;

    for (const [key, list] of bySource) {
        if (list.length < 2) continue;
        bundles.push({
            key,
            edges: list,
            junctionId: `__junction-${index}`,
            trunkId: `__trunk-${index}`,
            kind: 'source',
        });
        index += 1;
        list.forEach((edge) => bundled.add(edge.id));
    }

    // Edges converging on one point get the same treatment, as long as they are
    // not already part of a fan-out bundle.
    const byTarget = new Map<string, Edge[]>();
    for (const edge of edges) {
        if (bundled.has(edge.id)) continue;
        const key = `${edge.target}|${edge.targetHandle ?? ''}|${edge.data?.groupKey ?? ''}`;
        byTarget.set(key, [...(byTarget.get(key) ?? []), edge]);
    }

    for (const [key, list] of byTarget) {
        if (list.length < 2) continue;
        bundles.push({
            key,
            edges: list,
            junctionId: `__junction-${index}`,
            trunkId: `__trunk-${index}`,
            kind: 'target',
        });
        index += 1;
        list.forEach((edge) => bundled.add(edge.id));
    }

    return { bundles, bundled };
};

export interface RoutedSpeciesFlow {
    nodes: Node[];
    edges: Edge[];
    routed: boolean;
}

/**
 * Pass 2: re-run ELK with the grouped connection points as fixed ports and keep
 * the orthogonal routes it computes, so edges bend around nodes they are not
 * related to. Edges that share a connection point and a label are routed through
 * a junction so they travel as one trunk and only split where they must.
 */
export const routeSpeciesFlowEdges = async (
    nodes: Node[],
    edges: Edge[],
    direction: FlowDirection,
    dims: SpeciesLayoutDims
): Promise<RoutedSpeciesFlow> => {
    const { bundles, bundled } = buildBundles(edges);

    const elkEdges: ElkExtendedEdge[] = [];

    for (const edge of edges) {
        if (bundled.has(edge.id)) continue;
        elkEdges.push({
            id: edge.id,
            sources: [sourceEndpoint(edge)],
            targets: [targetEndpoint(edge)],
            labels: elkLabel(edge.id, edgeLabelText(edge)),
        });
    }

    for (const bundle of bundles) {
        const lead = bundle.edges[0];
        const text = edgeLabelText(lead);

        if (bundle.kind === 'source') {
            elkEdges.push({
                id: bundle.trunkId,
                sources: [sourceEndpoint(lead)],
                targets: [bundle.junctionId],
                labels: elkLabel(bundle.trunkId, text),
            });
            for (const edge of bundle.edges) {
                elkEdges.push({
                    id: edge.id,
                    sources: [bundle.junctionId],
                    targets: [targetEndpoint(edge)],
                });
            }
        } else {
            elkEdges.push({
                id: bundle.trunkId,
                sources: [bundle.junctionId],
                targets: [targetEndpoint(lead)],
                labels: elkLabel(bundle.trunkId, text),
            });
            for (const edge of bundle.edges) {
                elkEdges.push({
                    id: edge.id,
                    sources: [sourceEndpoint(edge)],
                    targets: [bundle.junctionId],
                });
            }
        }
    }

    const graph: ElkNode = {
        id: 'root',
        layoutOptions: baseLayoutOptions(direction),
        children: [
            ...nodes.map((node) => {
                const handles = (node.data?.handles ?? []) as SpeciesHandleSpec[];
                return {
                    id: node.id,
                    width: dims.nodeWidth,
                    height: dims.nodeHeight,
                    layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
                    ports: handles.map((handle) => toElkPort(node.id, handle, dims)),
                };
            }),
            // Junctions are point sized, so they only act as a shared bend.
            ...bundles.map((bundle) => ({ id: bundle.junctionId, width: 1, height: 1 })),
        ],
        edges: elkEdges,
    };

    const layout = await elk.layout(graph);

    const positions = new Map<string, Point>();
    layout.children?.forEach((child) => {
        positions.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
    });

    const rawRoutes = new Map<string, { points: Point[]; label?: Point }>();
    layout.edges?.forEach((edge) => {
        const section = edge.sections?.[0];
        if (!section) return;
        const label = edge.labels?.[0];
        rawRoutes.set(edge.id, {
            points: [
                roundPoint(section.startPoint),
                ...(section.bendPoints ?? []).map(roundPoint),
                roundPoint(section.endPoint),
            ],
            label:
                label && typeof label.x === 'number' && typeof label.y === 'number'
                    ? { x: label.x + (label.width ?? 0) / 2, y: label.y + (label.height ?? 0) / 2 }
                    : undefined,
        });
    });

    // One label per bundle: the trunk carries it, the branches stay bare.
    const routes = new Map<string, { points: Point[]; label?: Point; showLabel: boolean }>();

    for (const edge of edges) {
        if (bundled.has(edge.id)) continue;
        const route = rawRoutes.get(edge.id);
        if (!route) continue;
        routes.set(edge.id, {
            points: simplify(route.points),
            label: route.label,
            showLabel: true,
        });
    }

    for (const bundle of bundles) {
        const trunk = rawRoutes.get(bundle.trunkId);
        bundle.edges.forEach((edge, edgeIndex) => {
            const branch = rawRoutes.get(edge.id);
            if (!trunk || !branch) return;
            const points =
                bundle.kind === 'source'
                    ? stitch(trunk.points, branch.points)
                    : stitch(branch.points, trunk.points);
            routes.set(edge.id, {
                points: simplify(points),
                label: trunk.label,
                showLabel: edgeIndex === 0,
            });
        });
    }

    const isHorizontal = direction === 'LR';
    const layoutedNodes = nodes.map((node) => ({
        ...node,
        width: dims.nodeWidth,
        height: dims.nodeHeight,
        position: positions.get(node.id) ?? node.position,
        targetPosition: isHorizontal ? Position.Left : Position.Top,
        sourcePosition: isHorizontal ? Position.Right : Position.Bottom,
    }));

    let routedAny = false;
    const routedEdges = edges.map((edge) => {
        const route = routes.get(edge.id);
        if (!route || route.points.length < 2) return edge;
        routedAny = true;
        return {
            ...edge,
            type: 'speciesFlow',
            data: {
                ...edge.data,
                points: route.points,
                labelPoint: route.label,
                // Bundled edges share one label on the trunk instead of repeating
                // it. The label itself stays on the edge, because grouping keys
                // and colors are derived from it.
                showLabel: route.showLabel,
            },
        };
    });

    return { nodes: layoutedNodes, edges: routedEdges, routed: routedAny };
};
