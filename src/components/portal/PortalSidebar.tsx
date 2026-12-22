import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  Crown,
  ClipboardList,
  PlusCircle,
  CalendarClock,
  FolderLock,
  Receipt,
  MessageSquareLock,
  Globe,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useBroker, PortalTab } from '../../context/BrokerContext';

interface NavItem {
  id: PortalTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  count?: number;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export const PORTAL_PAGE_META: Record<PortalTab, { title: string; description: string }> = {
  OVERVIEW: {
    title: 'Overview',
    description: 'Membership status, borrowing capacity, and recent account activity.',
  },
  MEMBERSHIP_PLANS: {
    title: 'Membership Plans',
    description: 'Compare membership tiers, loan ceilings, and upgrade your package.',
  },
  APPLICATIONS: {
    title: 'My Applications',
    description: 'Track loan applications through underwriting, syndicate review, and disbursement.',
  },
  APPLY: {
    title: 'Apply for Loan',
    description: 'Submit a new funding request matched to your membership tier.',
  },
  LOAN_SCHEDULE: {
    title: 'Loan Calculator',
    description: 'Estimate review turnaround, disbursement dates, and repayment timelines.',
  },
  DOCUMENTS: {
    title: 'Document Vault',
    description: 'Upload and manage encrypted KYC and corporate verification files.',
  },
  PAYMENTS: {
    title: 'Invoices & Receipts',
    description: 'Review membership billing records, wire proofs, and transaction history.',
  },
  MESSAGES: {
    title: 'Broker Messages',
    description: 'Direct encrypted communication with your assigned broker desk.',
  },
};

interface PortalSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const PortalSidebar: React.FC<PortalSidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const {
    portalTab,
    setPortalTab,
    currentUser,
    tiers,
    applications,
    documents,
    transactions,
    siteBranding,
    clientLogout,
    setCurrentView,
  } = useBroker();

  const currentTier = currentUser.membershipTierId
    ? tiers.find((t) => t.id === currentUser.membershipTierId) || null
    : null;

  const userAppsCount = applications.filter((a) => a.userId === currentUser.id).length;
  const userDocsCount = documents.length;
  const userTxCount = transactions.filter((t) => !t.userId || t.userId === currentUser.id).length;

  const initials =
    currentUser.name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'MB';

  const navGroups: NavGroup[] = [
    {
      label: 'Dashboard',
      items: [
        { id: 'OVERVIEW', label: 'Overview', icon: LayoutDashboard },
        { id: 'MEMBERSHIP_PLANS', label: 'Membership Plans', icon: Crown },
      ],
    },
    {
      label: 'Loans & Underwriting',
      items: [
        { id: 'APPLICATIONS', label: 'My Applications', icon: ClipboardList, count: userAppsCount },
        { id: 'APPLY', label: 'Apply for Loan', icon: PlusCircle },
        { id: 'LOAN_SCHEDULE', label: 'Loan Calculator', icon: CalendarClock },
      ],
    },
    {
      label: 'Compliance & Billing',
      items: [
        { id: 'DOCUMENTS', label: 'Document Vault', icon: FolderLock, count: userDocsCount },
        { id: 'PAYMENTS', label: 'Invoices & Receipts', icon: Receipt, count: userTxCount },
      ],
    },
    {
      label: 'Support',
      items: [
        { id: 'MESSAGES', label: 'Broker Messages', icon: MessageSquareLock },
      ],
    },
  ];

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (tab: PortalTab) => {
    setPortalTab(tab);
    onCloseMobile();
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100 select-none">
      {/* Brand Header */}
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => handleSelect('OVERVIEW')}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg"
        >
          {siteBranding.logoUrl ? (
            <img
              src={siteBranding.logoUrl}
              alt={siteBranding.siteName}
              className="w-8 h-8 rounded-lg object-contain bg-slate-950 border border-slate-800 p-0.5 shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-emerald-400 font-display font-bold text-xs shrink-0">
              {initials}
            </div>
          )}
          <span className="font-display text-sm font-bold tracking-tight text-white truncate">
            {siteBranding.siteName}
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Member Identity Block */}
      <div className="px-5 py-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-slate-950 border border-slate-700/80 text-emerald-400 flex items-center justify-center font-semibold text-xs shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-white truncate">{currentUser.name}</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
              <ShieldCheck
                className={`w-3 h-3 shrink-0 ${
                  currentUser.kycStatus === 'VERIFIED' ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span className={currentUser.kycStatus === 'VERIFIED' ? 'text-emerald-400' : 'text-amber-400'}>
                {currentUser.kycStatus === 'VERIFIED' ? 'Verified' : 'KYC Review'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{currentTier ? currentTier.name : 'No Tier'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Primary Sidebar Navigation */}
      <nav
        aria-label="Membership dashboard menu"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {navGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = portalTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 min-h-[42px] rounded-lg text-[13px] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-xs font-mono tabular-nums shrink-0 ${
                        isActive ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Summary & Session Controls */}
      <div className="p-3 border-t border-slate-800 space-y-2">
        <div className="px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800/80">
          <div className="text-[11px] text-slate-500">Current Tier Limit</div>
          <div className="text-sm font-semibold text-white font-mono tabular-nums mt-0.5">
            {currentTier
              ? `$${currentTier.maxLoanLimit.toLocaleString()}`
              : 'Pending Approval'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            setCurrentView('PUBLIC');
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 min-h-[40px] rounded-lg text-[13px] font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <Globe className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Public Website</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            clientLogout();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 min-h-[40px] rounded-lg text-[13px] font-medium text-slate-300 hover:text-rose-300 hover:bg-rose-950/40 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <LogOut className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-800 bg-slate-900 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full border-r border-slate-800 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
