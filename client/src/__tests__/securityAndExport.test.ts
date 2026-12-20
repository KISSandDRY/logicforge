import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESET_CIRCUITS, sanitizeAndValidateCircuitDocument } from '@logicforge/shared-types';
import { ApiError, api, isOfflineApiError } from '../services/api';
import {
  formatCsvBomContent,
  sanitizeCsvCell,
  sanitizeDownloadFilename,
} from '../utils/fileExport';

describe('Client Security, CSV Export & API Error Discrimination', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('neutralizes CSV formula injection vectors and escapes RFC 4180 quotes safely', () => {
    expect(sanitizeCsvCell("=cmd|' /C calc'!A0")).toBe(`"'=cmd|' /C calc'!A0"`);
    expect(sanitizeCsvCell('+SUM(1,2)')).toBe(`"'+SUM(1,2)"`);
    expect(sanitizeCsvCell('-1+1')).toBe(`"'-1+1"`);
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe(`"'@SUM(A1:A2)"`);
    expect(sanitizeCsvCell(' =HYPERLINK("http://evil")')).toBe(`"' =HYPERLINK(""http://evil"")"`);
    expect(sanitizeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
    expect(sanitizeCsvCell('AND "Fast" Gate')).toBe('"AND ""Fast"" Gate"');

    const csv = formatCsvBomContent([
      {
        type: 'AND',
        name: '=1+1',
        category: 'GATES',
        quantity: 2,
        designators: ['=G1', 'G2;test'],
        unitDelayNs: 5,
      },
    ]);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(`"'=1+1"`);
    expect(lines[1]).toContain(`"'=G1, G2;test"`);
  });

  it('sanitizes download filenames against directory traversal and unsafe OS chars', () => {
    expect(sanitizeDownloadFilename('../../etc/passwd')).toBe('.._.._etc_passwd');
    expect(sanitizeDownloadFilename('My:Circuit*Test?v1.')).toBe('My_Circuit_Test_v1');
    expect(sanitizeDownloadFilename('   ', 'fallback_name')).toBe('fallback_name');
  });

  it('never classifies JSON 5xx/401 API errors as offline fallback conditions', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Внутрішня помилка БД' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      }),
    );

    let capturedError: unknown;
    try {
      await api.login({ email: 'student@lpnu.ua', password: 'wrong' });
    } catch (err) {
      capturedError = err;
    }
    expect(capturedError).toBeInstanceOf(ApiError);
    expect((capturedError as ApiError).status).toBe(500);
    expect(isOfflineApiError(capturedError)).toBe(false);

    // Static HTML 404 (e.g. vite preview without API proxy) maps to offline fallback
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('<html><body>Not Found</body></html>', {
        status: 404,
        headers: { 'content-type': 'text/html' },
      }),
    );

    let offlineError: unknown;
    try {
      await api.login({ email: 'student@lpnu.ua', password: 'pass' });
    } catch (err) {
      offlineError = err;
    }
    expect(isOfflineApiError(offlineError)).toBe(true);
  });

  it('ensures every built-in preset passes strict sanitizer validation cleanly', () => {
    for (const preset of PRESET_CIRCUITS) {
      const sanitized = sanitizeAndValidateCircuitDocument(preset.document, {
        strictPinRefs: true,
      });
      expect(sanitized.nodes.length).toBeGreaterThan(0);
    }
  });
});
