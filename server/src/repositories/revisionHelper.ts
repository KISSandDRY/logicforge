import {
  analyzeCircuitGraph,
  type CircuitDetailDTO,
  type CircuitDocument,
} from '@logicforge/shared-types';
import type { UpdateCircuitInput } from './types';

/**
 * Спільний конструктор параметрів оновлення схеми при відновленні історичної ревізії.
 */
export function buildRestoreRevisionUpdateInput(
  circuit: Pick<CircuitDetailDTO, 'title' | 'description' | 'category' | 'isPublic' | 'tags'>,
  revisionSchema: CircuitDocument,
  versionNumber: number,
  userId: string,
): UpdateCircuitInput {
  const timing = analyzeCircuitGraph(revisionSchema);
  return {
    title: circuit.title,
    description: circuit.description,
    category: circuit.category,
    isPublic: circuit.isPublic,
    tags: circuit.tags,
    schemaJson: revisionSchema,
    criticalPathNs: timing.criticalPathDelayNs,
    maxClockMhz: timing.maxClockFrequencyMhz,
    editorUserId: userId,
    commitMessage: `Відновлено з ревізії v${versionNumber}`,
  };
}
