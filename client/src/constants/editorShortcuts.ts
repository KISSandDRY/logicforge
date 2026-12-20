import {
  CATEGORY_LABELS,
  STANDARD_COMPONENT_CATALOG,
  type ComponentType,
  type CustomICDefinition,
} from '@logicforge/shared-types';

export interface QuickInsertShortcut {
  /** Фізичний код клавіші (`KeyboardEvent.code`), щоб працювало на будь-якій розкладці (EN/UK) */
  code: string;
  /** Коротка мітка клавіші для відображення в інтерфейсі */
  keyLabel: string;
  type: ComponentType;
  label: string;
}

export const QUICK_INSERT_SHORTCUTS: readonly QuickInsertShortcut[] = [
  { code: 'KeyI', keyLabel: 'I', type: 'INPUT_SWITCH', label: 'Вхідний перемикач' },
  { code: 'KeyO', keyLabel: 'O', type: 'LED', label: 'Світлодіод (LED)' },
  { code: 'KeyK', keyLabel: 'K', type: 'CLOCK', label: 'Тактовий генератор' },
  { code: 'KeyA', keyLabel: 'A', type: 'AND', label: 'Елемент І (AND)' },
  { code: 'KeyR', keyLabel: 'R', type: 'OR', label: 'Елемент АБО (OR)' },
  { code: 'KeyN', keyLabel: 'N', type: 'NOT', label: 'Інвертор (NOT)' },
  { code: 'KeyX', keyLabel: 'X', type: 'XOR', label: 'Виключне АБО (XOR)' },
  { code: 'KeyD', keyLabel: 'D', type: 'NAND', label: 'І-НЕ (NAND)' },
  { code: 'KeyM', keyLabel: 'M', type: 'NOR', label: 'АБО-НЕ (NOR)' },
  { code: 'KeyF', keyLabel: 'F', type: 'D_FLIPFLOP', label: 'D-тригер' },
  { code: 'KeyT', keyLabel: 'T', type: 'TRI_BUFFER', label: 'Тристабільний буфер' },
] as const;

export const SHORTCUT_BY_CODE = new Map<string, QuickInsertShortcut>(
  QUICK_INSERT_SHORTCUTS.map((s) => [s.code, s]),
);

export const SHORTCUT_KEY_BY_TYPE = new Map<ComponentType, string>(
  QUICK_INSERT_SHORTCUTS.map((s) => [s.type, s.keyLabel]),
);

export interface QuickInsertMenuItem {
  id: string;
  type: ComponentType;
  customIcId?: string;
  badge: string;
  name: string;
  categoryLabel: string;
  icCode?: string;
  shortcutKey?: string;
  searchHaystack: string;
}

export function buildQuickInsertItems(customIcs: CustomICDefinition[]): QuickInsertMenuItem[] {
  const standardItems: QuickInsertMenuItem[] = STANDARD_COMPONENT_CATALOG.map((item) => {
    const shortcutKey = SHORTCUT_KEY_BY_TYPE.get(item.type);
    const categoryLabel = CATEGORY_LABELS[item.category];
    return {
      id: `std:${item.type}`,
      type: item.type,
      badge: item.shortLabel,
      name: item.name,
      categoryLabel,
      icCode: item.icCode,
      shortcutKey,
      searchHaystack:
        `${item.name} ${item.shortLabel} ${item.type} ${item.icCode ?? ''} ${categoryLabel} ${shortcutKey ?? ''}`.toLowerCase(),
    };
  });

  const customItems: QuickInsertMenuItem[] = customIcs.map((ic) => ({
    id: `ic:${ic.id}`,
    type: 'CUSTOM_IC',
    customIcId: ic.id,
    badge: ic.code,
    name: ic.name,
    categoryLabel: 'Користувацька ІМС',
    icCode: ic.code,
    searchHaystack: `${ic.name} ${ic.code} custom ic мікросхема імс`.toLowerCase(),
  }));

  return [...customItems, ...standardItems];
}

export function filterQuickInsertItems(
  items: QuickInsertMenuItem[],
  query: string,
): QuickInsertMenuItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    // Без запиту показуємо найпопулярніші елементи з гарячими клавішами першими
    return [...items].sort((a, b) => {
      const aHot = a.shortcutKey ? 0 : a.customIcId ? 1 : 2;
      const bHot = b.shortcutKey ? 0 : b.customIcId ? 1 : 2;
      return aHot - bHot;
    });
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: QuickInsertMenuItem; score: number }> = [];

  for (const item of items) {
    if (!tokens.every((t) => item.searchHaystack.includes(t))) continue;
    const lowerBadge = item.badge.toLowerCase();
    const lowerType = item.type.toLowerCase();
    const lowerName = item.name.toLowerCase();
    let score = 10;
    if (lowerBadge === q || lowerType === q) score = 0;
    else if (lowerBadge.startsWith(q) || lowerType.startsWith(q)) score = 1;
    else if (lowerName.startsWith(q)) score = 2;
    else if (item.icCode?.toLowerCase().includes(q)) score = 3;
    scored.push({ item, score });
  }

  scored.sort((a, b) => a.score - b.score);
  return scored.map((s) => s.item);
}
