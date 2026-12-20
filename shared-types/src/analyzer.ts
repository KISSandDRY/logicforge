import { getCatalogItem } from './catalog';
import { analyzeCircuitGraph, extractElectricalNets } from './graphAnalysis';
import { CircuitSimulator } from './simulator';
import type {
  BomItem,
  CircuitDocument,
  EngineeringReport,
  LogicState,
  NetlistEntry,
  TruthTableResult,
  TruthTableRow,
} from './types';

function createUniqueLabelAllocator(): (rawName: string, fallbackPrefix: string) => string {
  const counts = new Map<string, number>();
  return (rawName: string, fallbackPrefix: string): string => {
    const base = rawName.trim() || fallbackPrefix;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}_${seen + 1}`;
  };
}

const SEQUENTIAL_TYPES = new Set<string>([
  'CLOCK',
  'TIMER_555',
  'JK_FLIPFLOP',
  'D_FLIPFLOP',
  'T_FLIPFLOP',
  'REGISTER_4BIT',
  'SHIFT_REG_SIPO',
  'COUNTER_4BIT',
]);

function hasSequentialElements(
  nodes: CircuitDocument['nodes'],
  customDefinitions: CircuitDocument['customDefinitions'],
  visitedIcIds = new Set<string>(),
): boolean {
  const icById = new Map((customDefinitions ?? []).map((ic) => [ic.id, ic]));
  for (const n of nodes) {
    if (SEQUENTIAL_TYPES.has(n.type)) return true;
    if (n.type === 'CUSTOM_IC' && n.properties.customIcId) {
      const ic = icById.get(n.properties.customIcId);
      if (ic && !visitedIcIds.has(ic.id)) {
        visitedIcIds.add(ic.id);
        if (hasSequentialElements(ic.internalCircuit.nodes, customDefinitions, visitedIcIds)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Автоматичний синтезатор таблиці істинності та канонічної ДДНФ (Sum of Products)
 * для довільної цифрової комбінаційної схеми шляхом повного перебору 2^n наборів входів.
 */
export function synthesizeTruthTable(
  doc: Pick<CircuitDocument, 'nodes' | 'edges' | 'customDefinitions'>,
  maxInputs = 6,
): TruthTableResult {
  const safeMaxInputs = Number.isFinite(maxInputs)
    ? Math.max(1, Math.min(8, Math.floor(maxInputs)))
    : 6;

  interface TruthInputChannel {
    kind: 'single' | 'dip';
    nodeId: string;
    bitIndex?: number;
    label: string;
  }

  const allocInputLabel = createUniqueLabelAllocator();
  const allocOutputLabel = createUniqueLabelAllocator();

  const allChannels: TruthInputChannel[] = [];
  for (const n of doc.nodes) {
    if (n.type === 'INPUT_SWITCH' || n.type === 'PUSH_BUTTON') {
      allChannels.push({
        kind: 'single',
        nodeId: n.id,
        label: allocInputLabel(n.properties.label || n.id, 'IN'),
      });
    } else if (n.type === 'DIP_SWITCH_4') {
      const dipBase = (n.properties.label || n.id).trim() || n.id;
      for (let bitIdx = 0; bitIdx < 4; bitIdx++) {
        allChannels.push({
          kind: 'dip',
          nodeId: n.id,
          bitIndex: bitIdx,
          label: allocInputLabel(`${dipBase}_Q${bitIdx}`, 'DIP'),
        });
      }
    }
  }

  const outputNodes = doc.nodes.filter((n) => n.type === 'LED' || n.type === 'PROBE');

  const truncated = allChannels.length > safeMaxInputs;
  const activeInputs = allChannels.slice(0, safeMaxInputs);
  const inputLabels = activeInputs.map((ch) => ({
    nodeId: ch.bitIndex !== undefined ? `${ch.nodeId}::Q${ch.bitIndex}` : ch.nodeId,
    label: ch.label,
  }));

  const outputLabels = outputNodes.map((n) => ({
    nodeId: n.id,
    label: allocOutputLabel(n.properties.label || n.id, 'OUT'),
  }));

  if (activeInputs.length === 0 || outputNodes.length === 0) {
    return {
      inputLabels,
      outputLabels,
      rows: [],
      canonicalSopExpressions: {},
      truncated,
    };
  }

  const totalCombinations = 1 << activeInputs.length;
  const rows: TruthTableRow[] = [];
  const mintermsByOutput: Record<string, string[]> = {};

  for (const out of outputLabels) {
    mintermsByOutput[out.label] = [];
  }

  const sim = new CircuitSimulator(doc);
  for (let mask = 0; mask < totalCombinations; mask++) {
    if (mask > 0) {
      sim.reset();
    }
    const inputRecord: Record<string, LogicState> = {};

    activeInputs.forEach((ch, bitIdx) => {
      const bitPos = activeInputs.length - 1 - bitIdx;
      const bitVal: LogicState = ((mask >> bitPos) & 1) === 1 ? '1' : '0';
      if (ch.kind === 'dip' && ch.bitIndex !== undefined) {
        sim.setDipSwitchBit(ch.nodeId, ch.bitIndex, bitVal);
      } else {
        sim.setInputState(ch.nodeId, bitVal);
      }
      inputRecord[ch.label] = bitVal;
    });

    const snap = sim.settleCombinational(600);
    const outputRecord: Record<string, LogicState> = {};

    outputNodes.forEach((outNode, outIdx) => {
      const outLabel = outputLabels[outIdx].label;
      const pinMap = snap.nodePinStates[outNode.id] ?? {};
      const val = pinMap.IN ?? 'Z';
      outputRecord[outLabel] = val;

      if (val === '1') {
        const literals = activeInputs.map((_inpNode, bitIdx) => {
          const bitPos = activeInputs.length - 1 - bitIdx;
          const isOne = ((mask >> bitPos) & 1) === 1;
          const name = inputLabels[bitIdx].label;
          return isOne ? name : `!${name}`;
        });
        mintermsByOutput[outLabel].push(
          literals.length > 1 ? `(${literals.join(' · ')})` : literals[0],
        );
      }
    });

    rows.push({
      inputs: inputRecord,
      outputs: outputRecord,
    });
  }

  const canonicalSopExpressions: Record<string, string> = {};
  for (const out of outputLabels) {
    const terms = mintermsByOutput[out.label];
    if (terms.length === 0) {
      canonicalSopExpressions[out.label] = '0';
    } else if (terms.length === totalCombinations) {
      canonicalSopExpressions[out.label] = '1';
    } else {
      canonicalSopExpressions[out.label] = terms.join(' + ');
    }
  }

  return {
    inputLabels,
    outputLabels,
    rows,
    canonicalSopExpressions,
    truncated,
  };
}

/**
 * Генератор комплексного інженерного звіту схеми:
 * - Відомість елементів (Bill of Materials - BOM)
 * - Таблиця електричних з'єднань (Netlist)
 * - Статичний часовий аналіз критичного шляху (STA)
 * - Таблиця істинності та канонічні булеві рівняння (для комбінаційних схем)
 */
export function generateEngineeringReport(doc: CircuitDocument): EngineeringReport {
  const sim = new CircuitSimulator(doc);
  const snap = sim.settleCombinational(500);
  const nets = extractElectricalNets(doc.nodes, doc.edges, snap.nodePinStates);
  const timing = analyzeCircuitGraph(doc);

  const bomGrouped = new Map<string, BomItem>();
  for (const node of doc.nodes) {
    const meta = getCatalogItem(node.type);
    const existing = bomGrouped.get(node.type);
    if (existing) {
      existing.quantity += 1;
      existing.designators.push(node.properties.label || node.id);
    } else {
      bomGrouped.set(node.type, {
        type: node.type,
        name: meta.name,
        category: meta.category,
        quantity: 1,
        designators: [node.properties.label || node.id],
        unitDelayNs: node.properties.propagationDelayNs,
      });
    }
  }

  const nodeLabel = (nodeId: string): string => {
    const n = doc.nodes.find((item) => item.id === nodeId);
    return n ? n.properties.label || n.id : nodeId;
  };

  const netlist: NetlistEntry[] = nets.map((net) => ({
    netId: net.netId,
    drivers: net.driverPins.map((d) => `${nodeLabel(d.nodeId)}.${d.pinId}`),
    loads: net.loadPins.map((l) => `${nodeLabel(l.nodeId)}.${l.pinId}`),
    currentState: net.resolvedState,
  }));

  const hasSequentialClock = hasSequentialElements(doc.nodes, doc.customDefinitions);

  const truthTable =
    !hasSequentialClock && timing.isCombinationalAcyclic ? synthesizeTruthTable(doc, 5) : undefined;

  return {
    generatedAt: new Date().toISOString(),
    circuitTitle: doc.metadata.title,
    category: doc.metadata.category,
    totalNodes: doc.nodes.length,
    totalEdges: doc.edges.length,
    totalNets: nets.length,
    bom: Array.from(bomGrouped.values()),
    netlist,
    timing,
    truthTable,
  };
}
