import React from 'react';
import { Calendar } from 'lucide-react';
import { useLiveClock } from '../../hooks/useLiveClock';

interface LiveDateTimeBadgeProps {
  variant?: 'topbar' | 'card';
  label?: string;
}

export const LiveDateTimeBadge: React.FC<LiveDateTimeBadgeProps> = ({
  variant = 'topbar',
  label,
}) => {
  const now = useLiveClock(60000);

  const shortDate = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const fullDate = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  if (variant === 'card') {
    return (
      <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs flex items-center gap-2.5 shrink-0">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
        <div className="min-w-0">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider font-medium flex items-center gap-1.5">
            <span>{label || 'Current Date'}</span>
          </div>
          <div className="text-slate-100 font-mono font-semibold text-xs tabular-nums flex items-center gap-1.5 mt-0.5">
            <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="hidden sm:inline">{fullDate}</span>
            <span className="sm:hidden">{shortDate}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-1.5 text-[11px] font-mono text-slate-200 tabular-nums shrink-0 py-0.5"
      aria-live="off"
      title={`Current date: ${fullDate}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
      <Calendar className="w-3 h-3 text-emerald-400 shrink-0 hidden xs:inline" />
      <span className="hidden sm:inline text-slate-300">{fullDate}</span>
      <span className="sm:hidden text-slate-300">{shortDate}</span>
    </div>
  );
};
