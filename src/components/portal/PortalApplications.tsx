import React, { useMemo, useState } from 'react';
import { useBroker } from '../../context/BrokerContext';
import { ApplicationStatus } from '../../types';
import {
  FileText,
  Building,
  PlusCircle,
  MessageSquare,
  Search,
} from 'lucide-react';

type AppFilter = 'ALL' | 'IN_PROGRESS' | 'APPROVED' | 'DISBURSED' | 'REJECTED';

export const PortalApplications: React.FC = () => {
  const { currentUser, tiers, applications, setPortalTab } = useBroker();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AppFilter>('ALL');

  const currentTier = currentUser.membershipTierId
    ? tiers.find((t) => t.id === currentUser.membershipTierId) || null
    : null;

  const userApps = useMemo(
    () => applications.filter((a) => a.userId === currentUser.id),
    [applications, currentUser.id]
  );

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return userApps.filter((app) => {
      if (filter === 'IN_PROGRESS') {
        if (!['PENDING', 'UNDER_REVIEW', 'PARTNER_SUBMITTED'].includes(app.status)) {
          return false;
        }
      } else if (filter !== 'ALL' && app.status !== filter) {
        return false;
      }

      if (!q) return true;
      return (
        app.applicationNumber.toLowerCase().includes(q) ||
        app.instrumentTitle.toLowerCase().includes(q) ||
        app.purpose.toLowerCase().includes(q) ||
        (app.partnerBank || '').toLowerCase().includes(q)
      );
    });
  }, [userApps, filter, query]);

  const pipelineStages: ApplicationStatus[] = [
    'PENDING',
    'UNDER_REVIEW',
    'PARTNER_SUBMITTED',
    'APPROVED',
    'DISBURSED',
  ];

  const getStatusLabel = (status: ApplicationStatus) => {
    switch (status) {
      case 'PENDING':
        return { text: 'Pending Review', color: 'text-amber-400' };
      case 'UNDER_REVIEW':
        return { text: 'Desk Underwriting', color: 'text-sky-400' };
      case 'PARTNER_SUBMITTED':
        return { text: 'Partner Bank Submitted', color: 'text-indigo-400' };
      case 'APPROVED':
        return { text: 'Approved', color: 'text-emerald-400' };
      case 'DISBURSED':
        return { text: 'Capital Disbursed', color: 'text-emerald-300' };
      case 'REJECTED':
        return { text: 'Declined', color: 'text-rose-400' };
      default:
        return { text: status, color: 'text-slate-400' };
    }
  };

  const filterOptions: Array<{ id: AppFilter; label: string }> = [
    { id: 'ALL', label: 'All' },
    { id: 'IN_PROGRESS', label: 'In Progress' },
    { id: 'APPROVED', label: 'Approved' },
    { id: 'DISBURSED', label: 'Disbursed' },
    { id: 'REJECTED', label: 'Declined' },
  ];

  const totalRequested = userApps
    .filter((a) => a.status !== 'REJECTED')
    .reduce((acc, cur) => acc + cur.requestedAmount, 0);

  return (
    <div className="space-y-6">
      {/* Page Summary Strip */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-white">
            Active Loan Applications
          </h2>
          <p className="text-xs text-slate-400">
            Track progression across underwriting, partner bank syndication, and capital disbursement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="text-left md:text-right">
            <div className="text-xs text-slate-400">Active Volume</div>
            <div className="text-lg font-display font-bold text-white font-mono tabular-nums">
              ${totalRequested.toLocaleString()}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPortalTab('APPLY')}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Apply for New Loan</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
          {filterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === opt.id
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search application, bank, or ID"
            className="w-full pl-9 pr-3 py-2 min-h-[40px] bg-slate-900 border border-slate-800 focus:border-emerald-500 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Applications List */}
      {filteredApps.length === 0 ? (
        <div className="text-center py-14 px-6 bg-slate-900 rounded-2xl border border-slate-800">
          <FileText className="w-8 h-8 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-white">
            {userApps.length === 0 ? 'No Active Applications' : 'No Matching Applications'}
          </h3>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            {userApps.length === 0
              ? `You have not submitted any loan applications under ${currentTier ? `your ${currentTier.name}` : 'your account'} yet.`
              : 'Try clearing your search query or switching status filters.'}
          </p>
          {userApps.length === 0 ? (
            <button
              type="button"
              onClick={() => setPortalTab('APPLY')}
              className="mt-5 px-4 py-2.5 min-h-[40px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold rounded-xl text-xs cursor-pointer transition-colors"
            >
              Start Loan Application
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('ALL');
              }}
              className="mt-5 px-4 py-2 min-h-[40px] bg-slate-800 hover:bg-slate-700 text-white font-medium rounded-xl text-xs cursor-pointer transition-colors"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredApps.map((app) => {
            const currentStepIdx = pipelineStages.indexOf(app.status);
            const statusInfo = getStatusLabel(app.status);

            return (
              <div
                key={app.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums text-slate-400">
                        {app.applicationNumber}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="font-semibold text-white">
                        {app.instrumentTitle}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className={`font-medium ${statusInfo.color}`}>
                        {statusInfo.text}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Purpose: {app.purpose}
                    </p>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-lg font-display font-bold text-white font-mono tabular-nums">
                      ${app.requestedAmount.toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      {app.termMonths} Months
                    </div>
                  </div>
                </div>

                {/* 5-Step Progress Track */}
                <div className="space-y-2">
                  <div className="grid grid-cols-5 gap-2 text-center text-[11px] font-medium text-slate-500">
                    <div className={currentStepIdx >= 0 ? 'text-emerald-400' : ''}>1. Received</div>
                    <div className={currentStepIdx >= 1 ? 'text-emerald-400' : ''}>2. Underwriting</div>
                    <div className={currentStepIdx >= 2 ? 'text-emerald-400' : ''}>3. Syndicate</div>
                    <div className={currentStepIdx >= 3 ? 'text-emerald-400' : ''}>4. Approved</div>
                    <div className={currentStepIdx >= 4 ? 'text-emerald-400' : ''}>5. Disbursed</div>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5 h-2 bg-slate-950 rounded-full p-0.5">
                    {[0, 1, 2, 3, 4].map((stepIdx) => (
                      <div
                        key={stepIdx}
                        className={`h-full rounded-full transition-colors ${
                          currentStepIdx >= stepIdx ? 'bg-emerald-500' : 'bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Underwriter Notes */}
                {app.underwriterNotes && app.underwriterNotes.length > 0 && (
                  <div className="pt-3 border-t border-slate-800/80 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                      <span className="font-medium">Underwriting Note</span>
                      {app.partnerBank && (
                        <span className="text-emerald-400 font-mono flex items-center gap-1.5">
                          <Building className="w-3.5 h-3.5" />
                          <span>{app.partnerBank}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-slate-300 leading-relaxed">
                      {app.underwriterNotes[app.underwriterNotes.length - 1]}
                    </p>
                  </div>
                )}

                {/* Dates & Broker Action */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-800/80 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-400 tabular-nums">
                    <span>Submitted {app.submittedAt}</span>
                    <span aria-hidden="true">·</span>
                    <span>Updated {app.lastUpdated}</span>
                    {app.estimatedDisbursementDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-400">
                          Est. Disbursement {app.estimatedDisbursementDate}
                        </span>
                      </>
                    )}
                    {app.maturityDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-300">
                          Maturity {app.maturityDate}
                        </span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setPortalTab('MESSAGES')}
                    className="text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Message Broker</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
