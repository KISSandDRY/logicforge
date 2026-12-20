import type { BomItem } from '@logicforge/shared-types';

const CSV_FORMULA_TRIGGER = /^[\s\u00A0]*[=+\-@\t\r]/;

/**
 * Безпечно форматує комірку CSV із захистом від ін'єкції формул (CWE-1236)
 * та екрануванням подвійних лапок згідно з RFC 4180.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const neutralized = CSV_FORMULA_TRIGGER.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * Формує безпечний заголовок імені файлу для браузерного завантаження без символів шляху чи ОС.
 */
export function sanitizeDownloadFilename(rawName: string, fallback = 'logicforge-export'): string {
  const cleaned = rawName
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '')
    .slice(0, 96);
  return cleaned || fallback;
}

/**
 * Формує CSV-вміст відомості елементів (BOM) з роздільником `;` та захистом комірок.
 */
export function formatCsvBomContent(bom: BomItem[]): string {
  const header = 'Тип;Найменування;Категорія;Кількість;Позначення;Затримка_нс\n';
  const body = bom
    .map((b) =>
      [
        sanitizeCsvCell(b.type),
        sanitizeCsvCell(b.name),
        sanitizeCsvCell(b.category),
        sanitizeCsvCell(b.quantity),
        sanitizeCsvCell(b.designators.join(', ')),
        sanitizeCsvCell(b.unitDelayNs),
      ].join(';'),
    )
    .join('\n');
  return `${header}${body}`;
}

export function downloadBlobFile(content: BlobPart, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
