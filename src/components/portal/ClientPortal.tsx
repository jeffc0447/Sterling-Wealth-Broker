import React, { useEffect, useState } from 'react';
import { Lock, MessageSquareLock, X, Bot } from 'lucide-react';
import { useBroker } from '../../context/BrokerContext';
import { PortalSidebar, PORTAL_PAGE_META } from './PortalSidebar';
import { PortalHeader } from './PortalHeader';
import { PortalOverview } from './PortalOverview';
import { PortalApplications } from './PortalApplications';
import { ClientMembershipPlans } from './ClientMembershipPlans';
import { TierLoanDateEngine } from './TierLoanDateEngine';
import { LoanApplicationWizard } from './LoanApplicationWizard';
import { DocumentVault } from './DocumentVault';
import { PaymentHistory } from './PaymentHistory';
import { EncryptedChat } from './EncryptedChat';

export const ClientPortal: React.FC = () => {
  const [isFloatingChatOpen, setIsFloatingChatOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const {
    portalTab,
    isClientAuthenticated,
    currentUser,
    setCurrentView,
    setShowLoginModal,
    chatQuestionCount,
  } = useBroker();

  const hasValidSession = Boolean(isClientAuthenticated && currentUser?.email);

  useEffect(() => {
    if (!hasValidSession) {
      setCurrentView('PUBLIC');
      setShowLoginModal(true);
    }
  }, [hasValidSession, setCurrentView, setShowLoginModal]);

  useEffect(() => {
    if (portalTab === 'MESSAGES' && isFloatingChatOpen) {
      setIsFloatingChatOpen(false);
    }
  }, [portalTab, isFloatingChatOpen]);

  if (!hasValidSession) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-white">Membership Sign-In Required</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Your session is inactive or your membership profile has been removed. Please sign in with an active membership account or create a new account to access the client dashboard.
          </p>
          <button
            type="button"
            onClick={() => {
              setCurrentView('PUBLIC');
              setShowLoginModal(true);
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
          >
            Return &amp; Sign In
          </button>
        </div>
      </div>
    );
  }

  const pageMeta = PORTAL_PAGE_META[portalTab];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex relative">
      {/* Left-Hand Side Navigation Menu */}
      <PortalSidebar
        mobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <PortalHeader onOpenMobileMenu={() => setIsMobileMenuOpen(true)} />

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {portalTab !== 'OVERVIEW' && (
            <p className="text-xs text-slate-400">{pageMeta.description}</p>
          )}

          {portalTab === 'OVERVIEW' && <PortalOverview />}
          {portalTab === 'MEMBERSHIP_PLANS' && <ClientMembershipPlans />}
          {portalTab === 'APPLICATIONS' && <PortalApplications />}
          {portalTab === 'APPLY' && <LoanApplicationWizard />}
          {portalTab === 'LOAN_SCHEDULE' && <TierLoanDateEngine />}
          {portalTab === 'DOCUMENTS' && <DocumentVault />}
          {portalTab === 'PAYMENTS' && <PaymentHistory />}
          {portalTab === 'MESSAGES' && <EncryptedChat />}
        </main>
      </div>

      {/* Floating Broker Chat Shortcut (hidden when already on dedicated Messages page) */}
      {portalTab !== 'MESSAGES' && (
        <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
          {isFloatingChatOpen ? (
            <div className="w-[90vw] sm:w-[400px] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-200">
              <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white">Broker Messages</h4>
                    <span className="text-[11px] text-slate-400">Encrypted direct desk</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFloatingChatOpen(false)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
                  aria-label="Close chat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-[480px] overflow-y-auto">
                <EncryptedChat embedded={true} />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsFloatingChatOpen(true)}
              className="flex items-center gap-2.5 px-4 py-3 min-h-[44px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold rounded-xl shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
              aria-label="Open broker chat"
            >
              <MessageSquareLock className="w-4 h-4 text-slate-950 shrink-0" />
              <span className="text-xs whitespace-nowrap">Broker Chat</span>
              {chatQuestionCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-slate-950 text-emerald-400 font-mono tabular-nums text-[11px] font-bold">
                  {chatQuestionCount}
                </span>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
