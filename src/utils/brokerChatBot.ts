import {
  BrokerMessage,
  FinancialInstrument,
  LoanApplication,
  MembershipTier,
  SupportAndCryptoConfig,
  UserProfile,
  VaultDocument,
} from '../types';
import { getDomainEmail } from './domainHelper';

export const MARK_BOT_NAME = 'Mark robot support';
export const MAX_CHAT_QUESTIONS = 10;
export const CHAT_INACTIVITY_TIMEOUT_MS = 4 * 60 * 1000; // 4 minutes

export interface ChatUserIdentity {
  name?: string;
  email?: string;
}

export function createMarkWelcomeMessages(
  timestamp: string,
  companyName: string = 'Sterling Wealth Brokerage',
  reason: 'initial' | 'manual' | 'timeout' = 'initial'
): BrokerMessage[] {
  const sysText =
    reason === 'timeout'
      ? 'Previous chat session ended after 4 minutes of inactivity without a reply. The previous conversation has been cleared and a new AES-256 GCM encrypted session is now open.'
      : reason === 'manual'
      ? 'Previous chat conversation cleared. A new AES-256 GCM encrypted session has been opened with Mark robot support.'
      : 'Encrypted end-to-end channel established. AES-256 GCM session active with Mark robot support.';

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  return [
    {
      id: `msg-sys-${suffix}`,
      senderRole: 'SYSTEM',
      senderName: 'Broker Security Core',
      text: sysText,
      timestamp,
      isEncrypted: true,
    },
    {
      id: `msg-mark-${suffix}`,
      senderRole: 'BROKER',
      senderName: MARK_BOT_NAME,
      text: `Welcome to ${companyName}! I am Mark robot support, your encrypted broker assistant. Before we proceed, please identify yourself by sharing your full name and your membership email address. I can also answer accurate questions about our membership tiers, loan facilities, interest rates, eligibility, payments, Account Department clearance, KYC document vault, and support services.`,
      timestamp,
      isEncrypted: true,
    },
  ];
}

export function isMarkWelcomeSession(messages: BrokerMessage[]): boolean {
  return messages.some(
    (m) =>
      m.senderName === MARK_BOT_NAME ||
      (typeof m.text === 'string' && m.text.toLowerCase().includes('mark robot support'))
  );
}

const QUESTION_TOPIC_REGEX =
  /\?|(\b(tier|tiers|silver|gold|platinum|diamond|loan|loans|credit|facility|facilities|instrument|instruments|rate|rates|apr|interest|discount|limit|limits|borrow|borrowing|price|pricing|cost|fee|fees|charge|surcharge|refund|cancel|cancellation|wire|bank|transfer|crypto|bitcoin|btc|eth|usdc|usdt|sol|card|stripe|sepa|payment|payments|pay|paid|receipt|proof|slip|clearance|account department|approve|approval|approved|decline|declined|pending|under review|upgrade|downgrade|kyc|document|documents|doc|docs|vault|passport|statement|statements|tax|encrypt|encrypted|encryption|security|apply|application|applications|status|track|submit|turnaround|sla|fast|long|time|hours|days|eligib|score|fico|dscr|income|revenue|collateral|partner|lender|lenders|bankers|jpmorgan|barclays|wells fargo|hsbc|goldman|blackstone|ubs|morgan stanley|pnc|caterpillar|mortgage|property|equipment|fleet|revolving|personal|commercial|sblc|mt760|guarantee|broker|support|agent|specialist|contact|phone|call|office|address|desk|regional|renewal|renew|expire|expiry|password|login|register|signup|sign up|membership|package|packages|service|services|what|how|when|where|why|who|which|can i|do you|does|tell me|explain|help|timeout|reset|limit)\b)/i;

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

