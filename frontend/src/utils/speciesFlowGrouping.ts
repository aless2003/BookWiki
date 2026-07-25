import { Position } from 'reactflow';
import type { Edge, Node } from 'reactflow';

export type FlowDirection = 'TB' | 'LR';

export interface SpeciesHandleSpec {
    /** Unique handle id within the node (per handle type). */
    id: string;
    type: 'source' | 'target';
    position: Position;
    /** Offset along the node side, in percent (0-100). */
    offset: number;
    color: string;
    /** Human readable relationship label this connection point carries. */
    label: string;
}

export interface SpeciesEdgeGroup {
    key: string;
    label: string;
    color: string;
    edgeCount: number;
}

export interface GroupedSpeciesFlow {
    nodes: Node[];
    edges: Edge[];
    groups: SpeciesEdgeGroup[];
}

export const UNLABELED_GROUP_LABEL = 'Related';

const normalizeLabel = (label: unknown): string => {
    const text = typeof label === 'string' ? label.trim() : '';
    return text.length > 0 ? text : UNLABELED_GROUP_LABEL;
};

const labelKey = (label: string): string => label.toLowerCase();

export const speciesEdgeGroupKey = (edge: Edge): string =>
    `${labelKey(normalizeLabel(edge.label))}|${edge.data?.isBidirectional ? 'bi' : 'uni'}`;

/**
 * Deterministic label -> color mapping so the same relationship keeps its color
 * across re-layouts and expansions.
 */
export const buildSpeciesGroupColors = (
    edges: Edge[],
    palette: string[],
    existing?: Map<string, string>
): Map<string, string> => {
    // Reuse already assigned colors so a relationship keeps its color when the
    // graph is expanded, collapsed or re-laid out.
    const colors = new Map<string, string>(existing);
    const keys = Array.from(new Set(edges.map(speciesEdgeGroupKey))).sort();
    for (const key of keys) {
        if (colors.has(key)) continue;
        colors.set(key, palette[colors.size % palette.length]);
    }
    return colors;
};

const nodeCenter = (node: Node, fallbackWidth: number, fallbackHeight: number) => {
    const width = typeof node.width === 'number' ? node.width : fallbackWidth;
    const height = typeof node.height === 'number' ? node.height : fallbackHeight;
    return {
        x: (node.position?.x ?? 0) + width / 2,
        y: (node.position?.y ?? 0) + height / 2,
    };
};

/** Which side of `node` an edge towards `neighbor` should leave from / arrive at. */
const resolveSide = (
    node: { x: number; y: number },
    neighbor: { x: number; y: number },
    direction: FlowDirection,
    role: 'source' | 'target'
): Position => {
    const dx = neighbor.x - node.x;
    const dy = neighbor.y - node.y;
    const threshold = 8;

    if (direction === 'TB') {
        if (Math.abs(dy) > threshold) return dy > 0 ? Position.Bottom : Position.Top;
        if (Math.abs(dx) > threshold) return dx > 0 ? Position.Right : Position.Left;
        return role === 'source' ? Position.Bottom : Position.Top;
    }

    if (Math.abs(dx) > threshold) return dx > 0 ? Position.Right : Position.Left;
    if (Math.abs(dy) > threshold) return dy > 0 ? Position.Bottom : Position.Top;
    return role === 'source' ? Position.Right : Position.Left;
};

/** Self loops must not start and end on the same connection point. */
const selfLoopSide = (direction: FlowDirection, role: 'source' | 'target'): Position => {
    if (direction === 'TB') return role === 'source' ? Position.Right : Position.Top;
    return role === 'source' ? Position.Bottom : Position.Left;
};

/** Sorting the slots along a side by their neighbours keeps crossings low. */
const crossAxisOf = (side: Position, point: { x: number; y: number }): number =>
    side === Position.Top || side === Position.Bottom ? point.x : point.y;

interface Slot {
    nodeId: string;
    role: 'source' | 'target';
    side: Position;
    groupKey: string;
    label: string;
    color: string;
    edgeIds: string[];
    crossSum: number;
    handleId: string;
    offset: number;
}

/**
 * Assigns connection points (handles) so that:
 * - edges sharing a label *and* a direction on the same node side share one point (bundled), and
 * - unrelated edges never share a point.
 */
