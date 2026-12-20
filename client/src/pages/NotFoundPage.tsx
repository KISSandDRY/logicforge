import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, BookOpen, Cpu, Home } from 'lucide-react';
import { getButtonClassName } from '../components/ui/Button';

/**
 * Сторінка помилки маршрутизації (HTTP 404) у стилі системного діалогу Windows 95.
 */
export const NotFoundPage: React.FC = () => {
  const { pathname } = useLocation();

  return (
    <div className="win95-desktop-bg flex min-h-[calc(100vh-3rem)] items-center justify-center px-3 py-8">
      <section
        data-testid="not-found-dialog"
        aria-labelledby="not-found-title"
        className="win95-window w-full max-w-lg overflow-hidden"
      >
        <div className="win95-titlebar flex items-center justify-between px-3 py-1.5 text-xs font-bold">
          <span>LOGICFORGE.EXE — Помилка маршруту (404)</span>
          <span className="font-mono text-xs text-win-highlight">ERR_404</span>
        </div>

        <div className="space-y-4 bg-win-bg p-4 sm:p-5 text-xs text-win-ink">
          <div className="flex items-start gap-3">
            <div className="win95-statusbar-cell flex h-10 w-10 shrink-0 items-center justify-center bg-logic-x-bg text-logic-x">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <h1 id="not-found-title" className="text-sm font-bold text-win-ink">
                Запитану сторінку або схему не знайдено
              </h1>
              <p className="leading-relaxed text-win-muted">
                Шлях{' '}
                <code className="win95-inset bg-win-highlight px-1.5 py-0.5 font-mono text-win-ink">
                  {pathname}
                </code>{' '}
                не відповідає жодному активному модулю САПР LogicForge. Перевірте URL або перейдіть
                до одного з основних розділів:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-win-shadow pt-3">
            <Link to="/" className={getButtonClassName('primary', 'sm')}>
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>На головну</span>
            </Link>
            <Link to="/editor" className={getButtonClassName('secondary', 'sm')}>
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Відкрити редактор</span>
            </Link>
            <Link to="/library" className={getButtonClassName('outline', 'sm')}>
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Каталог ІМС</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
