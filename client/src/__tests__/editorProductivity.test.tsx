import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  createNodeFromCatalog,
  formatProbeChannelKey,
  type CircuitDocument,
  type WaveformProbe,
} from '@logicforge/shared-types';
import { PropertyInspector } from '../components/circuit/PropertyInspector';
import { WaveformPanel } from '../components/circuit/WaveformPanel';
import { QuickInsertMenu } from '../components/editor/QuickInsertMenu';
import {
  SHORTCUT_BY_CODE,
  buildQuickInsertItems,
  filterQuickInsertItems,
} from '../constants/editorShortcuts';
import {
  deleteNodesFromDocument,
  extractClipboardSelection,
  getNodesInMarquee,
  pasteClipboardSelection,
  toggleProbeInDocument,
} from '../utils/circuitSelection';

function makeTestDocument(): CircuitDocument {
  const swA = createNodeFromCatalog('INPUT_SWITCH', 'sw_a', { x: 40, y: 40 }, 'A');
  const swB = createNodeFromCatalog('INPUT_SWITCH', 'sw_b', { x: 40, y: 140 }, 'B');
  const and1 = createNodeFromCatalog('AND', 'and_1', { x: 224, y: 80 }, 'AND_1');
  const led1 = createNodeFromCatalog('LED', 'led_1', { x: 400, y: 80 }, 'Y');

  return {
    metadata: {
      schemaVersion: '1.0.0',
      title: 'Selection Test',
      description: 'Test circuit for multi-select, copy/paste, and probes',
      category: 'Тести',
      tags: [],
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    },
    viewport: { panX: 0, panY: 0, zoom: 1, gridSnap: true },
    nodes: [swA, swB, and1, led1],
    edges: [
      {
        id: 'e1',
        sourceNodeId: 'sw_a',
        sourcePinId: 'OUT',
        targetNodeId: 'and_1',
        targetPinId: 'A',
        signalState: '0',
      },
      {
        id: 'e2',
        sourceNodeId: 'sw_b',
        sourcePinId: 'OUT',
        targetNodeId: 'and_1',
        targetPinId: 'B',
        signalState: '0',
      },
      {
        id: 'e3',
        sourceNodeId: 'and_1',
        sourcePinId: 'Y',
        targetNodeId: 'led_1',
        targetPinId: 'IN',
        signalState: '0',
      },
    ],
    probes: [
      {
        id: 'probe_and',
        label: 'AND_1.Y',
        nodeId: 'and_1',
        pinId: 'Y',
        color: '#0b5394',
      },
    ],
  };
}

