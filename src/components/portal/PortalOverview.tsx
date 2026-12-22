import React from 'react';
import { useBroker, PortalTab } from '../../context/BrokerContext';
import { ApplicationStatus } from '../../types';
import { UserDashboardStatusCard } from '../flows/UserDashboardStatusCard';
import {
  ShieldAlert,
  ArrowRight,
  FileText,
  Crown,
  CalendarClock,
  FolderLock,
  Receipt,
  PlusCircle,
} from 'lucide-react';

export const PortalOverview: React.FC = () => {
  const { currentUser, tiers, applications, documents, setPortalTab } = useBroker();

  const currentTier = currentUser.membershipTierId
    ? tiers.find((t) => t.id === currentUser.membershipTierId) || null
    : null;
  const userApps = applications.filter((a) => a.userId === currentUser.id);
  const recentApps = userApps.slice(0, 3);

  const totalRequestedOrApproved = userApps.reduce((acc, curr) => {
    if (curr.status !== 'REJECTED') return acc + curr.requestedAmount;
    return acc;
  }, 0);

  const maxLimit = currentTier?.maxLoanLimit || 0;
  const utilizationPercent =
    maxLimit > 0 ? Math.min(100, Math.round((totalRequestedOrApproved / maxLimit) * 100)) : 0;

  const verifiedDocsCount = documents.filter((d) => d.status === 'VERIFIED').length;

  const getStatusText = (status: ApplicationStatus) => {
    switch (status) {
      case 'PENDING':
        return { label: 'Pending Review', color: 'text-amber-400' };
      case 'UNDER_REVIEW':
        return { label: 'Underwriting', color: 'text-sky-400' };
      case 'PARTNER_SUBMITTED':
        return { label: 'Syndicate Review', color: 'text-indigo-400' };
      case 'APPROVED':
        return { label: 'Approved', color: 'text-emerald-400' };
      case 'DISBURSED':
        return { label: 'Disbursed', color: 'text-emerald-300' };
      case 'REJECTED':
        return { label: 'Declined', color: 'text-rose-400' };
      default:
        return { label: status, color: 'text-slate-400' };
    }
  };

  const quickLinks: Array<{
    tab: PortalTab;
    title: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      tab: 'MEMBERSHIP_PLANS',
      title: 'Membership Plans',
      subtitle: 'Compare tiers and upgrade limits',
      icon: Crown,
    },
    {
      tab: 'LOAN_SCHEDULE',
      title: 'Loan Calculator',
      subtitle: 'Project turnaround and payoff dates',
      icon: CalendarClock,
    },
    {
      tab: 'DOCUMENTS',
      title: 'Document Vault',
      subtitle: 'Manage KYC and company filings',
      icon: FolderLock,
    },
    {
      tab: 'PAYMENTS',
      title: 'Invoices & Receipts',
      subtitle: 'View billing and settlement records',
      icon: Receipt,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Dynamic Membership Status Card */}
      <UserDashboardStatusCard />

      {/* 3 Core Summary Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Tier Capacity */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Borrowing Capacity</span>
              <span className="font-medium text-amber-400">
                {currentTier ? currentTier.name : 'No Tier'}
              </span>
            </div>

            <div className="flex items-baseline gap-1.5 mb-3">
              <span className="font-display text-2xl font-bold text-white font-mono tabular-nums">
                ${totalRequestedOrApproved.toLocaleString()}
              </span>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                / ${maxLimit.toLocaleString()}
              </span>
            </div>

            <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden mb-2">
              <div
                className={`h-full rounded-full transition-all ${
                  utilizationPercent > 85 ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
                style={{ width: `${utilizationPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
              <span>{utilizationPercent}% used</span>
              <span>${Math.max(0, maxLimit - totalRequestedOrApproved).toLocaleString()} available</span>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between">
            {utilizationPercent >= 80 ? (
              <span className="text-xs text-amber-300 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                Near limit
              </span>
            ) : (
              <span className="text-xs text-slate-500">Tier allocation</span>
            )}
            <button
              type="button"
              onClick={() => setPortalTab('MEMBERSHIP_PLANS')}
              className="text-xs text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View Plans</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Document Vault Status */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Document Vault</span>
              <span className="text-emerald-400 font-medium">Encrypted</span>
            </div>

            <div className="flex items-baseline gap-2 mb-2">
              <span className="font-display text-2xl font-bold text-white font-mono tabular-nums">
                {verifiedDocsCount} / {documents.length}
              </span>
              <span className="text-xs text-slate-400">verified</span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Keep your identity and financial statements current for faster underwriting clearance.
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-500">KYC records</span>
            <button
              type="button"
              onClick={() => setPortalTab('DOCUMENTS')}
              className="text-xs text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Open Vault</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Broker Coverage */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Assigned Broker</span>
              <span className="text-emerald-400 font-medium">
                {currentTier ? currentTier.processingSLA : 'Pending'}
              </span>
            </div>

            <h3 className="text-base font-semibold text-white">
              {currentUser.assignedBroker}
            </h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Direct channel for term negotiations, covenants, and closing documents.
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-mono tabular-nums truncate">
              {currentUser.brokerDirectLine}
            </span>
            <button
              type="button"
              onClick={() => setPortalTab('MESSAGES')}
              className="text-xs text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 ml-2"
            >
              <span>Message</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Recent Applications Summary */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Recent Loan Applications
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Snapshot of your latest funding requests. Open My Applications for full tracking.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPortalTab('APPLICATIONS')}
              className="px-3.5 py-2 min-h-[38px] bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 font-medium rounded-lg text-xs cursor-pointer transition-colors whitespace-nowrap"
            >
              View All ({userApps.length})
            </button>
            <button
              type="button"
              onClick={() => setPortalTab('APPLY')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold rounded-lg text-xs cursor-pointer transition-colors whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>New Application</span>
            </button>
          </div>
        </div>

        {recentApps.length === 0 ? (
          <div className="py-10 text-center">
            <FileText className="w-7 h-7 text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-medium text-white">No applications submitted yet</p>
            <p className="text-xs text-slate-400 mt-1">
              Submit your first funding request to start underwriting.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {recentApps.map((app) => {
              const status = getStatusText(app.status);
              return (
                <div
                  key={app.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums text-slate-400">
                        {app.applicationNumber}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="font-semibold text-white">{app.instrumentTitle}</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className={status.color}>{status.label}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      Submitted {app.submittedAt}
                      {app.partnerBank ? ` · ${app.partnerBank}` : ''}
                    </p>
                  </div>

                  <div className="text-sm font-semibold text-white font-mono tabular-nums shrink-0">
                    ${app.requestedAmount.toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Membership Feature Quick Access */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {quickLinks.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.tab}
              type="button"
              onClick={() => setPortalTab(item.tab)}
              className="group text-left bg-slate-900 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 rounded-2xl p-5 transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between">
                <Icon className="w-5 h-5 text-emerald-400" />
                <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 transition-colors" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">{item.title}</div>
                <p className="text-xs text-slate-400 mt-1">{item.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
