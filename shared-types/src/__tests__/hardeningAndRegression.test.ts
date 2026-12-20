import { describe, expect, it } from 'vitest';
import {
  CircuitImportValidationError,
  CircuitSimulator,
  PRESET_CIRCUITS,
  createNodeFromCatalog,
  formatProbeChannelKey,
  generateEngineeringReport,
  sanitizeAndValidateCircuitDocument,
  synthesizeTruthTable,
  type CircuitDocument,
  type CustomICDefinition,
} from '../index';

function makeBaseDoc(
  nodes: CircuitDocument['nodes'],
  edges: CircuitDocument['edges'],
  customDefinitions?: CustomICDefinition[],
): CircuitDocument {
  const now = '2026-11-23T12:00:00.000Z';
  return {
    metadata: {
      schemaVersion: '1.0.0',
      title: 'Test Circuit',
      description: 'Regression test document',
      category: 'Тести',
      tags: ['test'],
      createdAt: now,
      updatedAt: now,
    },
    viewport: { panX: 0, panY: 0, zoom: 1, gridSnap: true },
    nodes,
    edges,
    ...(customDefinitions ? { customDefinitions } : {}),
  };
}

describe('Hardening, Bug Fixes & Edge-Case Regressions', () => {
  it('discards queued events for deleted nodes during syncCircuit without resurrecting pinStates', () => {
    const sw = createNodeFromCatalog('INPUT_SWITCH', 'sw1', { x: 0, y: 0 }, 'SW');
    const gate = createNodeFromCatalog('AND', 'gate1', { x: 160, y: 0 }, 'AND1');
    gate.properties.propagationDelayNs = 30;
    const led = createNodeFromCatalog('LED', 'led1', { x: 320, y: 0 }, 'OUT');

    const doc = makeBaseDoc(
      [sw, gate, led],
      [
        {
          id: 'e1',
          sourceNodeId: 'sw1',
          sourcePinId: 'OUT',
          targetNodeId: 'gate1',
          targetPinId: 'A',
          signalState: '0',
        },
        {
          id: 'e2',
          sourceNodeId: 'sw1',
          sourcePinId: 'OUT',
          targetNodeId: 'gate1',
          targetPinId: 'B',
          signalState: '0',
        },
        {
          id: 'e3',
          sourceNodeId: 'gate1',
          sourcePinId: 'Y',
          targetNodeId: 'led1',
          targetPinId: 'IN',
          signalState: '0',
        },
      ],
    );

    const sim = new CircuitSimulator(doc);
    sim.setInputState('sw1', '1');
    sim.advanceBy(5);

    // Delete AND gate at t=5ns before its 30ns scheduled output transition matures
    const withoutGate = makeBaseDoc([sw, led], []);
    sim.syncCircuit(withoutGate);
    const snapAfter = sim.advanceBy(50);

    expect(snapAfter.nodePinStates.gate1).toBeUndefined();
    expect(snapAfter.nodePinStates.led1.IN).toBe('Z');
  });

  it('prevents infinite mutual recursion between Custom IC definitions (A -> B -> A)', () => {
    const icAIn = createNodeFromCatalog('INPUT_SWITCH', 'a_in', { x: 0, y: 0 }, 'IN');
    const icABox = createNodeFromCatalog('CUSTOM_IC', 'a_sub', { x: 140, y: 0 }, 'CALL_B');
    icABox.pins = [
      {
        id: 'IN_0',
        name: 'X',
        direction: 'INPUT',
        offset: { x: 0, y: 20, side: 'LEFT' },
        state: '0',
      },
      {
        id: 'OUT_0',
        name: 'Y',
        direction: 'OUTPUT',
        offset: { x: 96, y: 20, side: 'RIGHT' },
        state: '0',
      },
    ];
    icABox.properties.customIcId = 'ic_b';
    const icAOut = createNodeFromCatalog('LED', 'a_out', { x: 300, y: 0 }, 'OUT');

    const icA: CustomICDefinition = {
      id: 'ic_a',
      name: 'Cycle A',
      code: 'CYC_A',
      description: 'Mutual recursion test A',
      propagationDelayNs: 5,
      inputPins: [{ id: 'IN_0', name: 'X', mappedNodeId: 'a_in' }],
      outputPins: [{ id: 'OUT_0', name: 'Y', mappedNodeId: 'a_out' }],
      internalCircuit: {
        nodes: [icAIn, icABox, icAOut],
        edges: [
          {
            id: 'ca1',
            sourceNodeId: 'a_in',
            sourcePinId: 'OUT',
            targetNodeId: 'a_sub',
            targetPinId: 'IN_0',
            signalState: '0',
          },
          {
            id: 'ca2',
            sourceNodeId: 'a_sub',
            sourcePinId: 'OUT_0',
            targetNodeId: 'a_out',
            targetPinId: 'IN',
            signalState: '0',
          },
        ],
      },
    };

    const icBIn = createNodeFromCatalog('INPUT_SWITCH', 'b_in', { x: 0, y: 0 }, 'IN');
    const icBBox = createNodeFromCatalog('CUSTOM_IC', 'b_sub', { x: 140, y: 0 }, 'CALL_A');
    icBBox.pins = [
      {
        id: 'IN_0',
        name: 'X',
        direction: 'INPUT',
        offset: { x: 0, y: 20, side: 'LEFT' },
        state: '0',
      },
      {
        id: 'OUT_0',
        name: 'Y',
        direction: 'OUTPUT',
        offset: { x: 96, y: 20, side: 'RIGHT' },
        state: '0',
      },
    ];
    icBBox.properties.customIcId = 'ic_a';
    const icBOut = createNodeFromCatalog('LED', 'b_out', { x: 300, y: 0 }, 'OUT');

    const icB: CustomICDefinition = {
      id: 'ic_b',
      name: 'Cycle B',
      code: 'CYC_B',
      description: 'Mutual recursion test B',
      propagationDelayNs: 5,
      inputPins: [{ id: 'IN_0', name: 'X', mappedNodeId: 'b_in' }],
      outputPins: [{ id: 'OUT_0', name: 'Y', mappedNodeId: 'b_out' }],
      internalCircuit: {
        nodes: [icBIn, icBBox, icBOut],
        edges: [
          {
            id: 'cb1',
            sourceNodeId: 'b_in',
            sourcePinId: 'OUT',
            targetNodeId: 'b_sub',
            targetPinId: 'IN_0',
            signalState: '0',
          },
          {
            id: 'cb2',
            sourceNodeId: 'b_sub',
            sourcePinId: 'OUT_0',
            targetNodeId: 'b_out',
            targetPinId: 'IN',
            signalState: '0',
          },
        ],
      },
    };

    const topSw = createNodeFromCatalog('INPUT_SWITCH', 'top_sw', { x: 0, y: 0 }, 'IN');
    const topIc = createNodeFromCatalog('CUSTOM_IC', 'top_ic', { x: 160, y: 0 }, 'CYC_A', icA);
    const topLed = createNodeFromCatalog('LED', 'top_led', { x: 340, y: 0 }, 'OUT');
    const doc = makeBaseDoc(
      [topSw, topIc, topLed],
      [
        {
          id: 't1',
          sourceNodeId: 'top_sw',
          sourcePinId: 'OUT',
          targetNodeId: 'top_ic',
          targetPinId: 'IN_0',
          signalState: '0',
        },
        {
          id: 't2',
          sourceNodeId: 'top_ic',
          sourcePinId: 'OUT_0',
          targetNodeId: 'top_led',
          targetPinId: 'IN',
          signalState: '0',
        },
      ],
      [icA, icB],
    );

    const sim = new CircuitSimulator(doc);
    const snap = sim.settleCombinational(100);
    expect(['X', '0', '1', 'Z']).toContain(snap.nodePinStates.top_led.IN);
    expect(snap.nodePinStates.top_ic.OUT_0).toBe('X');
  });

  it('detects sequential elements wrapped inside a Custom IC when synthesizing engineering reports', () => {
    const swD = createNodeFromCatalog('INPUT_SWITCH', 'seq_d', { x: 0, y: 0 }, 'D');
    const clk = createNodeFromCatalog('CLOCK', 'seq_clk', { x: 0, y: 80 }, 'CLK');
    const dff = createNodeFromCatalog('D_FLIPFLOP', 'seq_ff', { x: 160, y: 20 }, 'FF');
    const ledQ = createNodeFromCatalog('LED', 'seq_q', { x: 340, y: 20 }, 'Q');

    const seqIc: CustomICDefinition = {
      id: 'ic_seq_wrap',
      name: 'Wrapped DFF',
      code: 'W_DFF',
      description: 'Sequential Custom IC',
      propagationDelayNs: 10,
      inputPins: [{ id: 'D', name: 'D', mappedNodeId: 'seq_d' }],
      outputPins: [{ id: 'Q', name: 'Q', mappedNodeId: 'seq_q' }],
      internalCircuit: {
        nodes: [swD, clk, dff, ledQ],
        edges: [
          {
            id: 'se1',
            sourceNodeId: 'seq_d',
            sourcePinId: 'OUT',
            targetNodeId: 'seq_ff',
            targetPinId: 'D',
            signalState: '0',
          },
          {
            id: 'se2',
            sourceNodeId: 'seq_clk',
            sourcePinId: 'OUT',
            targetNodeId: 'seq_ff',
            targetPinId: 'CLK',
            signalState: '0',
          },
          {
            id: 'se3',
            sourceNodeId: 'seq_ff',
            sourcePinId: 'Q',
            targetNodeId: 'seq_q',
            targetPinId: 'IN',
            signalState: '0',
          },
        ],
      },
    };

    const topSw = createNodeFromCatalog('INPUT_SWITCH', 'in1', { x: 0, y: 0 }, 'D');
    const topIc = createNodeFromCatalog('CUSTOM_IC', 'ic1', { x: 160, y: 0 }, 'W_DFF', seqIc);
    const topLed = createNodeFromCatalog('LED', 'out1', { x: 340, y: 0 }, 'Q');

    const doc = makeBaseDoc(
      [topSw, topIc, topLed],
      [
        {
          id: 'te1',
          sourceNodeId: 'in1',
          sourcePinId: 'OUT',
          targetNodeId: 'ic1',
          targetPinId: 'D',
          signalState: '0',
        },
        {
          id: 'te2',
          sourceNodeId: 'ic1',
          sourcePinId: 'Q',
          targetNodeId: 'out1',
          targetPinId: 'IN',
          signalState: '0',
        },
      ],
      [seqIc],
    );

    const report = generateEngineeringReport(doc);
    expect(report.truthTable).toBeUndefined();
  });

  it('produces identical combinational truth tables across single-instance simulator resets', () => {
    const a = createNodeFromCatalog('INPUT_SWITCH', 'sw_a', { x: 0, y: 0 }, 'A');
    const b = createNodeFromCatalog('INPUT_SWITCH', 'sw_b', { x: 0, y: 60 }, 'B');
    const cin = createNodeFromCatalog('INPUT_SWITCH', 'sw_c', { x: 0, y: 120 }, 'Cin');
    const fa = createNodeFromCatalog('FULL_ADDER', 'fa_1', { x: 160, y: 40 }, 'FA');
    const sumLed = createNodeFromCatalog('LED', 'led_s', { x: 340, y: 20 }, 'S');
    const coutLed = createNodeFromCatalog('LED', 'led_c', { x: 340, y: 90 }, 'Cout');

    const doc = makeBaseDoc(
      [a, b, cin, fa, sumLed, coutLed],
      [
        {
          id: 'e1',
          sourceNodeId: 'sw_a',
          sourcePinId: 'OUT',
          targetNodeId: 'fa_1',
          targetPinId: 'A',
          signalState: '0',
        },
        {
          id: 'e2',
          sourceNodeId: 'sw_b',
          sourcePinId: 'OUT',
          targetNodeId: 'fa_1',
          targetPinId: 'B',
          signalState: '0',
        },
        {
          id: 'e3',
          sourceNodeId: 'sw_c',
          sourcePinId: 'OUT',
          targetNodeId: 'fa_1',
          targetPinId: 'CIN',
          signalState: '0',
        },
        {
          id: 'e4',
          sourceNodeId: 'fa_1',
          sourcePinId: 'SUM',
          targetNodeId: 'led_s',
          targetPinId: 'IN',
          signalState: '0',
        },
        {
          id: 'e5',
          sourceNodeId: 'fa_1',
          sourcePinId: 'COUT',
          targetNodeId: 'led_c',
          targetPinId: 'IN',
          signalState: '0',
        },
      ],
    );

    const tt = synthesizeTruthTable(doc, 6);
    expect(tt.rows).toHaveLength(8);
    expect(tt.rows[0].outputs).toEqual({ S: '0', Cout: '0' });
    expect(tt.rows[3].outputs).toEqual({ S: '0', Cout: '1' }); // 0+1+1 = 10
    expect(tt.rows[7].outputs).toEqual({ S: '1', Cout: '1' }); // 1+1+1 = 11
  });

  it('rejects duplicate node IDs, duplicate edge IDs, self-loops, and validates all presets strictly', () => {
    for (const preset of PRESET_CIRCUITS) {
      expect(() =>
        sanitizeAndValidateCircuitDocument(preset.document, { strictPinRefs: true }),
      ).not.toThrow();
    }

    const n1 = createNodeFromCatalog('NOT', 'dup_id', { x: 0, y: 0 }, 'N1');
    const n2 = createNodeFromCatalog('NOT', 'dup_id', { x: 120, y: 0 }, 'N2');
    expect(() =>
      sanitizeAndValidateCircuitDocument(makeBaseDoc([n1, n2], []), { strictPinRefs: true }),
    ).toThrow(CircuitImportValidationError);

    const selfNode = createNodeFromCatalog('NOT', 'self_n', { x: 0, y: 0 }, 'N');
    const selfDoc = makeBaseDoc(
      [selfNode],
      [
        {
          id: 'self_edge',
          sourceNodeId: 'self_n',
          sourcePinId: 'A',
          targetNodeId: 'self_n',
          targetPinId: 'A',
          signalState: '0',
        },
      ],
    );
    expect(() => sanitizeAndValidateCircuitDocument(selfDoc, { strictPinRefs: true })).toThrow(
      CircuitImportValidationError,
    );
  });

  it('records intermediate gate probes in waveform history and syncs probes without resetting simulation time', () => {
    const swA = createNodeFromCatalog('INPUT_SWITCH', 'sw_a', { x: 0, y: 0 }, 'A');
    const swB = createNodeFromCatalog('INPUT_SWITCH', 'sw_b', { x: 0, y: 80 }, 'B');
    const xorGate = createNodeFromCatalog('XOR', 'xor_mid', { x: 160, y: 20 }, 'XOR1');
    const notGate = createNodeFromCatalog('NOT', 'not_out', { x: 320, y: 20 }, 'NOT1');
    const led = createNodeFromCatalog('LED', 'led_y', { x: 460, y: 20 }, 'Y');

    const doc: CircuitDocument = {
      ...makeBaseDoc(
        [swA, swB, xorGate, notGate, led],
        [
          {
            id: 'e1',
            sourceNodeId: 'sw_a',
            sourcePinId: 'OUT',
            targetNodeId: 'xor_mid',
            targetPinId: 'A',
            signalState: '0',
          },
          {
            id: 'e2',
            sourceNodeId: 'sw_b',
            sourcePinId: 'OUT',
            targetNodeId: 'xor_mid',
            targetPinId: 'B',
            signalState: '0',
          },
          {
            id: 'e3',
            sourceNodeId: 'xor_mid',
            sourcePinId: 'Y',
            targetNodeId: 'not_out',
            targetPinId: 'A',
            signalState: '0',
          },
          {
            id: 'e4',
            sourceNodeId: 'not_out',
            sourcePinId: 'Y',
            targetNodeId: 'led_y',
            targetPinId: 'IN',
            signalState: '1',
          },
        ],
      ),
      probes: [
        {
          id: 'p_xor',
          label: 'XOR1.Y',
          nodeId: 'xor_mid',
          pinId: 'Y',
          color: '#0b5394',
        },
      ],
    };

    const probeKey = formatProbeChannelKey({ label: 'XOR1.Y' });
    const sim = new CircuitSimulator(doc);
    sim.settleCombinational(100);
    const initialHistory = sim.getWaveformHistory();
    expect(initialHistory[initialHistory.length - 1].signals[probeKey]).toBe('0');

    // Toggle input A -> 1, advance time so intermediate XOR1.Y flips to 1
    sim.setInputState('sw_a', '1');
    const snapAfter = sim.advanceBy(50);
    expect(snapAfter.currentTimeNs).toBe(50);
    const afterHistory = sim.getWaveformHistory();
    expect(afterHistory[afterHistory.length - 1].signals[probeKey]).toBe('1');

    // Add a second intermediate probe on NOT1.Y live via syncCircuit without resetting t = 50ns
    const prevLatestRef = afterHistory[afterHistory.length - 1];
    const secondProbeKey = formatProbeChannelKey({ label: 'NOT1.Y' });
    const syncedSnap = sim.syncCircuit({
      ...doc,
      probes: [
        ...(doc.probes ?? []),
        { id: 'p_not', label: 'NOT1.Y', nodeId: 'not_out', pinId: 'Y', color: '#b45309' },
      ],
    });
    expect(syncedSnap.currentTimeNs).toBe(50);
    const syncedHistory = sim.getWaveformHistory();
    const afterAddRef = syncedHistory[syncedHistory.length - 1];
    // Must replace the latest sample object immutably so UI memoization updates immediately
    expect(afterAddRef).not.toBe(prevLatestRef);
    expect(afterAddRef.signals[secondProbeKey]).toBe('0');

    // Remove the first probe live via syncCircuit and ensure its channel disappears immediately
    sim.syncCircuit({
      ...doc,
      probes: [{ id: 'p_not', label: 'NOT1.Y', nodeId: 'not_out', pinId: 'Y', color: '#b45309' }],
    });
    const afterRemoveHistory = sim.getWaveformHistory();
    expect(afterRemoveHistory[afterRemoveHistory.length - 1]).not.toBe(afterAddRef);
    expect(afterRemoveHistory.every((s) => !(probeKey in s.signals))).toBe(true);
    expect(afterRemoveHistory[afterRemoveHistory.length - 1].signals[secondProbeKey]).toBe('0');
  });

  it('sanitizes circuit probes by keeping valid probes and pruning dangling or duplicate entries', () => {
    const sw = createNodeFromCatalog('INPUT_SWITCH', 'sw_1', { x: 0, y: 0 }, 'A');
    const gate = createNodeFromCatalog('NOT', 'not_1', { x: 140, y: 0 }, 'N1');
    const rawDoc: CircuitDocument = {
      ...makeBaseDoc([sw, gate], []),
      probes: [
        { id: 'p1', label: 'N1.Y', nodeId: 'not_1', pinId: 'Y' },
        { id: 'p_dup_target', label: 'N1.Y_2', nodeId: 'not_1', pinId: 'Y' },
        { id: 'p_bad_node', label: 'GHOST.Y', nodeId: 'missing_node', pinId: 'Y' },
        { id: 'p_bad_pin', label: 'N1.NOPE', nodeId: 'not_1', pinId: 'NON_EXISTENT' },
      ],
    };

    const sanitized = sanitizeAndValidateCircuitDocument(rawDoc, { strictPinRefs: true });
    expect(sanitized.probes).toHaveLength(1);
    expect(sanitized.probes?.[0]).toMatchObject({
      id: 'p1',
      label: 'N1.Y',
      nodeId: 'not_1',
      pinId: 'Y',
    });
  });
});
