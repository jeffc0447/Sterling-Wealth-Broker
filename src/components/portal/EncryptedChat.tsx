import React, { useState, useRef, useEffect } from 'react';
import { useBroker } from '../../context/BrokerContext';
import {
  Send,
  Lock,
  ShieldCheck,
  Paperclip,
  CheckCheck,
  Bot,
  Mail,
  Copy,
  Check,
  RotateCcw,
  Clock,
  UserCheck,
} from 'lucide-react';

interface EncryptedChatProps {
  embedded?: boolean;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const EncryptedChat: React.FC<EncryptedChatProps> = ({ embedded = false }) => {
  const {
    messages,
    sendMessage,
    currentUser,
    chatQuestionCount,
    chatMaxQuestions,
    chatUserIdentity,
    chatSecondsRemaining,
    markChatSessionActive,
    resetChatQuestions,
    supportConfig,
    siteBranding,
  } = useBroker();
  const [inputText, setInputText] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeDomain = (siteBranding.domainName || 'sterlingwealthbroker.com').trim().toLowerCase();
  const agentName = supportConfig?.agentName || 'Jeffery Dean';
  const agentEmail = supportConfig?.agentEmail || 'jeffery@accountant.com';
  const agentSecondaryEmail = supportConfig?.agentSecondaryEmail || `jeffery@${activeDomain}`;
  const supportEmail = supportConfig?.directChannels?.intakeEmail || `support@${activeDomain}`;
  const agentPhone = supportConfig?.agentPhone || '+1 (800) 842-9912';
  const limitReached = chatQuestionCount >= chatMaxQuestions;

  useEffect(() => {
    markChatSessionActive();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    sendMessage(inputText.trim());
    setInputText('');
  };

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(`${agentEmail}, ${agentSecondaryEmail}, ${supportEmail}`);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2500);
  };

  const timerToneClass =
    chatSecondsRemaining !== null && chatSecondsRemaining <= 20
      ? 'text-rose-400 border-rose-500/40 bg-rose-500/10'
      : chatSecondsRemaining !== null && chatSecondsRemaining <= 60
      ? 'text-amber-400 border-amber-500/40 bg-amber-500/10'
      : 'text-slate-300 border-slate-800 bg-slate-900';

