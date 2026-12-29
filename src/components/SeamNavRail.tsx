import { motion } from 'framer-motion';
import { AppView } from '../types/app';

export const ORBIT_NAV_ITEMS: ReadonlyArray<{ id: AppView; label: string }> = [
  { id: 'timer', label: 'Timer' },
  { id: 'stats', label: 'Stats' },
  { id: 'trainer', label: 'Trainer' },
  { id: 'settings', label: 'Studio' },
];

export const SEAM_NAV_ITEMS: ReadonlyArray<{ id: AppView; label: string }> = [
  ...ORBIT_NAV_ITEMS,
  { id: 'cube3d', label: '3D Lab' },
];

interface SeamNavRailProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
}

/**
 * Integrated floating bottom seam rail replacing both a detached header and footer.
 * The 4 main tabs sit consecutively around a continuous clockwise orbit
 * (Bottom → Right → Top → Left), with 3D Lab inspection cleanly separated.
 */
export function SeamNavRail({
  activeView,
  onSelectView,
}: SeamNavRailProps) {
  const renderTab = (item: { id: AppView; label: string }) => {
    const isActive = activeView === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectView(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`relative min-h-[38px] rounded-full px-3 sm:px-4 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
          isActive
            ? 'text-[var(--ot-accent-fg)]'
            : 'text-[var(--ot-text-muted)] hover:text-[var(--ot-text)]'
        }`}
      >
        {isActive && (
          <motion.span
            layoutId="seam-active-indicator"
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[var(--ot-accent)]"
          />
        )}
        <span className="relative z-10">{item.label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="relative z-30 mx-auto flex w-fit max-w-[96vw] items-center gap-0.5 sm:gap-1 rounded-full border border-[var(--ot-border)] px-1.5 py-1 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.7)]"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--ot-surface) 92%, transparent)',
      }}
    >
      {ORBIT_NAV_ITEMS.map(renderTab)}

      <span
        aria-hidden="true"
        className="mx-0.5 sm:mx-1 h-4 w-px bg-[var(--ot-border)]"
      />

      {renderTab({ id: 'cube3d', label: '3D Lab' })}
    </nav>
  );
}