describe('Editor multi-selection, clipboard, and logic analyzer probes', () => {
  it('selects all nodes intersecting a marquee rectangle regardless of drag direction', () => {
    const doc = makeTestDocument();
    // Reverse drag (bottom-right to top-left) covering sw_a and and_1, excluding sw_b and led_1
    const selected = getNodesInMarquee(doc.nodes, { x1: 260, y1: 110, x2: 50, y2: 30 });
    expect(selected).toEqual(['sw_a', 'and_1']);
  });

  it('deletes multiple selected nodes along with incident edges and attached probes', () => {
    const doc = makeTestDocument();
    const next = deleteNodesFromDocument(doc, ['sw_a', 'and_1']);
    expect(next.nodes.map((n) => n.id)).toEqual(['sw_b', 'led_1']);
    expect(next.edges).toEqual([]);
    expect(next.probes).toBeUndefined();
  });

  it('copies and pastes a multi-node subgraph with internal wires, remapped probes, and unique labels', () => {
    const doc = makeTestDocument();
    const clip = extractClipboardSelection(doc, ['sw_a', 'and_1']);
    expect(clip).not.toBeNull();
    // Only e1 is internal between sw_a and and_1; e2 and e3 connect to unselected nodes
    expect(clip!.edges.map((e) => e.id)).toEqual(['e1']);
    expect(clip!.probes).toHaveLength(1);

    const { nextDoc, pastedNodeIds } = pasteClipboardSelection(doc, clip!, 1);
    expect(pastedNodeIds).toHaveLength(2);
    expect(nextDoc.nodes).toHaveLength(6);
    expect(nextDoc.edges).toHaveLength(4);
    expect(nextDoc.probes).toHaveLength(2);

    const pastedIdSet = new Set(pastedNodeIds);
    const pastedEdge = nextDoc.edges[3];
    expect(pastedIdSet.has(pastedEdge.sourceNodeId)).toBe(true);
    expect(pastedIdSet.has(pastedEdge.targetNodeId)).toBe(true);

    // Pasted nodes receive grid-snapped +32 offset and unique labels
    const origAnd = doc.nodes.find((n) => n.id === 'and_1')!;
    const pastedAnd = nextDoc.nodes.find((n) => pastedIdSet.has(n.id) && n.type === 'AND')!;
    expect(pastedAnd.position.x).toBe(origAnd.position.x + 32);
    expect(pastedAnd.position.y).toBe(origAnd.position.y + 32);
    expect(pastedAnd.properties.label).not.toBe(origAnd.properties.label);
  });

  it('toggles intermediate probes cleanly on and off for a node pin', () => {
    const doc = makeTestDocument();
    const added = toggleProbeInDocument(doc, {
      nodeId: 'sw_b',
      pinId: 'OUT',
      defaultLabel: 'B.Q',
    });
    expect(added.action).toBe('added');
    expect(added.nextDoc.probes).toHaveLength(2);

    const removed = toggleProbeInDocument(added.nextDoc, {
      nodeId: 'sw_b',
      pinId: 'OUT',
      defaultLabel: 'B.Q',
    });
    expect(removed.action).toBe('removed');
    expect(removed.nextDoc.probes).toHaveLength(1);
  });

  it('renders custom probe channels, probe mode toggle, and remove buttons in WaveformPanel', () => {
    const probes: WaveformProbe[] = [
      { id: 'p1', label: 'XOR1.Y', nodeId: 'xor_1', pinId: 'Y', color: '#0b5394' },
    ];
    const probeKey = formatProbeChannelKey(probes[0]);
    const html = renderToStaticMarkup(
      <WaveformPanel
        samples={[
          { timeNs: 0, signals: { 'A (Q)': '0', [probeKey]: '0' } },
          { timeNs: 25, signals: { 'A (Q)': '1', [probeKey]: '1' } },
        ]}
        currentTimeNs={25}
        probes={probes}
        isProbeMode
        onToggleProbeMode={() => {}}
        onRemoveProbe={() => {}}
      />,
    );

    expect(html).toContain('data-testid="waveform-probe-toggle"');
    expect(html).toContain('data-testid="waveform-probe-channel"');
    expect(html).toContain('data-testid="remove-probe-p1"');
    expect(html).toContain('XOR1.Y');
  });

  it('renders multi-selection actions in PropertyInspector when multiple nodes are selected', () => {
    const doc = makeTestDocument();
    const html = renderToStaticMarkup(
      <PropertyInspector
        node={null}
        selectedNodes={[doc.nodes[0], doc.nodes[2]]}
        onCopySelectedNodes={() => {}}
        onDuplicateSelectedNodes={() => {}}
        onDeleteSelectedNodes={() => {}}
        onClearSelection={() => {}}
      />,
    );

    expect(html).toContain('data-testid="inspector-multi-selection"');
    expect(html).toContain('2 ел.');
    expect(html).toContain('Копіювати');
    expect(html).toContain('Видалити обрані (2)');
  });

  it('filters components by type, IC code, and Ukrainian label for quick-insert menu and shortcuts', () => {
    expect(SHORTCUT_BY_CODE.get('KeyA')?.type).toBe('AND');
    expect(SHORTCUT_BY_CODE.get('KeyI')?.type).toBe('INPUT_SWITCH');
    expect(SHORTCUT_BY_CODE.get('KeyO')?.type).toBe('LED');
    expect(SHORTCUT_BY_CODE.get('KeyX')?.type).toBe('XOR');

    const items = buildQuickInsertItems([]);
    const xorMatches = filterQuickInsertItems(items, 'xor');
    expect(xorMatches[0]?.type).toBe('XOR');

    const timerMatches = filterQuickInsertItems(items, '555');
    expect(timerMatches.some((i) => i.type === 'TIMER_555')).toBe(true);

    const menuHtml = renderToStaticMarkup(
      <QuickInsertMenu
        clientX={120}
        clientY={140}
        customIcs={[]}
        onSelect={() => {}}
        onClose={() => {}}
      />,
    );
    expect(menuHtml).toContain('data-testid="quick-insert-menu"');
    expect(menuHtml).toContain('data-testid="quick-insert-search"');
    expect(menuHtml).toContain('data-testid="quick-insert-item-AND"');
  });
});
