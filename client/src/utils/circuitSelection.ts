import type {
  CircuitDocument,
  CircuitEdgeData,
  CircuitNodeData,
  WaveformProbe,
} from '@logicforge/shared-types';

export interface WorldRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CircuitClipboardPayload {
  nodes: CircuitNodeData[];
  edges: CircuitEdgeData[];
  probes: WaveformProbe[];
}

const PROBE_PALETTE = ['#0b5394', '#b45309', '#6d28d9', '#0f766e', '#be123c', '#1d4ed8'];

export function pickNextProbeColor(existingProbes: WaveformProbe[] | undefined): string {
  const count = existingProbes?.length ?? 0;
  return PROBE_PALETTE[count % PROBE_PALETTE.length];
}

export function normalizeWorldRect(rect: WorldRect) {
  const minX = Math.min(rect.x1, rect.x2);
  const maxX = Math.max(rect.x1, rect.x2);
  const minY = Math.min(rect.y1, rect.y2);
  const maxY = Math.max(rect.y1, rect.y2);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Повертає ідентифікатори усіх вузлів, габаритні прямокутники яких перетинаються з рамкою виділення.
 */
export function getNodesInMarquee(nodes: CircuitNodeData[], rect: WorldRect): string[] {
  const { minX, minY, maxX, maxY } = normalizeWorldRect(rect);
  const selected: string[] = [];
  for (const node of nodes) {
    const nx1 = node.position.x;
    const ny1 = node.position.y;
    const nx2 = node.position.x + node.width;
    const ny2 = node.position.y + node.height;
    if (nx1 <= maxX && nx2 >= minX && ny1 <= maxY && ny2 >= minY) {
      selected.push(node.id);
    }
  }
  return selected;
}

/**
 * Видаляє множину вузлів разом з усіма прилеглими провідниками та прикріпленими зондами.
 */
export function deleteNodesFromDocument(
  doc: CircuitDocument,
  nodeIdsToRemove: Iterable<string>,
): CircuitDocument {
  const removeSet = new Set(nodeIdsToRemove);
  if (removeSet.size === 0) return doc;

  const nextNodes = doc.nodes.filter((n) => !removeSet.has(n.id));
  if (nextNodes.length === doc.nodes.length) return doc;

  const nextEdges = doc.edges.filter(
    (e) => !removeSet.has(e.sourceNodeId) && !removeSet.has(e.targetNodeId),
  );
  const nextProbes = doc.probes?.filter((p) => !removeSet.has(p.nodeId));

  return {
    ...doc,
    nodes: nextNodes,
    edges: nextEdges,
    probes: nextProbes && nextProbes.length > 0 ? nextProbes : undefined,
  };
}

/**
 * Вирізає копію обраних вузлів, усіх внутрішніх провідників між ними та зондів на цих вузлах.
 */
export function extractClipboardSelection(
  doc: CircuitDocument,
  selectedNodeIds: string[],
): CircuitClipboardPayload | null {
  if (selectedNodeIds.length === 0) return null;
  const selectedSet = new Set(selectedNodeIds);
  const nodes = doc.nodes
    .filter((n) => selectedSet.has(n.id))
    .map((n) => ({
      ...n,
      position: { ...n.position },
      properties: {
        ...n.properties,
        dipSwitchStates: n.properties.dipSwitchStates
          ? ([...n.properties.dipSwitchStates] as typeof n.properties.dipSwitchStates)
          : undefined,
      },
      pins: n.pins.map((p) => ({ ...p, offset: { ...p.offset } })),
    }));
  if (nodes.length === 0) return null;

  const edges = doc.edges
    .filter((e) => selectedSet.has(e.sourceNodeId) && selectedSet.has(e.targetNodeId))
    .map((e) => ({
      ...e,
      waypoints: e.waypoints?.map((w) => ({ ...w })),
    }));

  const probes = (doc.probes ?? []).filter((p) => selectedSet.has(p.nodeId)).map((p) => ({ ...p }));

  return { nodes, edges, probes };
}

function makeUniqueLabel(baseLabel: string, usedLabels: Set<string>): string {
  const cleanBase = baseLabel.trim() || 'EL';
  const match = cleanBase.match(/^(.*?)(?:_(\d+))?$/);
  const stem = match?.[1] || cleanBase;
  let counter = match?.[2] ? Number(match[2]) + 1 : 2;
  let candidate = `${stem}_${counter}`;
  while (usedLabels.has(candidate)) {
    counter += 1;
    candidate = `${stem}_${counter}`;
  }
  usedLabels.add(candidate);
  return candidate;
}

/**
 * Вставляє скопійовану групу вузлів та внутрішніх з'єднань із новими унікальними ID та зміщенням.
 */
export function pasteClipboardSelection(
  doc: CircuitDocument,
  clipboard: CircuitClipboardPayload,
  pasteCount = 1,
): { nextDoc: CircuitDocument; pastedNodeIds: string[] } {
  const step = Math.max(1, pasteCount) * 32;
  const snap = (v: number) => (doc.viewport.gridSnap ? Math.round(v / 8) * 8 : Math.round(v));
  const nonce = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  const usedLabels = new Set(doc.nodes.map((n) => n.properties.label));
  const idMap = new Map<string, string>();
  const pastedNodes: CircuitNodeData[] = [];

  clipboard.nodes.forEach((orig, idx) => {
    const newId = `n_${orig.type.toLowerCase()}_${nonce}_${idx}`;
    idMap.set(orig.id, newId);
    const nextLabel = makeUniqueLabel(orig.properties.label, usedLabels);
    pastedNodes.push({
      ...orig,
      id: newId,
      position: {
        x: snap(orig.position.x + step),
        y: snap(orig.position.y + step),
      },
      properties: {
        ...orig.properties,
        label: nextLabel,
        dipSwitchStates: orig.properties.dipSwitchStates
          ? ([...orig.properties.dipSwitchStates] as typeof orig.properties.dipSwitchStates)
          : undefined,
      },
      pins: orig.pins.map((p) => ({ ...p, offset: { ...p.offset } })),
    });
  });

  const pastedEdges: CircuitEdgeData[] = [];
  clipboard.edges.forEach((origEdge, idx) => {
    const newSource = idMap.get(origEdge.sourceNodeId);
    const newTarget = idMap.get(origEdge.targetNodeId);
    if (!newSource || !newTarget) return;
    pastedEdges.push({
      ...origEdge,
      id: `e_${nonce}_${idx}`,
      sourceNodeId: newSource,
      targetNodeId: newTarget,
      waypoints: origEdge.waypoints?.map((w) => ({
        x: snap(w.x + step),
        y: snap(w.y + step),
      })),
    });
  });

  const existingProbes = doc.probes ?? [];
  const usedProbeLabels = new Set(existingProbes.map((p) => p.label));
  const pastedProbes: WaveformProbe[] = [];
  clipboard.probes.forEach((origProbe, idx) => {
    const newNodeId = idMap.get(origProbe.nodeId);
    if (!newNodeId) return;
    const pastedNode = pastedNodes.find((n) => n.id === newNodeId);
    const pin = pastedNode?.pins.find((p) => p.id === origProbe.pinId);
    const rawLabel =
      pastedNode && pin ? `${pastedNode.properties.label}.${pin.name}` : origProbe.label;
    const uniqueLabel = usedProbeLabels.has(rawLabel)
      ? makeUniqueLabel(rawLabel, usedProbeLabels)
      : (usedProbeLabels.add(rawLabel), rawLabel);
    pastedProbes.push({
      id: `probe_${nonce}_${idx}`,
      label: uniqueLabel,
      nodeId: newNodeId,
      pinId: origProbe.pinId,
      color: pickNextProbeColor([...existingProbes, ...pastedProbes]),
    });
  });

  const nextProbes = [...existingProbes, ...pastedProbes];

  return {
    nextDoc: {
      ...doc,
      nodes: [...doc.nodes, ...pastedNodes],
      edges: [...doc.edges, ...pastedEdges],
      probes: nextProbes.length > 0 ? nextProbes : undefined,
    },
    pastedNodeIds: pastedNodes.map((n) => n.id),
  };
}

/**
 * Додає або знімає зонд логічного аналізатора на заданій парі (nodeId, pinId).
 */
export function toggleProbeInDocument(
  doc: CircuitDocument,
  target: { nodeId: string; pinId: string; defaultLabel: string },
): { nextDoc: CircuitDocument; action: 'added' | 'removed'; label: string } {
  const existing = doc.probes ?? [];
  const found = existing.find((p) => p.nodeId === target.nodeId && p.pinId === target.pinId);
  if (found) {
    const remaining = existing.filter((p) => p.id !== found.id);
    return {
      nextDoc: {
        ...doc,
        probes: remaining.length > 0 ? remaining : undefined,
      },
      action: 'removed',
      label: found.label,
    };
  }

  const usedLabels = new Set(existing.map((p) => p.label));
  const label = usedLabels.has(target.defaultLabel)
    ? makeUniqueLabel(target.defaultLabel, usedLabels)
    : target.defaultLabel;

  const newProbe: WaveformProbe = {
    id: `probe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    label,
    nodeId: target.nodeId,
    pinId: target.pinId,
    color: pickNextProbeColor(existing),
  };

  return {
    nextDoc: {
      ...doc,
      probes: [...existing, newProbe],
    },
    action: 'added',
    label: newProbe.label,
  };
}
