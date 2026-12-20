import React, { useEffect, useMemo } from 'react';
import { Minus, Plus, Search } from 'lucide-react';
import {
  CATEGORY_LABELS,
  STANDARD_COMPONENT_CATALOG,
  type ComponentCategory,
  type ComponentType,
  type CustomICDefinition,
} from '@logicforge/shared-types';
import { CatalogNodePreview } from '../circuit/CatalogNodePreview';
import { Win95Dropdown } from '../ui/Win95Dropdown';

const TRANSPARENT_DRAG_PIXEL_URI =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

let cachedTransparentDragImage: HTMLImageElement | null = null;

/**
 * Повертає попередньо декодоване 1x1 прозоре зображення для приглушення системного
 * напівпрозорого знімка (browser SVG/DOM drag ghost), оскільки полотно рендерить власний snapped-ghost.
 */
export function getTransparentDragImage(): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  if (!cachedTransparentDragImage) {
    cachedTransparentDragImage = new Image(1, 1);
    cachedTransparentDragImage.src = TRANSPARENT_DRAG_PIXEL_URI;
  }
  return cachedTransparentDragImage;
}

export function applyPaletteDragStart(
  e: Pick<React.DragEvent, 'dataTransfer'>,
  item: { type: ComponentType; customIcId?: string },
  onStartPaletteDrag: (dragItem: { type: ComponentType; customIcId?: string } | null) => void,
): void {
  e.dataTransfer.effectAllowed = 'copy';
  e.dataTransfer.setData('application/logicforge-type', item.type);
  if (item.customIcId) {
    e.dataTransfer.setData('application/logicforge-custom-ic', item.customIcId);
  }
  const blankImg = getTransparentDragImage();
  if (blankImg && typeof e.dataTransfer.setDragImage === 'function') {
    e.dataTransfer.setDragImage(blankImg, 0, 0);
  }
  onStartPaletteDrag(item);
}

export interface ComponentPaletteSidebarProps {
  formId: string;
  widthPx: number;
  isMobileActive: boolean;
  paletteSearch: string;
  onChangePaletteSearch: (value: string) => void;
  paletteCategory: ComponentCategory | 'ALL';
  onChangePaletteCategory: (category: ComponentCategory | 'ALL') => void;
  customIcs: CustomICDefinition[];
  onStartPaletteDrag: (item: { type: ComponentType; customIcId?: string } | null) => void;
  onAddComponent: (
    type: ComponentType,
    pos?: { x: number; y: number },
    customIcId?: string,
  ) => void;
  onClosePanel: () => void;
}