function cleanExtractedName(raw: string): string | undefined {
  const cleaned = raw
    .replace(/\b(and|my|email|is|address|membership|member|account|mail|e-mail|id|hi|hello|hey|good morning|good afternoon|good evening|please|thanks|thank you|dear)\b/gi, ' ')
    .replace(/[^a-zA-Z' -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 60) return undefined;
  const words = cleaned.split(' ').filter((w) => w.length >= 2);
  if (words.length === 0 || words.length > 4) return undefined;
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function extractIdentityFromMessage(text: string): {
  name?: string;
  email?: string;
  isPureIdentity: boolean;
} {
  const trimmed = text.trim();
  const emailMatch = trimmed.match(EMAIL_REGEX);
  const email = emailMatch ? emailMatch[0].toLowerCase() : undefined;

  let name: string | undefined;

  const explicitNameMatch = trimmed.match(
    /(?:my\s+name\s+is|i\s+am|i'm|this\s+is|name\s*[:=-])\s*([a-zA-Z][a-zA-Z' -]{1,45})/i
  );
  if (explicitNameMatch?.[1]) {
    name = cleanExtractedName(explicitNameMatch[1]);
  } else if (email) {
    // Strip the email and see if what remains looks like a person's name
    const withoutEmail = trimmed.replace(EMAIL_REGEX, ' ');
    name = cleanExtractedName(withoutEmail);
  }

  const withoutEmailAndName = trimmed
    .replace(EMAIL_REGEX, '')
    .replace(/(?:my\s+name\s+is|i\s+am|i'm|this\s+is|name\s*[:=-])\s*[a-zA-Z' -]+/i, '')
    .replace(/(?:my\s+membership\s+email\s+is|my\s+email\s+is|email\s*[:=-]|membership\s+email\s*[:=-]|address\s*[:=-])/gi, '')
    .replace(/[.,;:\-()]+/g, ' ')
    .trim();

  const hasBrokerQuestion = QUESTION_TOPIC_REGEX.test(withoutEmailAndName);
  const isPureIdentity = Boolean((email || name) && !hasBrokerQuestion);

  return { name, email, isPureIdentity };
}

export interface MarkBotReplyParams {
  text: string;
  currentQuestionCount: number;
  maxQuestions?: number;
  identity: ChatUserIdentity;
  currentUser: UserProfile;
  tiers: MembershipTier[];
  instruments: FinancialInstrument[];
  applications: LoanApplication[];
  documents: VaultDocument[];
  supportConfig: SupportAndCryptoConfig;
  domainName?: string;
  companyName?: string;
}

export interface MarkBotReplyResult {
  reply: string;
  updatedIdentity: ChatUserIdentity;
  countedAsQuestion: boolean;
  newQuestionCount: number;
  handedOffToCare: boolean;
}

function buildReferralBlock(
  supportConfig: SupportAndCryptoConfig,
  domainName: string | undefined,
  currentUser: UserProfile
): string {
  const primaryMail = supportConfig.agentEmail || 'jeffery@accountant.com';
  const secondaryMail = getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', domainName);
  const agentName = supportConfig.agentName || 'Jeffery Dean';
  const agentTitle = supportConfig.agentTitle || 'Senior Customer Care Specialist';
  const agentPhone = supportConfig.agentPhone || '+1 (800) 842-9912';
  const supportEmail = supportConfig.directChannels?.intakeEmail || getDomainEmail(undefined, 'support', domainName);
  const assignedBroker = currentUser.assignedBroker || 'Sterling Underwriting Desk';

  return (
    `Please contact our Support Department or your assigned specialist for further assistance:\n` +
    `• Assigned Agent Specialist: ${agentName} (${agentTitle})\n` +
    `• Specialist Emails: ${primaryMail} | ${secondaryMail}\n` +
    `• Direct Phone: ${agentPhone}\n` +
    `• Support Department Email: ${supportEmail}\n` +
    `• Assigned Broker: ${assignedBroker}\n` +
    (supportConfig.telegramHandle ? `• Telegram Desk: ${supportConfig.telegramHandle}\n` : '') +
    `You may also click "Start New Session" anytime to begin a fresh chat session with Mark robot support.`
  );
}

function formatTierLine(t: MembershipTier): string {
  return `• ${t.name} (${t.badge}): $${t.price.toLocaleString()} / ${t.period} — borrowing limit up to $${t.maxLoanLimit.toLocaleString()}, ${t.aprDiscount}% APR discount, ${t.processingSLA} SLA${t.dedicatedBroker ? ', dedicated broker included' : ''}.`;
}

export function generateMarkBotReply(params: MarkBotReplyParams): MarkBotReplyResult {
  const {
    text,
    currentQuestionCount,
    maxQuestions = MAX_CHAT_QUESTIONS,
    identity,
    currentUser,
    tiers,
    instruments,
    applications,
    documents,
    supportConfig,
    domainName,
    companyName = 'Sterling Wealth Brokerage',
  } = params;

  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  // Extract name / membership email if provided
  const extracted = extractIdentityFromMessage(trimmed);
  const updatedIdentity: ChatUserIdentity = {
    name: extracted.name || identity.name,
    email: extracted.email || identity.email,
  };

  const identityPrefix =
    extracted.name || extracted.email
      ? (() => {
          const parts: string[] = [];
          if (extracted.name) parts.push(`Name: ${extracted.name}`);
          if (extracted.email) parts.push(`Membership Email: ${extracted.email}`);
          const matchNote =
            extracted.email && currentUser.email && extracted.email === currentUser.email.toLowerCase()
              ? ' (matched to your active portal account)'
              : '';
          return `Thank you for identifying yourself (${parts.join(', ')})${matchNote}. `;
        })()
      : '';

  const addressName = updatedIdentity.name ? `${updatedIdentity.name}, ` : '';

  // Pure identity response does NOT consume one of the 10 service questions
  if (extracted.isPureIdentity && currentQuestionCount < maxQuestions) {
    const missingPart = !updatedIdentity.name
      ? 'Could you also share your full name?'
      : !updatedIdentity.email
      ? 'Could you also share your membership email address?'
      : 'How may I assist you with our brokerage services today? You can ask about membership tiers, loan products, interest rates, payments, Account Department clearance, KYC vault documents, or your application status.';

    return {
      reply: `${identityPrefix}${missingPart}`,
      updatedIdentity,
      countedAsQuestion: false,
      newQuestionCount: currentQuestionCount,
      handedOffToCare: false,
    };
  }

  // Already reached the 10-question handoff threshold
  if (currentQuestionCount >= maxQuestions) {
    return {
      reply:
        `Thank you, ${addressName}I have already answered all ${maxQuestions} automated questions allowed for this session.\n\n` +
        buildReferralBlock(supportConfig, domainName, currentUser),
      updatedIdentity,
      countedAsQuestion: false,
      newQuestionCount: currentQuestionCount,
      handedOffToCare: true,
    };
  }

  const newCount = currentQuestionCount + 1;
  const activeDomain = (domainName || 'sterlingwealthbroker.com').trim().toLowerCase();
  const careAgent = supportConfig.agentName || 'Jeffery Dean';
  const careEmail = supportConfig.agentEmail || 'jeffery@accountant.com';
  const careSecondary = getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', activeDomain);
  const supportEmail = supportConfig.directChannels?.intakeEmail || `support@${activeDomain}`;

  // Gentle identity reminder if user hasn't shared name/email yet (on early questions)
  const identityReminder =
    !updatedIdentity.name && !updatedIdentity.email && newCount <= 2
      ? `\n\nWhenever convenient, please also share your full name and membership email address so I can personalize your support session.`
      : '';

  let answer = '';

  // 1. Specific tier lookup
  const matchedTier = tiers.find((t) => {
    const idMatch = lower.includes(t.id.toLowerCase());
    const nameMatch = lower.includes(t.name.toLowerCase());
    return idMatch || nameMatch;
  });

  // 2. Specific instrument lookup
  const matchedInstrument = instruments.find((inst) => {
    const words = inst.title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 5 && !['facility', 'credit', 'financing', 'acquisition', 'corporate', 'executive', 'private'].includes(w));
    return (
      lower.includes(inst.title.toLowerCase()) ||
      (words.length > 0 && words.some((w) => lower.includes(w)))
    );
  });

  // 3. Intent matching with accurate live brokerage data
  if (
    lower.includes('who are you') ||
    lower.includes('your name') ||
    (lower.includes('mark') && lower.includes('robot')) ||
    (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/.test(lower) && trimmed.split(/\s+/).length <= 5)
  ) {
    answer =
      `I am Mark robot support, the encrypted AI brokerage assistant for ${companyName}. I can give you accurate answers on:\n` +
      `• Membership tiers, pricing, limits & APR discounts\n` +
      `• Loan products & financial instruments\n` +
      `• Interest rates, eligibility & turnaround SLAs\n` +
      `• Bank wire, card & crypto payments and Account Department clearance\n` +
      `• KYC Document Vault & encryption standards\n` +
      `• Your application status & contacting Support / your assigned agent specialist.`;
  } else if (
    lower.includes('timeout') ||
    lower.includes('4 min') ||
    lower.includes('4min') ||
    lower.includes('inactive') ||
    lower.includes('10 question') ||
    lower.includes('how many question') ||
    lower.includes('how does this chat') ||
    lower.includes('how does chat')
  ) {
    answer =
      `This encrypted chat session is handled by Mark robot support:\n` +
      `• Automated Q&A Limit: I answer up to ${maxQuestions} questions per session, after which I refer you directly to our Support Department or your assigned specialist (${careAgent}).\n` +
      `• Inactivity Rule: If 4 minutes pass without a reply from you, the system automatically ends the chat, clears the previous conversation, and opens a fresh session.`;
  } else if (
    (lower.includes('my application') ||
      lower.includes('application status') ||
      lower.includes('my loan') ||
      lower.includes('track') ||
      lower.includes('swb-')) &&
    applications
  ) {
    const userApps = applications.filter(
      (a) =>
        a.userId === currentUser.id ||
        (currentUser.email && a.applicantEmail?.toLowerCase() === currentUser.email.toLowerCase())
    );
    if (userApps.length > 0) {
      const list = userApps
        .slice(0, 4)
        .map(
          (a) =>
            `• #${a.applicationNumber} — ${a.instrumentTitle}: $${a.requestedAmount.toLocaleString()} | Status: ${a.status.replace('_', ' ')}${a.partnerBank ? ` (${a.partnerBank})` : ''}`
        )
        .join('\n');
      answer = `Here are your current loan applications on file:\n${list}\n\nYou can inspect full 5-stage progress in the "My Applications" tab of your left-hand portal menu.`;
    } else {
      answer = `I do not see any submitted loan applications linked to your current profile yet. You can start a new request anytime from the "Apply for Loan" page in your left-hand portal menu, subject to your approved membership tier limit.`;
    }
  } else if (
    matchedTier &&
    (lower.includes('tier') ||
      lower.includes('plan') ||
      lower.includes('package') ||
      lower.includes('price') ||
      lower.includes('cost') ||
      lower.includes('limit') ||
      lower.includes('benefit') ||
      lower.includes('feature') ||
      lower.includes('tell me about') ||
      lower.includes('what is') ||
      lower.includes('how much') ||
      lower.split(/\s+/).length <= 3)
  ) {
    const topFeatures = matchedTier.features.slice(0, 5).map((f) => `  - ${f}`).join('\n');
    answer =
      `Here are the exact details for **${matchedTier.name}** (${matchedTier.badge}):\n` +
      `• Price: $${matchedTier.price.toLocaleString()} / ${matchedTier.period}\n` +
      `• Max Borrowing Limit: $${matchedTier.maxLoanLimit.toLocaleString()}\n` +
      `• APR Discount: ${matchedTier.aprDiscount}% off standard partner rates\n` +
      `• Review Turnaround SLA: ${matchedTier.processingSLA}\n` +
      `• Dedicated Broker: ${matchedTier.dedicatedBroker ? 'Yes — Senior broker assigned' : 'Standard desk review'}\n` +
      `• Key Benefits:\n${topFeatures}\n` +
      `Note: All membership tier packages require manual approval from the Admin Panel Tier Approval Queue after payment clearance by the Account Department.`;
  } else if (
    lower.includes('tier') ||
    lower.includes('membership') && (lower.includes('plan') || lower.includes('package') || lower.includes('price') || lower.includes('cost') || lower.includes('compare') || lower.includes('benefit') || lower.includes('option') || lower.includes('available')) ||
    lower.includes('packages') ||
    lower.includes('plans') ||
    lower.includes('how much') ||
    lower.includes('pricing') ||
    lower.includes('borrowing limit') ||
    lower.includes('max loan') ||
    lower.includes('loan limit')
  ) {
    const tierLines = tiers.map(formatTierLine).join('\n');
    answer =
      `Here are our current ${companyName} membership tier packages:\n${tierLines}\n\n` +
      `All tier packages are activated manually from the Tier Approval Queue after your payment copy is cleared by the Account Department.`;
  } else if (
    lower.includes('upgrade') ||
    lower.includes('pending') ||
    lower.includes('under review') ||
    lower.includes('approval') ||
    lower.includes('approve') ||
    lower.includes('decline') ||
    lower.includes('declined') ||
    lower.includes('tier status') ||
    lower.includes('account department') ||
    lower.includes('clearance') ||
    lower.includes('payment copy') ||
    lower.includes('payment slip') ||
    lower.includes('receipt') ||
    lower.includes('proof')
  ) {
    const pending = currentUser.pendingUpgrade;
    const statusLine = pending
      ? `Your current request (${pending.requestId} for ${pending.requestedTierName}, $${pending.requestedAmount.toLocaleString()} USD) is currently ${pending.status === 'REJECTED' ? 'Declined (action required — please resubmit a clear payment copy)' : 'Pending & Under Review awaiting payment clearance from the Account Department'}${pending.proofAttachmentName ? ` — attached receipt on file: ${pending.proofAttachmentName}` : ' — awaiting your attached payment copy'}.`
      : currentUser.membershipTierId
      ? `Your active approved membership tier is ${tiers.find((t) => t.id === currentUser.membershipTierId)?.name || currentUser.membershipTierId}.`
      : `You do not currently have an approved membership tier assigned yet.`;

    answer =
      `How membership tier approval works at ${companyName}:\n` +
      `1. Membership tiers are never auto-approved upon registration.\n` +
      `2. After you pay and attach a copy of your payment slip, the system acknowledges it and places your tier package on **Pending & Under Review**, awaiting payment clearance from the **Account Department**.\n` +
      `3. Once cleared and approved or declined in the Admin Panel Tier Approval Queue, your dashboard updates immediately.\n\n` +
      `Your account status: ${statusLine}`;
  } else if (
    lower.includes('wire') ||
    lower.includes('bank transfer') ||
    lower.includes('routing') ||
    lower.includes('swift') ||
    lower.includes('iban') ||
    lower.includes('escrow') ||
    lower.includes('crypto') ||
    lower.includes('btc') ||
    lower.includes('bitcoin') ||
    lower.includes('eth') ||
    lower.includes('usdc') ||
    lower.includes('usdt') ||
    lower.includes('solana') ||
    lower.includes('sol') ||
    lower.includes('stripe') ||
    lower.includes('card') ||
    lower.includes('sepa') ||
    lower.includes('how to pay') ||
    lower.includes('payment method') ||
    lower.includes('payment')
  ) {
    const bw = supportConfig.bankWire;
    const gateways: string[] = [];
    if (supportConfig.enabledGateways?.wire !== false) gateways.push('Bank Wire / SEPA Transfer');
    if (supportConfig.enabledGateways?.card !== false) gateways.push('Credit/Debit Card (Stripe)');
    if (supportConfig.enabledGateways?.crypto !== false) gateways.push('Cryptocurrency (BTC, ETH, USDC, USDT, SOL)');
    answer =
      `Accepted payment rails: ${gateways.join(', ')}.\n\n` +
      `Institutional Bank Wire Details:\n` +
      `• Bank: ${bw?.bankName || 'JPMorgan Chase Bank, N.A.'}\n` +
      `• Account Name: ${bw?.accountName || `${companyName} Global Escrow LLC`}\n` +
      `• Account No.: ${bw?.accountNumber || 'Available at checkout'}\n` +
      `• Routing / SWIFT: ${bw?.routingCode || '021000021'} / ${bw?.swiftBic || 'CHASUS33'}\n` +
      `• Reference Prefix: ${bw?.referencePrefix || 'SWB-WIRE'}\n\n` +
      `After submitting payment, attach your receipt copy at checkout or on your dashboard. It will be placed on Pending & Under Review awaiting payment clearance from the Account Department.`;
  } else if (
    lower.includes('rate') ||
    lower.includes('apr') ||
    lower.includes('interest') ||
    lower.includes('prepay') ||
    lower.includes('sofr')
  ) {
    const instRates = instruments
      .map((i) => `• ${i.title}: ${i.aprRange}`)
      .join('\n');
    const discounts = tiers
      .map((t) => `${t.name} (-${t.aprDiscount}%)`)
      .join(', ');
    answer =
      `Our financing rates are benchmarked against institutional credit markets and SOFR with direct member APR discounts:\n` +
      `${instRates}\n\n` +
      `Tier APR Discounts: ${discounts}. Selected facilities also offer zero early-prepayment penalties depending on the partner lender term sheet.`;
  } else if (
    lower.includes('sla') ||
    lower.includes('turnaround') ||
    lower.includes('how fast') ||
    lower.includes('how long') ||
    lower.includes('processing time') ||
    lower.includes('funding time') ||
    lower.includes('disburse')
  ) {
    const slaLines = tiers
      .map((t) => `• ${t.name}: ${t.processingSLA}`)
      .join('\n');
    answer =
      `Review turnaround times depend on your approved membership tier:\n${slaLines}\n\n` +
      `Payment verification by the Account Department typically completes within 12–24 hours once a clear payment slip is attached. KYC document vault verification typically takes 24–48 business hours.`;
  } else if (
    lower.includes('kyc') ||
    lower.includes('document') ||
    lower.includes('vault') ||
    lower.includes('passport') ||
    lower.includes('bank statement') ||
    lower.includes('tax return') ||
    lower.includes('encrypt') ||
    lower.includes('security') ||
    lower.includes('safe') ||
    lower.includes('privacy') ||
    lower.includes('sha-256')
  ) {
    const userDocs = documents.filter((d) => d.userId === currentUser.id);
    const docStatusSummary =
      userDocs.length > 0
        ? ` You currently have ${userDocs.length} file(s) in your vault (${userDocs.filter((d) => d.status === 'VERIFIED').length} verified).`
        : '';
    answer =
      `Our Encrypted Document Vault protects your files with AES-256 GCM encryption and immutable SHA-256 audit hashes.${docStatusSummary}\n\n` +
      `Accepted KYC & underwriting documents include:\n` +
      `• Government-issued Passport, Driver's License, or National ID\n` +
      `• 3–6 months of personal or corporate bank statements\n` +
      `• Tax returns (last 2 years), Profit & Loss statements, or balance sheets\n` +
      `• Business registration / Operating Agreement (for commercial loans)\n` +
      `Compliance reviews typically finish within 24–48 business hours.`;
  } else if (
    lower.includes('partner') ||
    lower.includes('lender') ||
    lower.includes('which bank') ||
    lower.includes('who funds') ||
    lower.includes('underwriter')
  ) {
    const uniqueLenders = Array.from(
      new Set(instruments.flatMap((i) => i.partnerLenders || []))
    );
    answer =
      `${companyName} syndicates loans and credit instruments across Tier-1 partner institutions including: ${uniqueLenders.join(', ')}.\n\n` +
      `Your assigned broker matches your submitted financial package to the best-fit partner lender based on your approved tier, loan size, and credit profile.`;
  } else if (
    lower.includes('eligib') ||
    lower.includes('qualify') ||
    lower.includes('credit score') ||
    lower.includes('fico') ||
    lower.includes('dscr') ||
    lower.includes('requirement') ||
    lower.includes('income') ||
    lower.includes('revenue')
  ) {
    answer =
      `Key eligibility guidelines across our loan programs:\n` +
      `• Personal Credit Facility: Verifiable income > $110,000/yr, credit score 700+, DTI below 35%.\n` +
      `• Corporate Revolving Line: 18+ months in business, $350,000+ annual gross revenue, owner FICO 670+.\n` +
      `• Equipment Financing: Dealer quote/invoice, business in good standing, positive trade credit.\n` +
      `• Commercial Property Facility: DSCR ≥ 1.25x, accredited appraisal, minimum 20% equity.\n` +
      `• Securities-Backed / Private Placement: Eligible custodian assets ≥ $2,000,000 and AML declaration.`;
  } else if (
    matchedInstrument ||
    lower.includes('loan') ||
    lower.includes('credit') ||
    lower.includes('mortgage') ||
    lower.includes('equipment') ||
    lower.includes('fleet') ||
    lower.includes('sblc') ||
    lower.includes('mt760') ||
    lower.includes('guarantee') ||
    lower.includes('instrument') ||
    lower.includes('product') ||
    lower.includes('service') ||
    lower.includes('financing') ||
    lower.includes('borrow')
  ) {
    if (matchedInstrument) {
      answer =
        `Accurate details for **${matchedInstrument.title}** (${matchedInstrument.category}):\n` +
        `• Amount Range: $${matchedInstrument.minAmount.toLocaleString()} – $${matchedInstrument.maxAmount.toLocaleString()}\n` +
        `• APR Range: ${matchedInstrument.aprRange}\n` +
        `• Terms: ${matchedInstrument.termOptions}\n` +
        `• Turnaround: ${matchedInstrument.turnaround}\n` +
        `• Minimum Tier Required: ${matchedInstrument.minTierRequired.toUpperCase()}\n` +
        `• Partner Lenders: ${matchedInstrument.partnerLenders.join(', ')}\n` +
        `• Key Eligibility: ${matchedInstrument.eligibility.slice(0, 3).join('; ')}.\n` +
        `• Required Docs: ${matchedInstrument.documentsRequired.slice(0, 3).join('; ')}.`;
    } else {
      const catalog = instruments
        .map(
          (i) =>
            `• ${i.title} (${i.category}): $${i.minAmount.toLocaleString()}–$${i.maxAmount.toLocaleString()}, ${i.aprRange}, min tier: ${i.minTierRequired.toUpperCase()}`
        )
        .join('\n');
      answer =
        `${companyName} provides structured personal, commercial, asset-backed, and private-wealth credit facilities:\n` +
        `${catalog}\n\n` +
        `We also assist institutional clients with Standby Letters of Credit (MT760), Bank Guarantees, and syndicated debt structuring. Ask about any specific product for full eligibility and document requirements.`;
    }
  } else if (
    lower.includes('apply') ||
    lower.includes('how do i get') ||
    lower.includes('how to start') ||
    lower.includes('process') ||
    lower.includes('step')
  ) {
    answer =
      `Here is the step-by-step process to obtain financing with ${companyName}:\n` +
      `1. Register your account and choose a membership tier package.\n` +
      `2. Submit payment and attach your payment copy — it goes to Pending & Under Review for Account Department clearance.\n` +
      `3. Once approved from the Tier Approval Queue, upload required KYC documents to your encrypted Document Vault.\n` +
      `4. Submit your facility application from "Apply for Loan" in the left-hand menu.\n` +
      `5. Track underwriting, partner bank submission, approval, and disbursement live in "My Applications".`;
  } else if (
    lower.includes('refund') ||
    lower.includes('cancel') ||
    lower.includes('origination') ||
    lower.includes('commission') ||
    lower.includes('hidden fee')
  ) {
    answer =
      `Regarding fees and billing:\n` +
      `• Membership retainers are billed per each tier's cycle (quarterly for Silver/Gold, annually for Platinum/Diamond).\n` +
      `• Platinum Prestige includes origination fee waivers from partner banks; Diamond Syndicate includes zero origination surcharge from our broker network.\n` +
      `• For billing adjustments, cancellation requests, or refund reviews, please contact the Support Department (${supportEmail}) or ${careAgent} (${careEmail}).`;
  } else if (
    lower.includes('support') ||
    lower.includes('contact') ||
    lower.includes('agent') ||
    lower.includes('human') ||
    lower.includes('specialist') ||
    lower.includes('phone') ||
    lower.includes('call') ||
    lower.includes('email') ||
    lower.includes('office') ||
    lower.includes('address') ||
    lower.includes('domain') ||
    lower.includes('telegram') ||
    lower.includes('desk') ||
    lower.includes('hours')
  ) {
    const desks = (supportConfig.regionalDesks || [])
      .slice(0, 3)
      .map((d) => `• ${d.name}: ${d.phone} | ${d.email}`)
      .join('\n');
    answer =
      `You can reach our Support Department and your assigned specialist directly:\n` +
      `• Assigned Specialist: ${careAgent} (${supportConfig.agentTitle || 'Senior Customer Care Specialist'})\n` +
      `• Specialist Emails: ${careEmail} | ${careSecondary}\n` +
      `• Phone: ${supportConfig.agentPhone || '+1 (800) 842-9912'}\n` +
      `• Support Email: ${supportEmail}\n` +
      `• Website / Domain: ${activeDomain}\n` +
      (supportConfig.telegramHandle ? `• Telegram: ${supportConfig.telegramHandle}\n` : '') +
      (desks ? `\nRegional Desks:\n${desks}` : '');
  } else if (
    lower.includes('renewal') ||
    lower.includes('expire') ||
    lower.includes('my account') ||
    lower.includes('my tier') ||
    lower.includes('my status') ||
    lower.includes('login') ||
    lower.includes('password') ||
    lower.includes('register') ||
    lower.includes('sign up')
  ) {
    const tierObj = currentUser.membershipTierId
      ? tiers.find((t) => t.id === currentUser.membershipTierId)
      : null;
    answer =
      `Your current portal profile summary:\n` +
      `• Member Name: ${updatedIdentity.name || currentUser.name}\n` +
      `• Email: ${updatedIdentity.email || currentUser.email}\n` +
      `• Membership Tier: ${tierObj ? `${tierObj.name} (up to $${tierObj.maxLoanLimit.toLocaleString()})` : 'Not assigned yet'}\n` +
      `• Status: ${currentUser.membershipStatus.replace('_', ' ')}\n` +
      (tierObj && currentUser.renewalDate ? `• Renewal Date: ${currentUser.renewalDate}\n` : '') +
      `• KYC Status: ${currentUser.kycStatus.replace('_', ' ')}\n` +
      `For account access or password resets, reach out to ${supportEmail} or ${careEmail}.`;
  } else {
    answer =
      `I want to make sure I give you the most accurate answer about ${companyName}'s brokerage services. Could you clarify your question? I can give exact details on:\n` +
      `• Membership Tiers (Silver, Gold, Platinum, Diamond) & borrowing limits\n` +
      `• Loan Products (Personal, Revolving Credit, Equipment, Commercial Property, Securities-Backed)\n` +
      `• APR rates, discounts, eligibility & review SLAs\n` +
      `• Bank wire, card, crypto payments & Account Department payment clearance\n` +
      `• KYC Document Vault security & your active loan applications\n` +
      `• Support Department & assigned specialist contact details.`;
  }

  const handedOffToCare = newCount >= maxQuestions;
  const counterFooter = handedOffToCare
    ? `\n\n---\nYou have now completed ${newCount} of ${maxQuestions} automated questions with Mark robot support.\n` +
      buildReferralBlock(supportConfig, domainName, currentUser)
    : `\n\n(Mark robot support · Question ${newCount} of ${maxQuestions})`;

  return {
    reply: `${identityPrefix}${answer}${identityReminder}${counterFooter}`,
    updatedIdentity,
    countedAsQuestion: true,
    newQuestionCount: newCount,
    handedOffToCare,
  };
}
