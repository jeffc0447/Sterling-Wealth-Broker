import React, { useEffect, useState } from 'react';
import { Lock, MessageSquareLock, X, Bot } from 'lucide-react';
import { useBroker } from '../../context/BrokerContext';
import { PortalHeader } from './PortalHeader';
import { PortalOverview } from './PortalOverview';
import { LoanApplicationWizard } from './LoanApplicationWizard';
import { DocumentVault } from './DocumentVault';
import { PaymentHistory } from './PaymentHistory';
import { EncryptedChat } from './EncryptedChat';

export const ClientPortal: React.FC = () => {
  const [isFloatingChatOpen, setIsFloatingChatOpen] = useState(false);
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
            Return & Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col relative">
      <PortalHeader />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {portalTab === 'OVERVIEW' && <PortalOverview />}
        {portalTab === 'APPLY' && <LoanApplicationWizard />}
        {portalTab === 'DOCUMENTS' && <DocumentVault />}
        {portalTab === 'PAYMENTS' && <PaymentHistory />}
        {portalTab === 'MESSAGES' && <EncryptedChat />}
      </main>

      {/* Floating Right-Hand-Side Encrypted Broker Chat Feature Widget */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
        {isFloatingChatOpen ? (
          <div className="w-[90vw] sm:w-[420px] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-200">
            <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span>Encrypted Broker Chat</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  </h4>
                  <span className="text-[10px] text-slate-400 font-mono">AES-256 GCM Secure Desk</span>
                </div>
              </div>
              <button
                onClick={() => setIsFloatingChatOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
                title="Close chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[500px] overflow-y-auto">
              <EncryptedChat embedded={true} />
            </div>
          </div>
        ) : (
          <button
            onClick={() => setIsFloatingChatOpen(true)}
            className="group relative flex items-center gap-3 px-4 py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-2xl shadow-2xl shadow-emerald-500/30 transition-all hover:scale-105 active:scale-95 cursor-pointer border border-emerald-400/40"
            title="Open Encrypted Broker Chat"
          >
            <div className="relative">
              <MessageSquareLock className="w-5 h-5 text-slate-950" />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-slate-950 rounded-full flex items-center justify-center">
                <span className="w-1.5 h-1.5 bg-emerald-300 rounded-full animate-ping"></span>
              </span>
            </div>
            <div className="text-left">
              <span className="text-xs font-bold block leading-tight">Encrypted Broker Chat</span>
              <span className="text-[10px] font-mono font-semibold text-slate-900/80">Active AI & Underwriter</span>
            </div>
            {chatQuestionCount > 0 && (
              <span className="ml-1 w-5 h-5 rounded-full bg-slate-950 text-emerald-400 font-mono text-[10px] font-bold flex items-center justify-center">
                {chatQuestionCount}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
};