  return (
    <div className={`bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col ${embedded ? 'h-[540px]' : 'h-[700px]'}`}>

      {/* Chat Room Top Bar */}
      <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/80 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <div className="w-10 h-10 rounded-full bg-slate-800 border border-emerald-500/40 text-emerald-400 flex items-center justify-center font-bold text-xs">
                <Bot className="w-5 h-5 text-emerald-400" />
              </div>
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-slate-950 rounded-full"></span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-white truncate">
                  Mark robot support
                </h3>
                <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full font-medium">
                  AI Support Active
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                <span className="truncate">AES-256 GCM Encrypted · Assigned Agent: {agentName}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {/* 4-Minute Inactivity Countdown */}
            {chatSecondsRemaining !== null && (
              <div
                title="If 4 minutes pass without a reply from you, this chat ends, clears history, and opens a new session."
                className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-lg border font-mono tabular-nums ${timerToneClass}`}
              >
                <Clock className="w-3 h-3 shrink-0" />
                <span>{formatCountdown(chatSecondsRemaining)}</span>
              </div>
            )}

            {/* Question Count Indicator */}
            <div className="flex items-center gap-1.5 text-xs bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-lg font-mono">
              <span className="text-slate-400 text-[11px]">Questions:</span>
              <span className={`font-bold tabular-nums ${limitReached ? 'text-amber-400' : 'text-emerald-400'}`}>
                {chatQuestionCount} / {chatMaxQuestions}
              </span>
            </div>

            <button
              type="button"
              onClick={() => resetChatQuestions('manual')}
              title="End current chat and start a new session with Mark robot support"
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs flex items-center gap-1 border border-slate-700 transition cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 text-emerald-400" />
              <span>New Session</span>
            </button>
          </div>
        </div>

        {(chatUserIdentity.name || chatUserIdentity.email) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-1.5">
            <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              Identified as{' '}
              <strong className="text-white">{chatUserIdentity.name || 'Guest'}</strong>
              {chatUserIdentity.email ? (
                <>
                  {' '}· <span className="font-mono">{chatUserIdentity.email}</span>
                </>
              ) : null}
            </span>
          </div>
        )}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4 bg-slate-950/40">
        {messages.map((msg) => {
          const isMe = msg.senderRole === 'CLIENT';
          const isSystem = msg.senderRole === 'SYSTEM';

          if (isSystem) {
            return (
              <div key={msg.id} className="flex justify-center my-3">
                <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl px-4 py-2 text-center text-[11px] text-slate-400 max-w-lg flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{msg.text}</span>
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1 px-1">
                <span className="font-medium text-slate-300">{msg.senderName}</span>
                <span>·</span>
                <span className="font-mono">{msg.timestamp}</span>
              </div>

              <div
                className={`max-w-md sm:max-w-lg rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${
                  isMe
                    ? 'bg-emerald-500 text-slate-950 font-medium rounded-tr-none shadow-md shadow-emerald-500/10'
                    : 'bg-slate-800 text-slate-100 rounded-tl-none border border-slate-700/60'
                }`}
              >
                {msg.text}
              </div>

              <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-1 px-1">
                {isMe && <CheckCheck className="w-3 h-3 text-emerald-400" />}
                <span className="font-mono text-[9px]">Encrypted Payload</span>
              </div>
            </div>
          );
        })}

        {limitReached && (
          <div className="mx-auto max-w-xl my-4 bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-950 border-2 border-amber-500/60 rounded-2xl p-5 shadow-2xl shadow-amber-500/10">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-3 flex-1 min-w-0">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 text-[10px] font-semibold border border-amber-500/30">
                    <span>{chatMaxQuestions} Questions Answered · Support Referral</span>
                  </div>
                  <h4 className="text-sm font-bold text-white font-display mt-1">
                    Referred to Support Department &amp; Assigned Specialist
                  </h4>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Mark robot support has answered all {chatMaxQuestions} questions for this session. For further inquiries, bespoke loan structuring, or account assistance, please reach out directly to our Support Department or your assigned specialist below.
                  </p>
                </div>

                {/* Contact Details Box */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    Support Department &amp; Assigned Agent Details
                  </div>
                  <div className="space-y-1">
                    <div>
                      <span className="text-slate-400">Assigned Specialist: </span>
                      <strong className="text-white">{agentName}</strong>
                    </div>
                    <div className="font-mono text-emerald-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <a href={`mailto:${agentEmail}`} className="hover:underline">{agentEmail}</a>
                      <span className="text-slate-500 font-sans">·</span>
                      <a href={`mailto:${agentSecondaryEmail}`} className="hover:underline">{agentSecondaryEmail}</a>
                    </div>
                    <div>
                      <span className="text-slate-400">Support Department: </span>
                      <a href={`mailto:${supportEmail}`} className="font-mono text-sky-400 hover:underline">{supportEmail}</a>
                    </div>
                    <div>
                      <span className="text-slate-400">Direct Phone: </span>
                      <span className="text-slate-200 font-mono">{agentPhone}</span>
                    </div>
                    {currentUser.assignedBroker && (
                      <div>
                        <span className="text-slate-400">Assigned Broker: </span>
                        <span className="text-slate-200">{currentUser.assignedBroker}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition cursor-pointer"
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copied Emails</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Support Emails</span>
                      </>
                    )}
                  </button>

                  <a
                    href={`mailto:${agentEmail},${agentSecondaryEmail},${supportEmail}?subject=${encodeURIComponent(`Support Referral - ${chatUserIdentity.name || currentUser.name}`)}&body=${encodeURIComponent(`Hello ${agentName},\n\nI was referred by Mark robot support after 10 questions in the encrypted broker chat.\nName: ${chatUserIdentity.name || currentUser.name}\nMembership Email: ${chatUserIdentity.email || currentUser.email}\n\nMy inquiry:\n`)}`}
                    className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-md shadow-emerald-500/20"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email Support / Agent</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => resetChatQuestions('manual')}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl text-xs flex items-center gap-1 transition ml-auto cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Start New Session</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Chat Input Bar */}
      <div className="p-3.5 bg-slate-950 border-t border-slate-800 space-y-1.5">
        <form onSubmit={handleSend} className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setInputText((prev) => prev ? `${prev} [Attached Term Sheet Addition]` : 'Please find attached the signed board resolution.');
            }}
            title="Attach file from Document Vault"
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              limitReached
                ? `10-question limit reached — contact ${agentName} or start a new session...`
                : !chatUserIdentity.name && !chatUserIdentity.email
                ? 'Enter your full name & membership email, or ask a question...'
                : 'Ask Mark robot support about tiers, loans, rates, payments, or KYC...'
            }
            className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
          />

          <button
            type="submit"
            disabled={!inputText.trim()}
            className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-600 text-slate-950 font-semibold rounded-xl text-xs transition-colors flex items-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Send</span>
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
        <div className="flex items-center justify-between text-[10px] text-slate-500 px-1">
          <span>Mark robot support · Up to {chatMaxQuestions} questions per session</span>
          <span>Auto-clears &amp; restarts after 4 min without reply</span>
        </div>
      </div>

    </div>
  );
};
