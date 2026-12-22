import React from 'react';
import { useBroker } from '../../context/BrokerContext';
import { PORTAL_PAGE_META } from './PortalSidebar';
import { LiveDateTimeBadge } from '../common/LiveDateTimeBadge';
import { Menu, PlusCircle, ChevronRight, UserCheck } from 'lucide-react';

interface PortalHeaderProps {
  onOpenMobileMenu: () => void;
}

export const PortalHeader: React.FC<PortalHeaderProps> = ({ onOpenMobileMenu }) => {
  const { portalTab, setPortalTab, currentUser } = useBroker();
  const pageMeta = PORTAL_PAGE_META[portalTab];

  return (
    <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800">
      <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Mobile Menu Trigger + Breadcrumb Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white cursor-pointer transition-colors shrink-0"
            aria-label="Open membership dashboard menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className="hidden sm:inline">Member Portal</span>
              <ChevronRight className="w-3 h-3 text-slate-600 hidden sm:inline shrink-0" />
              <span className="text-emerald-400 font-medium truncate sm:hidden">
                Member Portal
              </span>
            </div>
            <h1 className="font-display text-base sm:text-lg font-bold text-white leading-tight truncate">
              {pageMeta.title}
            </h1>
          </div>
        </div>

        {/* Right: Compact Broker Reference, Live Date & Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden xl:flex items-center gap-2 text-xs text-slate-300 pr-3 border-r border-slate-800">
            <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-slate-500">Broker</span>
            <span className="font-medium text-slate-200 whitespace-nowrap truncate max-w-[160px]">
              {currentUser.assignedBroker}
            </span>
          </div>

          <div className="hidden md:block shrink-0">
            <LiveDateTimeBadge variant="card" label="Date" />
          </div>

          {portalTab !== 'APPLY' && (
            <button
              type="button"
              onClick={() => setPortalTab('APPLY')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Apply for Loan</span>
              <span className="sm:hidden">Apply</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
