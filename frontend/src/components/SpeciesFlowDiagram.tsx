import React, { useEffect, useCallback, useMemo, useState } from 'react';
import ReactFlow, { 
    Background, 
    Controls, 
    MiniMap,
    MarkerType,
    Handle,
    Position,
    useNodesState,
    useEdgesState,
    useUpdateNodeInternals,
    ReactFlowProvider,
    Panel
} from 'reactflow';
import type { Node, Edge } from 'reactflow';
import 'reactflow/dist/style.css';
import { 
    Box, 
    Typography, 
    Avatar, 
    Paper, 
    IconButton, 
    Tooltip, 
    useTheme, 
    alpha,
    ToggleButton,
    ToggleButtonGroup,
    Chip,
    CircularProgress
} from '@mui/material';
import { 
    Visibility as ViewIcon, 
    AddCircleOutline as ExpandIcon,
    RemoveCircleOutline as CollapseIcon,
    VerticalAlignBottom as VerticalIcon,
    SwapHoriz as HorizontalIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { fetchSpeciesFlow } from '../utils/speciesApi';
import type { SpeciesFlow } from '../utils/speciesApi';
import { resolveShortcodes } from '../constants/media';
import {
    buildSpeciesGroupColors,
    groupSpeciesFlowConnections
} from '../utils/speciesFlowGrouping';
import { layoutSpeciesFlowNodes, routeSpeciesFlowEdges } from '../utils/speciesFlowLayout';
import { SpeciesFlowEdge } from './SpeciesFlowEdge';
import type { SpeciesEdgeGroup, SpeciesHandleSpec } from '../utils/speciesFlowGrouping';

interface SpeciesFlowDiagramProps {
    data: SpeciesFlow;
    storyId: string;
    targetSpeciesId: number;
}

interface SpeciesNodeData {
    id: number;
    name: string;
    pictureUrl?: string;
    isTarget: boolean;
    storyId: string;
    isExpanded?: boolean;
    isInitial?: boolean;
    isHighlighted?: boolean;
    isDimmed?: boolean;
    handles?: SpeciesHandleSpec[];
    onToggle: (id: number, isExpanded: boolean) => void;
    onNavigate: (id: number) => void;
}

const nodeWidth = 220;
const nodeHeight = 80;

/** Fallback connection points, only used by edges without a grouped handle. */
const DEFAULT_HANDLES: { id: string; type: 'source' | 'target'; position: Position }[] = [
    { id: 'default-source-bottom', type: 'source', position: Position.Bottom },
    { id: 'default-target-top', type: 'target', position: Position.Top },
    { id: 'default-source-right', type: 'source', position: Position.Right },
    { id: 'default-target-left', type: 'target', position: Position.Left },
];

const isVerticalSide = (position: Position) =>
    position === Position.Top || position === Position.Bottom;

/** Paints an edge, its label and its arrows with the color of its relationship group. */
const applyGroupStyle = (edge: Edge): Edge => {
    const color = edge.data?.groupColor as string | undefined;
    if (!color) return edge;
    return {
        ...edge,
        style: { ...edge.style, stroke: color, strokeWidth: 2 },
        labelStyle: { ...edge.labelStyle, fill: color, fontWeight: 700, fontSize: 10 },
        markerEnd: typeof edge.markerEnd === 'object' ? { ...edge.markerEnd, color } : edge.markerEnd,
        markerStart: typeof edge.markerStart === 'object' ? { ...edge.markerStart, color } : edge.markerStart,
    };
};

const SpeciesNode = ({ data }: { data: SpeciesNodeData }) => {
    const theme = useTheme();
    const isTarget = data.isTarget;

    return (
        <Paper 
            elevation={isTarget ? 6 : 2}
            sx={{ 
                p: 1.5, 
                width: nodeWidth, 
                height: nodeHeight,
                display: 'flex', 
                alignItems: 'center', 
                gap: 1.5,
                border: '2px solid',
                borderColor: isTarget 
                    ? theme.palette.primary.main 
                    : data.isHighlighted 
                        ? alpha(theme.palette.primary.main, 0.6)
                        : theme.palette.divider,
                bgcolor: isTarget 
                    ? alpha(theme.palette.primary.main, 0.08) 
                    : theme.palette.background.paper,
                borderRadius: 3,
                position: 'relative',
                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                opacity: data.isDimmed ? 0.4 : 1,
                transform: data.isHighlighted ? 'scale(1.02)' : 'scale(1)',
                boxShadow: isTarget 
                    ? `0 0 15px ${alpha(theme.palette.primary.main, 0.3)}`
                    : data.isHighlighted
                        ? `0 0 10px ${alpha(theme.palette.primary.main, 0.2)}`
                        : theme.shadows[2],
                '&:hover': {
                    borderColor: theme.palette.primary.main,
                    boxShadow: `0 8px 24px ${alpha(theme.palette.common.black, 0.15)}`,
                    transform: 'translateY(-2px) scale(1.02)',
                    zIndex: 10
                },
                '&:hover .node-actions': { opacity: 1 }
            }}
        >
            {DEFAULT_HANDLES.map((handle) => (
                <Handle
                    key={handle.id}
                    id={handle.id}
                    type={handle.type}
                    position={handle.position}
                    style={{ visibility: 'hidden' }}
                />
            ))}

            {(data.handles ?? []).map((handle) => (
                <Handle
                    key={`${handle.type}-${handle.id}`}
                    id={handle.id}
                    type={handle.type}
                    position={handle.position}
                    title={handle.label}
                    style={{
                        width: 9,
                        height: 9,
                        borderRadius: 5,
                        background: handle.color,
                        border: `2px solid ${theme.palette.background.paper}`,
                        opacity: data.isDimmed ? 0.35 : 0.9,
                        ...(isVerticalSide(handle.position)
                            ? { left: `${handle.offset}%` }
                            : { top: `${handle.offset}%` })
                    }}
                />
            ))}
            
            <Avatar 
                src={data.pictureUrl ? resolveShortcodes(data.pictureUrl) : undefined}
                sx={{ 
                    width: 48, 
                    height: 48, 
                    bgcolor: isTarget ? 'primary.main' : alpha(theme.palette.primary.main, 0.1),
                    color: isTarget ? 'white' : 'primary.main',
                    border: `2px solid ${isTarget ? 'white' : alpha(theme.palette.primary.main, 0.2)}`,
                    boxShadow: 1,
                    fontSize: '1.25rem',
                    fontWeight: 700
                }}
            >
                {!data.pictureUrl && data.name.charAt(0)}
            </Avatar>
            
            <Box sx={{ flexGrow: 1, overflow: 'hidden' }}>
                <Typography 
                    variant="subtitle1" 
                    noWrap 
                    sx={{ 
                        fontWeight: isTarget ? 700 : 600, 
                        fontSize: '0.9rem',
                        color: isTarget ? 'primary.main' : 'text.primary',
                        lineHeight: 1.2
                    }}
                >
                    {data.name}
                </Typography>
                {isTarget && (
                    <Chip 
                        label="Primary" 
                        size="small" 
                        color="primary" 
                        sx={{ height: 16, fontSize: '0.65rem', fontWeight: 700, mt: 0.5 }} 
                    />
                )}
            </Box>

            <Box 
                className="node-actions nodrag" 
                sx={{ 
                    display: 'flex', 
                    flexDirection: 'column',
                    opacity: 0, 
                    transition: '0.2s',
                    position: 'absolute',
                    top: -10,
                    right: -10,
                    bgcolor: theme.palette.background.paper,
                    borderRadius: 2,
                    boxShadow: 3,
                    border: `1px solid ${theme.palette.divider}`,
                    p: 0.5,
                    gap: 0.5,
                    zIndex: 20
                }}
            >
                <Tooltip title={data.isExpanded ? "Collapse Connections" : "Expand Connections"}>
                    <IconButton 
                        size="small" 
                        onClick={(e) => {
                            e.stopPropagation();
                            data.onToggle(data.id, !!data.isExpanded);
                        }}
                        sx={{ color: data.isExpanded ? 'secondary.main' : 'primary.main' }}
                    >
                        {data.isExpanded ? <CollapseIcon fontSize="small" /> : <ExpandIcon fontSize="small" />}
                    </IconButton>
                </Tooltip>
                <Tooltip title="View Details">
                    <IconButton 
                        size="small" 
                        onClick={(e) => {
                            e.stopPropagation();
                            data.onNavigate(data.id);
                        }}
                    >
                        <ViewIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
            </Box>
        </Paper>
    );
};

const nodeTypes = {
    speciesNode: SpeciesNode,
};

const edgeTypes = {
    speciesFlow: SpeciesFlowEdge,
};



const SpeciesFlowDiagramInner: React.FC<SpeciesFlowDiagramProps> = ({ data, storyId, targetSpeciesId }) => {
    const theme = useTheme();
    const navigate = useNavigate();
    const [nodes, setNodes, onNodesChange] = useNodesState([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState([]);
    const [loading, setLoading] = useState(false);
    const [direction, setDirection] = useState<'TB' | 'LR'>('TB');
    const [hoveredNode, setHoveredNode] = useState<string | null>(null);
    const [edgeGroups, setEdgeGroups] = useState<SpeciesEdgeGroup[]>([]);
    const updateNodeInternals = useUpdateNodeInternals();
    const groupColorsRef = React.useRef<Map<string, string>>(new Map());

    /** Palette used to give each relationship label its own color. */
    const groupPalette = useMemo(() => [
        theme.palette.primary.main,
        theme.palette.secondary.main,
        theme.palette.success.main,
        theme.palette.warning.main,
        theme.palette.info.main,
        theme.palette.error.main,
    ], [theme]);

    const handleToggleRef = React.useRef<(id: number, isExpanded: boolean) => Promise<void>>(async () => {});

    const updateGraphLayout = useCallback(async (newNodes: Node[], newEdges: Edge[], dir: 'TB' | 'LR' = direction) => {
        setLoading(true);
        try {
            const dims = { nodeWidth, nodeHeight };

            // Pass 1: place the nodes so we know where every neighbour sits.
            const layoutedNodes = await layoutSpeciesFlowNodes(newNodes, newEdges, dir, dims);

            // Bundle connections that share a label and a direction onto one connection
            // point per node side, and keep unrelated connections on separate points.
            const groupColors = buildSpeciesGroupColors(newEdges, groupPalette, groupColorsRef.current);
            groupColorsRef.current = groupColors;
            const grouped = groupSpeciesFlowConnections(
                layoutedNodes,
                newEdges,
                dir,
                groupColors,
                dims
            );

            // Pass 2: re-run ELK with those connection points pinned as ports and keep
            // its orthogonal routes, so edges bend around nodes they are not related to.
            const routed = await routeSpeciesFlowEdges(grouped.nodes, grouped.edges, dir, dims);

            setNodes(routed.nodes);
            setEdges(routed.edges.map(applyGroupStyle));
            setEdgeGroups(grouped.groups);
        } catch (err) {
            console.error('Layout failed', err);
        } finally {
            setLoading(false);
        }
    }, [direction, setNodes, setEdges, groupPalette]);

    const handleToggle = useCallback(async (speciesId: number, isExpanded: boolean) => {
        if (isExpanded) {
            // Collapse logic
            const updatedNodes = nodes.map(n => 
                n.id === speciesId.toString() ? { ...n, data: { ...n.data, isExpanded: false } } : n
            );

            const legitNodes = new Set<string>();
            const queue: string[] = [];

            updatedNodes.forEach(n => {
                if (n.data.isInitial || n.id === targetSpeciesId.toString()) {
                    legitNodes.add(n.id);
                    queue.push(n.id);
                }
            });

            while (queue.length > 0) {
                const currId = queue.shift()!;
                const currNode = updatedNodes.find(n => n.id === currId);
                
                if (currNode && currNode.data.isExpanded) {
                    for (const edge of edges) {
                        if (edge.source === currId && !legitNodes.has(edge.target)) {
                            legitNodes.add(edge.target);
                            queue.push(edge.target);
                        } else if (edge.target === currId && !legitNodes.has(edge.source)) {
                            legitNodes.add(edge.source);
                            queue.push(edge.source);
                        }
                    }
                }
            }

            const finalNodes = updatedNodes.filter(n => legitNodes.has(n.id));
            const finalEdges = edges.filter(e => 
                legitNodes.has(e.source) && legitNodes.has(e.target)
            );

            // If no nodes or edges were removed, just update the expansion state without re-layout
            if (finalNodes.length === nodes.length && finalEdges.length === edges.length) {
                setNodes(updatedNodes);
            } else {
                await updateGraphLayout(finalNodes, finalEdges);
            }
            return;
        }

        try {
            setLoading(true);
            const flow = await fetchSpeciesFlow([speciesId]);
            
            const existingIds = new Set(nodes.map(n => n.id));
            const existingEdgeIds = new Set(edges.map(e => e.id));

            const newNodesData = flow.nodes.filter(n => !existingIds.has(n.id.toString()));
            const newEdgesData = flow.edges.filter(e => !existingEdgeIds.has(`e-${e.id}`));

            const updatedNodes = nodes.map(n => 
                n.id === speciesId.toString() ? { ...n, data: { ...n.data, isExpanded: true } } : n
            );

            // If no new nodes or edges were added, just update the expansion state without re-layout
            if (newNodesData.length === 0 && newEdgesData.length === 0) {
                setNodes(updatedNodes);
                setLoading(false);
                return;
            }

            const newNodes = newNodesData.map(n => ({
                id: n.id.toString(),
                type: 'speciesNode',
                data: { 
                    ...n, 
                    storyId, 
                    isTarget: n.id === targetSpeciesId,
                    isExpanded: false,
                    isInitial: false,
                    onToggle: (id: number, exp: boolean) => handleToggleRef.current(id, exp),
                    onNavigate: (id: number) => navigate(`/world/${storyId}?category=Species%20%26%20Nature&id=${id}`)
                },
                position: { x: 0, y: 0 }
            }));
            
            const combinedNodes = [...updatedNodes, ...newNodes];
            
            const newEdges = newEdgesData.map(e => ({
                id: `e-${e.id}`,
                source: e.sourceSpeciesId.toString(),
                target: e.targetSpeciesId.toString(),
                label: e.label,
                data: { isBidirectional: e.isBidirectional },
                animated: true,
                type: 'smoothstep',
                labelStyle: { fill: theme.palette.text.primary, fontWeight: 600, fontSize: 10 },
                labelBgPadding: [6, 3] as [number, number],
                labelBgBorderRadius: 4,
                labelBgStyle: { fill: theme.palette.background.paper, fillOpacity: 0.8 },
                markerEnd: { type: MarkerType.ArrowClosed, color: theme.palette.primary.main, width: 20, height: 20 },
                markerStart: e.isBidirectional ? { type: MarkerType.ArrowClosed, color: theme.palette.primary.main, width: 20, height: 20, orient: 'auto-start-reverse' } : undefined,
                style: { stroke: alpha(theme.palette.primary.main, 0.5), strokeWidth: 2 },
            }));
            
            const combinedEdges = [...edges, ...newEdges];
            await updateGraphLayout(combinedNodes, combinedEdges);
        } catch (err) {
            console.error('Failed to expand species flow', err);
        } finally {
            setLoading(false);
        }
    }, [nodes, edges, targetSpeciesId, setNodes, updateGraphLayout, storyId, navigate, theme.palette.text.primary, theme.palette.background.paper, theme.palette.primary.main]);

    useEffect(() => {
        handleToggleRef.current = handleToggle;
    }, [handleToggle]);

    useEffect(() => {
        if (data) {
            const initialNodes: Node[] = data.nodes.map((s) => ({
                id: s.id.toString(),
                type: 'speciesNode',
                data: { 
                    ...s, 
                    storyId, 
                    isTarget: s.id === targetSpeciesId,
                    isExpanded: false,
                    isInitial: true,
                    onToggle: (id: number, exp: boolean) => handleToggleRef.current(id, exp),
                    onNavigate: (id: number) => navigate(`/world/${storyId}?category=Species%20%26%20Nature&id=${id}`)
                },
                position: { x: 0, y: 0 },
            }));

            const initialEdges: Edge[] = data.edges.map(e => ({
                id: `e-${e.id}`,
                source: e.sourceSpeciesId.toString(),
                target: e.targetSpeciesId.toString(),
                label: e.label,
                data: { isBidirectional: e.isBidirectional },
                animated: true,
                type: 'smoothstep',
                labelStyle: { fill: theme.palette.text.primary, fontWeight: 600, fontSize: 10 },
                labelBgPadding: [6, 3] as [number, number],
                labelBgBorderRadius: 4,
                labelBgStyle: { fill: theme.palette.background.paper, fillOpacity: 0.8 },
                markerEnd: { type: MarkerType.ArrowClosed, color: theme.palette.primary.main, width: 20, height: 20 },
                markerStart: e.isBidirectional ? { type: MarkerType.ArrowClosed, color: theme.palette.primary.main, width: 20, height: 20, orient: 'auto-start-reverse' } : undefined,
                style: { stroke: alpha(theme.palette.primary.main, 0.5), strokeWidth: 2 },
            }));

            updateGraphLayout(initialNodes, initialEdges);
        }
    }, [data, storyId, targetSpeciesId, updateGraphLayout, navigate, theme]);

    // Connection points are recomputed on every layout, so React Flow needs to
    // re-measure the handles of a node whenever they move.
    const nodeIdsRef = React.useRef<string[]>([]);
    nodeIdsRef.current = nodes.map(n => n.id);
    const handleSignature = useMemo(
        () => nodes
            .map(n => {
                const specs = (n.data?.handles ?? []) as SpeciesHandleSpec[];
                const parts = specs.map(h => h.type + ':' + h.id + ':' + Math.round(h.offset));
                return n.id + '#' + parts.join(',');
            })
            .join('|'),
        [nodes]
    );

    useEffect(() => {
        if (nodeIdsRef.current.length > 0) {
            updateNodeInternals(nodeIdsRef.current);
        }
    }, [handleSignature, updateNodeInternals]);

    // Highlighting logic
    const onNodeMouseEnter = useCallback((_: React.MouseEvent, node: Node) => {
        setHoveredNode(node.id);
    }, []);

    const onNodeMouseLeave = useCallback(() => {
        setHoveredNode(null);
    }, []);

    const highlightedEdges = useMemo(() => {
        if (!hoveredNode) return edges;
        return edges.map(edge => {
            const isConnected = edge.source === hoveredNode || edge.target === hoveredNode;
            const groupColor = (edge.data?.groupColor as string | undefined) ?? theme.palette.primary.main;
            return {
                ...edge,
                animated: isConnected,
                style: {
                    ...edge.style,
                    // Keep the group color while hovering so bundles stay recognizable.
                    stroke: isConnected ? groupColor : alpha(groupColor, 0.12),
                    strokeWidth: isConnected ? 3 : 1,
                    zIndex: isConnected ? 10 : 0
                },
                labelStyle: {
                    ...edge.labelStyle,
                    fill: isConnected ? groupColor : alpha(groupColor, 0.25)
                }
            };
        });
    }, [edges, hoveredNode, theme]);

    const highlightedNodes = useMemo(() => {
        if (!hoveredNode) return nodes;
        
        const connectedNodeIds = new Set<string>([hoveredNode]);
        edges.forEach(edge => {
            if (edge.source === hoveredNode) connectedNodeIds.add(edge.target);
            if (edge.target === hoveredNode) connectedNodeIds.add(edge.source);
        });

        return nodes.map(node => ({
            ...node,
            data: {
                ...node.data,
                isHighlighted: node.id === hoveredNode,
                isDimmed: !connectedNodeIds.has(node.id)
            }
        }));
    }, [nodes, edges, hoveredNode]);

    return (
        <Box 
            sx={{ 
                width: '100%', 
                height: 600, 
                bgcolor: alpha(theme.palette.background.paper, 0.5), 
                borderRadius: 4, 
                overflow: 'hidden', 
                border: `1px solid ${theme.palette.divider}`,
                position: 'relative',
                boxShadow: '0 4px 20px rgba(0,0,0,0.05)',
                '& .react-flow__controls': {
                    display: 'flex',
                    flexDirection: 'row',
                    gap: 1,
                    bgcolor: alpha(theme.palette.background.paper, 0.9),
                    backdropFilter: 'blur(8px)',
                    p: 0.5,
                    borderRadius: 2,
                    border: `1px solid ${theme.palette.divider}`,
                    boxShadow: 4,
                },
                '& .react-flow__controls-button': {
                    bgcolor: 'transparent',
                    border: 'none',
                    borderBottom: 'none',
                    color: theme.palette.text.secondary,
                    transition: '0.2s',
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 1,
                    '&:hover': {
                        bgcolor: alpha(theme.palette.primary.main, 0.1),
                        color: theme.palette.primary.main,
                    },
                    '& svg': {
                        fill: 'currentColor',
                    }
                }
            }}
        >
            {loading && (
                <Box sx={{ 
                    position: 'absolute', 
                    top: 0, left: 0, right: 0, bottom: 0, 
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    bgcolor: alpha(theme.palette.background.paper, 0.7),
                    zIndex: 1000,
                    backdropFilter: 'blur(4px)'
                }}>
                    <CircularProgress color="primary" />
                </Box>
            )}
            
            <ReactFlow
                nodes={highlightedNodes}
                edges={highlightedEdges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onNodeMouseEnter={onNodeMouseEnter}
                onNodeMouseLeave={onNodeMouseLeave}
                fitView
                zoomOnScroll={true}
                fitViewOptions={{ padding: 0.2 }}
                minZoom={0.1}
                maxZoom={2}
            >
                <Background 
                    color={theme.palette.divider} 
                    gap={20} 
                    size={1} 
                />
                
                {edgeGroups.length > 0 && (
                    <Panel position="top-left">
                        <Paper
                            elevation={4}
                            sx={{
                                p: 1,
                                borderRadius: 2,
                                maxWidth: 240,
                                bgcolor: alpha(theme.palette.background.paper, 0.9),
                                backdropFilter: 'blur(8px)',
                                border: `1px solid ${theme.palette.divider}`,
                            }}
                        >
                            <Typography
                                variant="caption"
                                sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 0.5 }}
                            >
                                Relationship groups
                            </Typography>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                {edgeGroups.map(group => (
                                    <Box key={group.key} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                        <Box
                                            sx={{
                                                width: 14,
                                                height: 3,
                                                borderRadius: 2,
                                                bgcolor: group.color,
                                                flexShrink: 0
                                            }}
                                        />
                                        <Typography variant="caption" noWrap sx={{ color: 'text.primary' }}>
                                            {group.label}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                                            ({group.edgeCount})
                                        </Typography>
                                    </Box>
                                ))}
                            </Box>
                        </Paper>
                    </Panel>
                )}

                <Panel position="top-right">
                    <Box sx={{ display: 'flex', gap: 1 }}>
                        <Paper 
                            elevation={4} 
                            sx={{ 
                                p: 0.5, 
                                display: 'flex', 
                                gap: 0.5, 
                                borderRadius: 2,
                                bgcolor: alpha(theme.palette.background.paper, 0.9),
                                backdropFilter: 'blur(8px)',
                                border: `1px solid ${theme.palette.divider}`,
                            }}
                        >
                            <ToggleButtonGroup
                                value={direction}
                                exclusive
                                onChange={(_, val) => {
                                    if (val) {
                                        setDirection(val);
                                        updateGraphLayout(nodes, edges, val);
                                    }
                                }}
                                size="small"
                                sx={{
                                    '& .MuiToggleButton-root': {
                                        border: 'none',
                                        color: theme.palette.text.secondary,
                                        '&.Mui-selected': {
                                            bgcolor: alpha(theme.palette.primary.main, 0.15),
                                            color: theme.palette.primary.main,
                                        }
                                    }
                                }}
                            >
                                <ToggleButton value="TB" aria-label="Vertical Layout">
                                    <Tooltip title="Vertical Layout"><VerticalIcon fontSize="small" /></Tooltip>
                                </ToggleButton>
                                <ToggleButton value="LR" aria-label="Horizontal Layout">
                                    <Tooltip title="Horizontal Layout"><HorizontalIcon fontSize="small" /></Tooltip>
                                </ToggleButton>
                            </ToggleButtonGroup>
                        </Paper>
                    </Box>
                </Panel>

                <Controls 
                    showInteractive={false} 
                    style={{ 
                        display: 'flex', 
                        flexDirection: 'row',
                        bottom: 10,
                        left: 10,
                        margin: 0
                    }}
                />
                <MiniMap 
                    nodeColor={(n) => {
                        if (n.data?.isTarget) return theme.palette.primary.main;
                        return alpha(theme.palette.text.disabled, 0.3);
                    }}
                    maskColor={alpha(theme.palette.background.default, 0.7)}
                    style={{ 
                        height: 120, 
                        width: 160,
                        borderRadius: 12, 
                        border: `1px solid ${theme.palette.divider}`,
                        backgroundColor: theme.palette.background.paper,
                    }}
                />
            </ReactFlow>
        </Box>
    );
};

/** The store hooks used for handle re-measurement need a provider above them. */
const SpeciesFlowDiagram: React.FC<SpeciesFlowDiagramProps> = (props) => (
    <ReactFlowProvider>
        <SpeciesFlowDiagramInner {...props} />
    </ReactFlowProvider>
);

export { SpeciesFlowDiagram };
