import React from 'react';
import { BaseEdge } from 'reactflow';
import type { EdgeProps } from 'reactflow';

interface RoutePoint {
    x: number;
    y: number;
}

const CORNER_RADIUS = 12;

const isFiniteNumber = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value);

/**
 * Keeps the ELK route but snaps its first/last segment onto the endpoints React
 * Flow reports, so the line stays attached when a node is dragged.
 */
const alignEndpoints = (
    points: RoutePoint[],
    sourceX: number,
    sourceY: number,
    targetX: number,
    targetY: number
): RoutePoint[] => {
    const result = points.map((point) => ({ ...point }));

    if (result.length >= 2 && isFiniteNumber(sourceX) && isFiniteNumber(sourceY)) {
        const verticalStart = Math.abs(result[1].x - result[0].x) < 0.5;
        if (verticalStart) result[1].x = sourceX;
        else result[1].y = sourceY;
        result[0] = { x: sourceX, y: sourceY };
    }

    const last = result.length - 1;
    if (result.length >= 2 && isFiniteNumber(targetX) && isFiniteNumber(targetY)) {
        const verticalEnd = Math.abs(result[last].x - result[last - 1].x) < 0.5;
        if (verticalEnd) result[last - 1].x = targetX;
        else result[last - 1].y = targetY;
        result[last] = { x: targetX, y: targetY };
    }

    return result;
};

/** Polyline with rounded corners, mirroring the look of smoothstep edges. */
const buildRoundedPath = (points: RoutePoint[], radius = CORNER_RADIUS): string => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x},${points[0].y}`;

    let path = `M ${points[0].x},${points[0].y}`;

    for (let i = 1; i < points.length - 1; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        const next = points[i + 1];

        const inLength = Math.hypot(curr.x - prev.x, curr.y - prev.y);
        const outLength = Math.hypot(next.x - curr.x, next.y - curr.y);
        const r = Math.min(radius, inLength / 2, outLength / 2);

        if (r < 1) {
            path += ` L ${curr.x},${curr.y}`;
            continue;
        }

        const inX = curr.x - ((curr.x - prev.x) / inLength) * r;
        const inY = curr.y - ((curr.y - prev.y) / inLength) * r;
        const outX = curr.x + ((next.x - curr.x) / outLength) * r;
        const outY = curr.y + ((next.y - curr.y) / outLength) * r;

        path += ` L ${inX},${inY} Q ${curr.x},${curr.y} ${outX},${outY}`;
    }

    const end = points[points.length - 1];
    path += ` L ${end.x},${end.y}`;
    return path;
};

/** Midpoint of the polyline, used when ELK gives us no label position. */
const midpointOf = (points: RoutePoint[]): RoutePoint => {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    let walked = 0;
    for (let i = 1; i < points.length; i++) {
        const segment = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
        if (walked + segment >= total / 2) {
            const remaining = total / 2 - walked;
            const ratio = segment === 0 ? 0 : remaining / segment;
            return {
                x: points[i - 1].x + (points[i].x - points[i - 1].x) * ratio,
                y: points[i - 1].y + (points[i].y - points[i - 1].y) * ratio,
            };
        }
        walked += segment;
    }
    return points[Math.floor(points.length / 2)];
};

/**
 * Draws the orthogonal route ELK computed for this edge. ELK routes around
 * unrelated nodes, which the built-in edge types cannot do.
 */
const SpeciesFlowEdge: React.FC<EdgeProps> = ({
    sourceX,
    sourceY,
    targetX,
    targetY,
    label,
    labelStyle,
    labelShowBg,
    labelBgStyle,
    labelBgPadding,
    labelBgBorderRadius,
    style,
    markerEnd,
    markerStart,
    interactionWidth,
    data,
}) => {
    const points = (data?.points ?? []) as RoutePoint[];
    const aligned = alignEndpoints(points, sourceX, sourceY, targetX, targetY);
    const path = buildRoundedPath(aligned);
    const labelPoint = (data?.labelPoint as RoutePoint | undefined) ?? midpointOf(aligned);

    // Edges bundled onto a shared trunk let the first one carry the label, so the
    // same text is not repeated on every line in the bundle.
    const showLabel = data?.showLabel !== false;

    return (
        <BaseEdge
            path={path}
            labelX={labelPoint?.x}
            labelY={labelPoint?.y}
            label={showLabel ? label : undefined}
            labelStyle={labelStyle}
            labelShowBg={labelShowBg}
            labelBgStyle={labelBgStyle}
            labelBgPadding={labelBgPadding}
            labelBgBorderRadius={labelBgBorderRadius}
            style={style}
            markerEnd={markerEnd}
            markerStart={markerStart}
            interactionWidth={interactionWidth}
        />
    );
};

export { SpeciesFlowEdge };
