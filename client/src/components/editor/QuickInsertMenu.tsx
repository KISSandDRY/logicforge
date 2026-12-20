import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { ComponentType, CustomICDefinition } from '@logicforge/shared-types';
import {
  buildQuickInsertItems,
  filterQuickInsertItems,
  type QuickInsertMenuItem,
} from '../../constants/editorShortcuts';

export interface QuickInsertMenuProps {
  clientX: number;
  clientY: number;
  customIcs: CustomICDefinition[];
  onSelect: (type: ComponentType, customIcId?: string) => void;
  onClose: () => void;
}

const MENU_WIDTH = 304;
const MENU_MAX_HEIGHT = 356;

export const QuickInsertMenu: React.FC<QuickInsertMenuProps> = ({
  clientX,
  clientY,
  customIcs,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const allItems = useMemo(() => buildQuickInsertItems(customIcs), [customIcs]);
  const filtered = useMemo(() => filterQuickInsertItems(allItems, query), [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onPointerDownOutside = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onPointerDownOutside, true);
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownOutside, true);
      window.removeEventListener('keydown', onWindowKeyDown, true);
    };
  }, [onClose]);

  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;
    const activeEl = listEl.querySelector<HTMLElement>(`[data-quick-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  const clampedPos = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const left = Math.max(8, Math.min(clientX, vw - MENU_WIDTH - 8));
    const top = Math.max(8, Math.min(clientY, vh - MENU_MAX_HEIGHT - 8));
    return { left, top };
  }, [clientX, clientY]);

  const handleChoose = (item: QuickInsertMenuItem | undefined) => {
    if (!item) return;
    onSelect(item.type, item.customIcId);
    onClose();
  };

  return (
    <div
      ref={rootRef}
      data-testid="quick-insert-menu"
      role="dialog"
      aria-label="Швидкий пошук і вставка елемента"
      style={{
        left: `${clampedPos.left}px`,
        top: `${clampedPos.top}px`,
        width: `${MENU_WIDTH}px`,
      }}
      className="win95-window fixed z-50 flex flex-col bg-win-bg text-win-ink shadow-md"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="win95-titlebar flex items-center justify-between gap-2 px-2 py-1">
        <span className="truncate text-[11px] font-bold tracking-wide">ШВИДКА ВСТАВКА</span>
        <button
          type="button"
          aria-label="Закрити меню вставки"
          onClick={onClose}
          className="win95-button inline-flex h-5 w-5 items-center justify-center p-0 text-win-ink"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      <div className="p-1.5 border-b border-win-shadow">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-win-muted"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            data-testid="quick-insert-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev + 1) % filtered.length,
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length,
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                handleChoose(filtered[activeIndex] ?? filtered[0]);
              }
            }}
            placeholder="Пошук: AND, XOR, LED, 555, тригер..."
            className="win95-field w-full py-1 pl-7 pr-2 text-xs text-win-ink"
          />
        </div>
      </div>

      <div
        ref={listRef}
        role="listbox"
        aria-label="Список компонентів для вставки"
        className="win95-inset mx-1.5 my-1 max-h-60 overflow-y-auto bg-win-highlight p-0.5"
      >
        {filtered.length === 0 ? (
          <div className="px-2.5 py-4 text-center text-xs text-win-muted">
            Компонентів за запитом «{query}» не знайдено.
          </div>
        ) : (
          filtered.map((item, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={isActive}
                data-quick-idx={idx}
                data-testid={`quick-insert-item-${item.type}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleChoose(item)}
                className={`flex w-full items-center justify-between gap-2 px-2 py-1 text-left text-xs ${
                  isActive
                    ? 'bg-win-navy text-win-highlight'
                    : 'bg-win-highlight text-win-ink hover:bg-win-surface'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`shrink-0 border px-1 py-0.2 font-mono text-[10px] font-bold ${
                      isActive
                        ? 'border-win-highlight bg-win-highlight/15 text-win-highlight'
                        : 'border-win-shadow bg-win-surface text-win-navy'
                    }`}
                  >
                    {item.badge}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-bold leading-tight">{item.name}</div>
                    <div
                      className={`truncate text-[10px] leading-tight ${
                        isActive ? 'text-win-highlight/80' : 'text-win-muted'
                      }`}
                    >
                      {item.icCode ? `${item.icCode} • ` : ''}
                      {item.categoryLabel}
                    </div>
                  </div>
                </div>
                {item.shortcutKey && (
                  <kbd
                    className={`shrink-0 border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      isActive
                        ? 'border-win-highlight bg-win-highlight/20 text-win-highlight'
                        : 'border-win-shadow bg-win-bg text-win-ink'
                    }`}
                  >
                    {item.shortcutKey}
                  </kbd>
                )}
              </button>
            );
          })
        )}
      </div>

      <div className="win95-statusbar-cell mx-1.5 mb-1.5 px-2 py-0.5 font-mono text-[10px] text-win-muted flex items-center justify-between">
        <span>↑↓ вибір • Enter вставити</span>
        <span>Shift+A / ПКМ</span>
      </div>
    </div>
  );
};