export const ComponentPaletteSidebar: React.FC<ComponentPaletteSidebarProps> = React.memo(
  ({
    formId,
    widthPx,
    isMobileActive,
    paletteSearch,
    onChangePaletteSearch,
    paletteCategory,
    onChangePaletteCategory,
    customIcs,
    onStartPaletteDrag,
    onAddComponent,
    onClosePanel,
  }) => {
    useEffect(() => {
      // Попередньо декодуємо 1x1 прозоре зображення до першого перетягування користувачем
      getTransparentDragImage();
    }, []);

    const filteredCatalog = useMemo(() => {
      const q = paletteSearch.trim().toLowerCase();
      return STANDARD_COMPONENT_CATALOG.filter((item) => {
        if (paletteCategory !== 'ALL' && item.category !== paletteCategory) return false;
        if (q) {
          const text =
            `${item.name} ${item.shortLabel} ${item.type} ${item.icCode ?? ''}`.toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      });
    }, [paletteCategory, paletteSearch]);

    return (
      <aside
        style={{ width: `${widthPx}px` }}
        className={`win95-window shrink-0 flex-col overflow-hidden max-lg:!w-full [contain:layout_style_paint] ${
          isMobileActive ? 'flex' : 'hidden lg:flex'
        }`}
      >
        <div className="win95-titlebar flex items-center justify-between gap-1 px-2 py-1">
          <span className="truncate text-xs font-bold">БІБЛІОТЕКА КОМПОНЕНТІВ</span>
          <div className="flex items-center gap-1 shrink-0">
            <span className="bg-win-bg px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-win-ink">
              {STANDARD_COMPONENT_CATALOG.length}
            </span>
            <button
              type="button"
              onClick={onClosePanel}
              aria-label="Згорнути бібліотеку компонентів"
              title="Згорнути панель (або потягніть повзунок вліво)"
              className="hidden lg:inline-flex win95-button min-h-6 min-w-6 coarse:min-h-11 coarse:min-w-11 items-center justify-center text-win-ink"
            >
              <Minus className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="border-b border-win-shadow bg-win-bg p-2 space-y-1.5">
          <div className="relative">
            <label htmlFor={`${formId}-palette-search`} className="sr-only">
              Пошук компонента у бібліотеці
            </label>
            <input
              id={`${formId}-palette-search`}
              type="text"
              value={paletteSearch}
              onChange={(e) => onChangePaletteSearch(e.target.value)}
              placeholder="Пошук компонента..."
              className="win95-field min-h-7 max-md:min-h-11 coarse:min-h-11 w-full pl-2.5 pr-7 py-1 text-xs text-win-ink"
            />
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-win-muted"
            />
          </div>
          <label htmlFor={`${formId}-palette-cat`} className="sr-only">
            Категорія бібліотеки
          </label>
          <Win95Dropdown
            id={`${formId}-palette-cat`}
            testId="editor-palette-category-select"
            ariaLabel="Категорія бібліотеки"
            value={paletteCategory}
            onChange={(nextVal) => onChangePaletteCategory(nextVal as ComponentCategory | 'ALL')}
            options={[
              { value: 'ALL', label: `Усі розділи (${STANDARD_COMPONENT_CATALOG.length})` },
              ...(Object.keys(CATEGORY_LABELS) as ComponentCategory[]).map((cat) => ({
                value: cat,
                label: CATEGORY_LABELS[cat],
              })),
            ]}
            className="w-full"
          />
        </div>

        <div className="win95-inset flex-1 overflow-y-auto p-2 space-y-2 bg-win-surface [contain:strict]">
          {customIcs.length > 0 && (
            <div className="space-y-1.5 pb-2 border-b border-win-shadow">
              <div className="text-xs font-bold uppercase text-win-ink">
                Користувацькі ІМС ({customIcs.length})
              </div>
              {customIcs.map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  draggable
                  onDragStart={(e) =>
                    applyPaletteDragStart(
                      e,
                      { type: 'CUSTOM_IC', customIcId: ic.id },
                      onStartPaletteDrag,
                    )
                  }
                  onDragEnd={() => onStartPaletteDrag(null)}
                  onClick={() => onAddComponent('CUSTOM_IC', undefined, ic.id)}
                  className="win95-button min-h-11 flex w-full cursor-pointer items-center justify-between px-2.5 py-1.5 text-left text-xs focus-visible:outline-dotted focus-visible:outline-1 focus-visible:outline-black focus-visible:outline-offset-[-4px]"
                >
                  <div className="pointer-events-none">
                    <div className="font-mono font-bold text-win-ink">{ic.code}</div>
                    <div className="text-xs text-win-muted truncate max-w-[165px]">{ic.name}</div>
                  </div>
                  <Plus
                    className="h-3.5 w-3.5 text-win-teal pointer-events-none"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            {filteredCatalog.map((item) => (
              <button
                key={item.type}
                type="button"
                data-testid={`palette-item-${item.type}`}
                draggable
                onDragStart={(e) =>
                  applyPaletteDragStart(e, { type: item.type }, onStartPaletteDrag)
                }
                onDragEnd={() => onStartPaletteDrag(null)}
                onClick={() => onAddComponent(item.type)}
                title={`${item.name} (затримка: ${item.defaultDelayNs} нс)`}
                className="win95-button group flex min-h-11 w-full cursor-pointer flex-col items-center justify-between p-1.5 text-center focus-visible:outline-dotted focus-visible:outline-1 focus-visible:outline-black focus-visible:outline-offset-[-4px]"
              >
                <div className="pointer-events-none flex w-full items-center justify-between text-[11px] font-mono text-win-muted">
                  <span>{item.defaultPins.length}p</span>
                  <span>{item.defaultDelayNs}ns</span>
                </div>
                <div className="pointer-events-none my-0.5 flex items-center justify-center w-full">
                  <CatalogNodePreview
                    type={item.type}
                    compact
                    className="pointer-events-none h-11 w-full max-w-[92px]"
                  />
                </div>
                <div className="pointer-events-none w-full truncate text-xs font-bold text-win-ink">
                  {item.shortLabel}
                </div>
                <div className="pointer-events-none w-full truncate text-[11px] text-win-muted">
                  {item.name}
                </div>
              </button>
            ))}
          </div>
        </div>
      </aside>
    );
  },
);