export const groupSpeciesFlowConnections = (
    nodes: Node[],
    edges: Edge[],
    direction: FlowDirection,
    groupColors: Map<string, string>,
    dims: { nodeWidth: number; nodeHeight: number }
): GroupedSpeciesFlow => {
    const centers = new Map<string, { x: number; y: number }>();
    nodes.forEach((node) => {
        centers.set(node.id, nodeCenter(node, dims.nodeWidth, dims.nodeHeight));
    });

    const slots = new Map<string, Slot>();
    const edgeSlots = new Map<string, { source?: string; target?: string }>();

    const register = (
        nodeId: string,
        neighborId: string,
        role: 'source' | 'target',
        edge: Edge
    ): void => {
        const self = nodeId === neighborId;
        const own = centers.get(nodeId);
        const other = centers.get(neighborId);
        if (!own || !other) return;

        const side = self ? selfLoopSide(direction, role) : resolveSide(own, other, direction, role);
        const groupKey = speciesEdgeGroupKey(edge);
        const label = normalizeLabel(edge.label);
        const slotKey = `${nodeId}|${role}|${side}|${groupKey}`;

        let slot = slots.get(slotKey);
        if (!slot) {
            slot = {
                nodeId,
                role,
                side,
                groupKey,
                label,
                color: groupColors.get(groupKey) ?? '#888888',
                edgeIds: [],
                crossSum: 0,
                handleId: '',
                offset: 50,
            };
            slots.set(slotKey, slot);
        }
        slot.edgeIds.push(edge.id);
        slot.crossSum += crossAxisOf(side, other);

        const entry = edgeSlots.get(edge.id) ?? {};
        entry[role] = slotKey;
        edgeSlots.set(edge.id, entry);
    };

    edges.forEach((edge) => {
        register(edge.source, edge.target, 'source', edge);
        register(edge.target, edge.source, 'target', edge);
    });

    // Spread the slots of each node side evenly and give each one a stable handle id.
    const bySide = new Map<string, Slot[]>();
    slots.forEach((slot) => {
        const key = `${slot.nodeId}|${slot.side}`;
        const list = bySide.get(key) ?? [];
        list.push(slot);
        bySide.set(key, list);
    });

    bySide.forEach((list) => {
        list.sort((a, b) => {
            const aMean = a.crossSum / a.edgeIds.length;
            const bMean = b.crossSum / b.edgeIds.length;
            if (aMean !== bMean) return aMean - bMean;
            return a.groupKey.localeCompare(b.groupKey);
        });
        list.forEach((slot, index) => {
            slot.offset = ((index + 1) / (list.length + 1)) * 100;
            slot.handleId = `${slot.role === 'source' ? 's' : 't'}-${slot.side}-${index}`;
        });
    });

    const handlesByNode = new Map<string, SpeciesHandleSpec[]>();
    slots.forEach((slot) => {
        const list = handlesByNode.get(slot.nodeId) ?? [];
        list.push({
            id: slot.handleId,
            type: slot.role,
            position: slot.side,
            offset: slot.offset,
            color: slot.color,
            label: slot.label,
        });
        handlesByNode.set(slot.nodeId, list);
    });

    const groupedNodes = nodes.map((node) => ({
        ...node,
        data: {
            ...node.data,
            handles: handlesByNode.get(node.id) ?? [],
        },
    }));

    const groupedEdges = edges.map((edge) => {
        const entry = edgeSlots.get(edge.id);
        const sourceSlot = entry?.source ? slots.get(entry.source) : undefined;
        const targetSlot = entry?.target ? slots.get(entry.target) : undefined;
        const groupKey = speciesEdgeGroupKey(edge);
        const color = groupColors.get(groupKey) ?? '#888888';

        return {
            ...edge,
            sourceHandle: sourceSlot?.handleId ?? null,
            targetHandle: targetSlot?.handleId ?? null,
            data: {
                ...edge.data,
                groupKey,
                groupColor: color,
                groupLabel: normalizeLabel(edge.label),
            },
        };
    });

    const groupCounts = new Map<string, SpeciesEdgeGroup>();
    edges.forEach((edge) => {
        const key = speciesEdgeGroupKey(edge);
        const existing = groupCounts.get(key);
        if (existing) {
            existing.edgeCount += 1;
            return;
        }
        groupCounts.set(key, {
            key,
            label: normalizeLabel(edge.label),
            color: groupColors.get(key) ?? '#888888',
            edgeCount: 1,
        });
    });

    return {
        nodes: groupedNodes,
        edges: groupedEdges,
        groups: Array.from(groupCounts.values()).sort((a, b) => a.label.localeCompare(b.label)),
    };
};
