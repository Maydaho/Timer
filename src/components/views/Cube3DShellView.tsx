import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { PuzzleEvent } from '../../types/app';

interface Cube3DShellViewProps {
  activeEvent: PuzzleEvent;
  onSelectEvent: (event: PuzzleEvent) => void;
}

export function Cube3DShellView({ activeEvent, onSelectEvent }: Cube3DShellViewProps) {
  const [dockOpen, setDockOpen] = useState(true);

  return (
    <div className="relative z-10 flex h-full w-full flex-col justify-between px-4 py-3 sm:px-6 sm:py-4 pointer-events-none">
      {/* Top quiet floating spec header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto">
          <h1 className="font-[var(--font-display)] text-lg font-semibold tracking-tight text-[var(--ot-text)]">
            Virtual 3D Lab
          </h1>
          <p className="text-xs text-[var(--ot-text-muted)]">
            Drag anywhere on the puzzle to orbit · {activeEvent === 'fto' ? 'CIF · White U / Green F' : 'Standard Western scheme'}
          </p>
        </div>

        <div
          role="group"
          aria-label="3D puzzle model"
          className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-[var(--ot-border)] p-0.5"
          style={{ backgroundColor: 'color-mix(in srgb, var(--ot-surface) 88%, transparent)' }}
        >
          {(['fto', '3x3'] as const).map((ev) => {
            const active = activeEvent === ev;
            return (
              <button
                key={ev}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectEvent(ev)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--ot-accent)] text-[var(--ot-accent-fg)]'
                    : 'text-[var(--ot-text-muted)] hover:text-[var(--ot-text)]'
                }`}
              >
                {ev === 'fto' ? 'FTO' : '3x3 Cube'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Unobstructed 100% open center revealing the live Three.js puzzle! */}
      <div className="flex-1" />

      {/* Collapsible compact bottom control dock */}
      <div className="pointer-events-auto mx-auto mb-2 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          aria-expanded={dockOpen}
          className="inline-flex h-7 items-center gap-1.5 rounded-t-lg border border-b-0 border-[var(--ot-border)] px-3 text-[11px] font-medium text-[var(--ot-text-muted)] hover:text-[var(--ot-text)] cursor-pointer"
          style={{ backgroundColor: 'color-mix(in srgb, var(--ot-surface) 90%, transparent)' }}
        >
          {dockOpen ? (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{dockOpen ? 'Hide controls' : 'Show controls'}</span>
        </button>

        {dockOpen && (
          <div
            className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 rounded-xl border border-[var(--ot-border)] px-5 py-2.5 text-xs text-[var(--ot-text-muted)]"
            style={{ backgroundColor: 'color-mix(in srgb, var(--ot-surface) 92%, transparent)' }}
          >
            <span>Drag to orbit 360°</span>
            <span aria-hidden="true" className="text-[var(--ot-border)]">·</span>
            <span>
              {activeEvent === 'fto'
                ? 'U F R L D B BR BL face turns connect in Part 4'
                : 'R L U D F B move engine connects in Part 4'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
