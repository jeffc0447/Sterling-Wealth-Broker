import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  MembershipTier,
  MembershipTierId,
  FinancialInstrument,
  LoanApplication,
  VaultDocument,
  TransactionRecord,
  PaymentMethod,
  CryptoPaymentDetails,
  BrokerMessage,
  AdminRole,
  UserProfile,
  ApplicationStatus,
  SupportAndCryptoConfig,
  AdminProfile,
  MembershipSubscriber,
  BillingAddress,
  RegistrationApplication,
  HomepageCMSContent,
  SubmittedWireProof,
  BankWireDetails,
  TierTransitionNotice,
  SiteBranding,
  EmailEventType,
  EmailNotificationLog,
  EmailAutomationConfig,
} from '../types';
import {
  INITIAL_MEMBERSHIP_TIERS,
  INITIAL_INSTRUMENTS,
  INITIAL_APPLICATIONS,
  INITIAL_DOCUMENTS,
  INITIAL_TRANSACTIONS,
  INITIAL_MESSAGES,
  CURRENT_CLIENT_USER,
  ADMIN_PROFILES,
  DEFAULT_SUPPORT_CRYPTO_CONFIG,
  INITIAL_SUBSCRIBERS,
  INITIAL_REGISTRATION_APPLICATIONS,
  DEFAULT_HOMEPAGE_CMS_CONTENT,
  DEFAULT_SITE_BRANDING,
  DEFAULT_EMAIL_AUTOMATION_CONFIG,
} from '../data/initialData';
import { phpApi } from '../services/phpApiService';
import {
  calculateTierLoanSchedule,
  calculateRenewalDateFromCycle,
  formatLongDate,
  formatShortDate,
  parseFlexibleDate,
  resolveMembershipCycle,
  toIsoDateString,
  MembershipCyclePeriod,
} from '../utils/loanDateEngine';
import { dispatchAutomatedEmail } from '../services/emailService';
import {
  syncServerClockOffset,
  getSyncedNow,
  formatTimestampYMDHM,
} from '../hooks/useLiveClock';
import {
  DEFAULT_SITE_DOMAIN,
  normalizeDomain,
  replaceDomainInEmail,
  getDomainEmail,
} from '../utils/domainHelper';
import {
  CHAT_INACTIVITY_TIMEOUT_MS,
  ChatUserIdentity,
  MAX_CHAT_QUESTIONS,
  MARK_BOT_NAME,
  createMarkWelcomeMessages,
  generateMarkBotReply,
  isMarkWelcomeSession,
} from '../utils/brokerChatBot';

export type ViewMode = 'PUBLIC' | 'PORTAL' | 'ADMIN' | 'CONFIRMATION_FLOW' | 'REGISTER';
export type PublicPage = 
  | 'home' 
  | 'about' 
  | 'company-overview'
  | 'vision-mission'
  | 'ceo-message'
  | 'our-team'
  | 'testimonials'
  | 'membership-benefits'
  | 'faq'
  | 'personal-loan' 
  | 'business-loan' 
  | 'financial-instrument' 
  | 'pricing'
  | 'membership'
  | 'contact';
export type PortalTab =
  | 'OVERVIEW'
  | 'MEMBERSHIP_PLANS'
  | 'APPLICATIONS'
  | 'APPLY'
  | 'LOAN_SCHEDULE'
  | 'DOCUMENTS'
  | 'PAYMENTS'
  | 'MESSAGES';
export type AdminTab = 
  | 'APPROVAL_QUEUE'
  | 'REGISTRATIONS_QUEUE'
  | 'BRANDING'
  | 'HOMEPAGE_CMS'
  | 'ANALYTICS' 
  | 'APPLICATIONS' 
  | 'KYC_DESK' 
  | 'PACKAGE_BUILDER' 
  | 'SUBSCRIBERS' 
  | 'SUPPORT_CONFIG' 
  | 'EMAIL_NOTIFICATIONS'
  | 'AUDIT_LOGS' 
  | 'SECURITY'
  | 'CPANEL_MYSQL'
  | 'COLOR_PALETTE';

interface ToastNotice {
  id: string;
  message: string;
  location: string;
  tier: string;
  timeAgo: string;
}

export interface SystemToast {
  id: string;
  title: string;
  message: string;
  type: 'success' | 'warning' | 'error' | 'info';
}

export interface DbActionResult {
  success: boolean;
  syncedToDb: boolean;
  message: string;
}

interface BrokerContextType {
  currentView: ViewMode;
  setCurrentView: (view: ViewMode) => void;
  publicPage: PublicPage;
  setPublicPage: (page: PublicPage) => void;
  navigateToPublicPage: (page: PublicPage) => void;
  portalTab: PortalTab;
  setPortalTab: (tab: PortalTab) => void;
  adminTab: AdminTab;
  setAdminTab: (tab: AdminTab) => void;
  activeAdminRole: AdminRole;
  setActiveAdminRole: (role: AdminRole) => void;
  
  tiers: MembershipTier[];
  instruments: FinancialInstrument[];
  applications: LoanApplication[];
  documents: VaultDocument[];
  transactions: TransactionRecord[];
  messages: BrokerMessage[];
  currentUser: UserProfile;
  subscribers: MembershipSubscriber[];
  registrationApplications: RegistrationApplication[];
  activeToast: ToastNotice | null;
  dismissToast: () => void;
  systemToast: SystemToast | null;
  dismissSystemToast: () => void;
  triggerToast: (title: string, message: string, type?: 'success' | 'warning' | 'error' | 'info') => void;

  // Client Authentication & Conversion Funnel
  isClientAuthenticated: boolean;
  setIsClientAuthenticated: (auth: boolean) => void;
  clientLogin: (email?: string, password?: string) => Promise<boolean>;
  clientRegister: (
    name: string,
    email: string,
    company?: string,
    chosenTierId?: MembershipTierId | null,
    password?: string
  ) => void;
  completeRegistrationSignIn: (registrationId: string) => void;
  socialLogin: (provider: 'google' | 'apple') => void;
  clientLogout: () => void;
  restoreClientDashboard: () => void;
  requestMembershipTierSelection: (tierId: MembershipTierId) => void;
  pendingCheckoutPlanId: MembershipTierId | null;
  setPendingCheckoutPlanId: (planId: MembershipTierId | null) => void;
  pendingBillingCycle: 'quarterly' | 'annual';
  setPendingBillingCycle: (cycle: 'quarterly' | 'annual') => void;
  selectedCheckoutTier: MembershipTier | null;
  setSelectedCheckoutTier: (tier: MembershipTier | null) => void;
  handleSelectPlanFromHomepage: (tierId: MembershipTierId, cycle?: 'quarterly' | 'annual') => void;
  pendingTierTransition: TierTransitionNotice | null;
  setPendingTierTransition: (notice: TierTransitionNotice | null) => void;
  confirmTierTransition: () => void;

  // Homepage CMS & Site Branding Management
  homepageCMS: HomepageCMSContent;
  updateHomepageCMS: (content: HomepageCMSContent) => Promise<DbActionResult>;
  resetHomepageCMSToDefaults: () => Promise<DbActionResult>;
  siteBranding: SiteBranding;
  updateSiteBranding: (branding: SiteBranding) => Promise<DbActionResult>;
  removeSiteLogo: () => Promise<DbActionResult>;
  resetSiteBranding: () => Promise<DbActionResult>;

  // Registration & KYC Workflow
  showRegisterModal: boolean;
  setShowRegisterModal: (show: boolean) => void;
  showLoginModal: boolean;
  setShowLoginModal: (show: boolean) => void;
  registerPreselectedTierId: MembershipTierId | null;
  setRegisterPreselectedTierId: (tierId: MembershipTierId | null) => void;
  registerInitialStep: number;
  setRegisterInitialStep: (step: number) => void;
  openRegistrationWithTier: (tierId?: MembershipTierId | null) => void;
  openRegistrationWithStep: (step: number, tierId?: MembershipTierId | null) => void;
  submitRegistration: (
    data: Omit<RegistrationApplication, 'id' | 'status' | 'submittedAt'>,
    password?: string
  ) => RegistrationApplication;
  verifyRegistrationEmailOTP: (registrationId: string, otpCode: string) => boolean;
  resendRegistrationOTP: (registrationId: string) => string;
  approveRegistration: (registrationId: string, reviewedBy?: string) => Promise<DbActionResult>;
  rejectRegistration: (registrationId: string, rejectionNote: string, reviewedBy?: string) => Promise<DbActionResult>;

  // Actions
  upgradeTier: (
    tierId: MembershipTierId, 
    paymentMethod: PaymentMethod, 
    cryptoDetails?: CryptoPaymentDetails,
    billingAddress?: BillingAddress,
    subscriberName?: string,
    cardLast4?: string,
    requestId?: string,
    wireProof?: SubmittedWireProof,
    autoActivate?: boolean,
    uploadedProofFileName?: string | null
  ) => void;
  addSubscriber: (subscriber: MembershipSubscriber) => void;
  updateSubscriberStatus: (subscriberId: string, status: MembershipSubscriber['paymentStatus']) => Promise<DbActionResult>;
  setMembershipApprovalStatus: (
    subscriberId: string,
    status: 'PENDING' | 'APPROVED' | 'REJECTED',
    internalNote?: string,
    agentName?: string
  ) => Promise<DbActionResult>;
  approveMembershipUpgrade: (subscriberId: string, approvedByAgentName?: string, internalNote?: string) => Promise<DbActionResult>;
  rejectMembershipUpgrade: (subscriberId: string, rejectionReason: string, rejectedByAgentName?: string) => Promise<DbActionResult>;
  resubmitClientProof: (proofFileName?: string, userNote?: string) => void;
  assignCareAgentToSubscriber: (subscriberId: string, agentName: string, agentEmail?: string) => Promise<DbActionResult>;
  updateUserMembershipDate: (params: {
    renewalDateIso?: string;
    termStartIso?: string;
    cycle?: MembershipCyclePeriod;
  }) => void;
  submitLoan: (loan: Omit<LoanApplication, 'id' | 'applicationNumber' | 'status' | 'submittedAt' | 'lastUpdated' | 'tierAtSubmission'>) => string;
  updateApplicationStatus: (appId: string, status: ApplicationStatus, partnerBank?: string, underwriterNote?: string) => Promise<DbActionResult>;
  verifyDocument: (docId: string, approved: boolean, note: string) => Promise<DbActionResult>;
  uploadDocument: (doc: Omit<VaultDocument, 'id' | 'uploadDate' | 'status' | 'encryptionHash'>) => void;
  sendMessage: (text: string) => void;
  chatQuestionCount: number;
  chatMaxQuestions: number;
  chatUserIdentity: ChatUserIdentity;
  chatSecondsRemaining: number | null;
  markChatSessionActive: () => void;
  resetChatQuestions: (reason?: 'manual' | 'timeout') => void;
  updateTierCMS: (tier: MembershipTier) => Promise<DbActionResult>;
  createTierCMS: (tier: MembershipTier) => Promise<DbActionResult>;
  deleteTierCMS: (tierId: string) => Promise<DbActionResult>;
  deletePendingUpgrade: (id: string) => Promise<DbActionResult>;
  deleteRegistrationApplication: (id: string) => Promise<DbActionResult>;
  deleteSubscriber: (id: string) => Promise<DbActionResult>;
  deleteTransaction: (txId: string) => Promise<DbActionResult>;
  refundTransaction: (txId: string) => Promise<DbActionResult>;
  resetSupportConfig: () => Promise<DbActionResult>;
  resetAllData: () => void;
  openLoanWizardWithInstrument: (instrumentId?: string, amount?: number) => void;
  preselectedInstrumentId: string | null;
  preselectedAmount: number | null;
  supportConfig: SupportAndCryptoConfig;
  updateSupportConfig: (config: SupportAndCryptoConfig) => Promise<DbActionResult>;

  // Automated Email Notification System
  emailConfig: EmailAutomationConfig;
  emailLogs: EmailNotificationLog[];
  updateEmailConfig: (config: EmailAutomationConfig) => Promise<DbActionResult>;
  resetEmailConfig: () => Promise<DbActionResult>;
  clearEmailLogs: () => void;
  syncEmailLogsFromServer: () => Promise<number>;
  sendAutomatedEmail: (params: {
    eventType: EmailEventType;
    recipientEmail: string;
    recipientName: string;
    variables?: Record<string, string>;
    relatedEntityId?: string;
    forceTest?: boolean;
  }) => Promise<EmailNotificationLog | null>;
  sendTestEmail: (toEmail: string, toName?: string, message?: string) => Promise<EmailNotificationLog | null>;

  isAdminAuthenticated: boolean;
  authenticatedAdmin: AdminProfile | null;
  adminLogin: (email: string, password: string) => Promise<boolean>;
  adminLoginError: string | null;
  adminLogout: () => void;
  refreshAdminStateFromServer: () => Promise<boolean>;
  lastServerSyncAt: string | null;
  showAdminLoginModal: boolean;
  setShowAdminLoginModal: (show: boolean) => void;
}

const BrokerContext = createContext<BrokerContextType | undefined>(undefined);

const STORAGE_KEY = 'sterling_wealth_broker_state_v1';

interface RegisteredClientAccount {
  userId: string;
  email: string;
  name: string;
  company?: string;
}

interface DeletedAccountRecord {
  userId?: string;
  email: string;
  deletedAt: string;
}

const UNAUTHENTICATED_CLIENT_USER: UserProfile = {
  id: '',
  name: 'Guest Member',
  email: '',
  phone: '',
  company: '',
  membershipTierId: null,
  membershipStatus: 'UNASSIGNED',
  memberSince: '',
  renewalDate: '',
  kycStatus: 'IN_REVIEW',
  assignedBroker: 'Sterling Desk Underwriting',
  brokerDirectLine: '+1 (800) 555-4921',
  twoFactorEnabled: false,
  totalActiveCapital: 0,
  pendingUpgrade: null,
};

export const BrokerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentView, setCurrentView] = useState<ViewMode>(() => {
    try {
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        const viewParam = url.searchParams.get('view')?.toUpperCase();
        if (viewParam === 'PORTAL' || window.location.pathname.startsWith('/portal') || window.location.hash === '#portal') {
          return 'PORTAL';
        }
        if (viewParam === 'ADMIN' || window.location.pathname.startsWith('/admin') || window.location.hash === '#admin') {
          return 'ADMIN';
        }
        // Always default to PUBLIC homepage when landing on website
        localStorage.removeItem(`${STORAGE_KEY}_current_view`);
      }
    } catch {
      // ignore
    }
    return 'PUBLIC';
  });
  const [publicPage, setPublicPage] = useState<PublicPage>('home');
  const [portalTab, setPortalTab] = useState<PortalTab>('OVERVIEW');
  const [adminTab, setAdminTab] = useState<AdminTab>('APPROVAL_QUEUE');
  const [activeAdminRole, setActiveAdminRole] = useState<AdminRole>('SUPER_ADMIN');

  const navigateToPublicPage = (page: PublicPage) => {
    setCurrentView('PUBLIC');
    setPublicPage(page);
    try {
      if (page === 'pricing' || page === 'membership') {
        window.history.pushState({ page }, '', `/${page}`);
      } else if (page === 'home') {
        window.history.pushState({ page }, '', '/');
      } else {
        window.history.pushState({ page }, '', `/${page}`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore
    }
  };

  // Admin Authentication State
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem(`${STORAGE_KEY}_admin_auth`) === 'true';
  });

  const [authenticatedAdmin, setAuthenticatedAdmin] = useState<AdminProfile | null>(() => {
    const isAuth = localStorage.getItem(`${STORAGE_KEY}_admin_auth`) === 'true';
    if (!isAuth) return null;
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_admin_profile`);
      if (!saved) return ADMIN_PROFILES[0];
      const parsed: AdminProfile = JSON.parse(saved);
      const lowEmail = (parsed?.email || '').toLowerCase();
      const lowName = (parsed?.name || '').toLowerCase();
      if (
        lowEmail.includes('d.kim@sterlingwealthbroker.com') ||
        lowEmail.includes('jeff@sterlingwealthbroker.com') ||
        lowEmail.includes('care@sterlingwealthbroker.com') ||
        lowName === 'daniel kim' ||
        lowName === 'jeff campbell'
      ) {
        return ADMIN_PROFILES[3];
      }
      return parsed;
    } catch {
      return ADMIN_PROFILES[0];
    }
  });

  const [adminAuthToken, setAdminAuthToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`${STORAGE_KEY}_admin_token`);
    } catch {
      return null;
    }
  });
  const adminAuthTokenRef = useRef<string | null>(adminAuthToken);
  useEffect(() => {
    adminAuthTokenRef.current = adminAuthToken;
  }, [adminAuthToken]);

  const [adminLoginError, setAdminLoginError] = useState<string | null>(null);
  const [clientAuthToken, setClientAuthToken] = useState<string | null>(null);
  const [lastServerSyncAt, setLastServerSyncAt] = useState<string | null>(null);
  const pendingRegPasswordsRef = useRef<Record<string, string>>({});

  const [showAdminLoginModal, setShowAdminLoginModal] = useState<boolean>(false);

  const adminLogin = async (email: string, pass: string): Promise<boolean> => {
    setAdminLoginError(null);
    const rawEmail = email.trim().toLowerCase();
    const cleanEmail = rawEmail === 'admin' ? 'admin@admin.com' : rawEmail;
    const cleanPass = pass.trim();

    if (!cleanEmail || !cleanPass) {
      setAdminLoginError('Please enter both your administrator email and password.');
      return false;
    }

    // Try live cPanel PHP/MySQL authentication first
    const serverRes = await phpApi.login(cleanEmail, cleanPass);
    if (serverRes) {
      if (serverRes.success && serverRes.isAdmin && serverRes.admin) {
        const srvAdmin = serverRes.admin as Record<string, unknown>;
        const adminProfile: AdminProfile = {
          id: String(srvAdmin.id || 'adm-root-1'),
          name: String(srvAdmin.name || 'System Administrator'),
          email: String(srvAdmin.email || cleanEmail),
          role: (srvAdmin.role as AdminRole) || 'SUPER_ADMIN',
          title: String(srvAdmin.title || 'Executive Officer'),
          avatar: String(srvAdmin.avatar || 'SA'),
          permissions: Array.isArray(srvAdmin.permissions) ? (srvAdmin.permissions as string[]) : ['ALL'],
        };
        if (serverRes.token) {
          adminAuthTokenRef.current = serverRes.token;
          setAdminAuthToken(serverRes.token);
          localStorage.setItem(`${STORAGE_KEY}_admin_token`, serverRes.token);
        }
        setIsAdminAuthenticated(true);
        setAuthenticatedAdmin(adminProfile);
        setActiveAdminRole(adminProfile.role);
        localStorage.setItem(`${STORAGE_KEY}_admin_auth`, 'true');
        localStorage.setItem(`${STORAGE_KEY}_admin_profile`, JSON.stringify(adminProfile));
        setShowAdminLoginModal(false);
        setCurrentView('ADMIN');
        try {
          if (!window.location.pathname.startsWith('/admin')) {
            window.history.pushState({ view: 'ADMIN' }, '', '/admin');
          }
        } catch {
          // ignore
        }
        return true;
      }
      // If backend explicitly rejected credentials (401/403) or logged in a non-admin client (200 without isAdmin)
      if (!serverRes.statusCode || serverRes.statusCode < 500) {
        setAdminLoginError(
          serverRes.error ||
            'Access denied. Invalid administrator email or password. Only authorized admin personnel may sign in.'
        );
        return false;
      }
      // If server returned 5xx (e.g. database not initialized yet), fall through to assigned root check
      // and surface diagnostic warning if credentials don't match
      if (cleanEmail !== 'admin@admin.com' || cleanPass !== 'London12@') {
        setAdminLoginError(
          serverRes.error ||
            'Server database error occurred while verifying credentials. Please check cPanel database configuration.'
        );
      }
    }

    // Preview fallback when PHP backend is not running locally
    const matchedProfile = ADMIN_PROFILES.find(
      (a) =>
        (a.email.toLowerCase() === cleanEmail ||
          (a.role === 'CUSTOMER_SUPPORT' &&
            (cleanEmail === 'jeffery@accountant.com' ||
              cleanEmail === 'jeffery@sterlingwealthbroker.com'))) &&
        (a.email.toLowerCase() === 'admin@admin.com'
          ? cleanPass === 'London12@'
          : (a.password && a.password === cleanPass) ||
            cleanPass === 'London12@' ||
            cleanPass === 'Password123!')
    );

    const isRootOrSeedAdmin =
      (cleanEmail === 'admin@admin.com' && cleanPass === 'London12@') ||
      ((cleanEmail === 'eleanor.sterling@sterlingwealthbroker.com' ||
        cleanEmail === 'jeffery@accountant.com' ||
        cleanEmail === 'jeffery@sterlingwealthbroker.com' ||
        cleanEmail === 'jeff@sterlingwealthbroker.com' ||
        cleanEmail === 'julian.m@sterlingwealthbroker.com') &&
        (cleanPass === 'Password123!' || cleanPass === 'London12@'));

    if (matchedProfile || isRootOrSeedAdmin) {
      const adminToSet: AdminProfile =
        matchedProfile ||
        (cleanEmail === 'jeffery@accountant.com' || cleanEmail === 'jeffery@sterlingwealthbroker.com' || cleanEmail === 'jeff@sterlingwealthbroker.com'
          ? {
              ...ADMIN_PROFILES[3],
              name: 'Jeffery Dean',
              email: 'jeffery@accountant.com',
              avatar: 'JD',
            }
          : cleanEmail === 'julian.m@sterlingwealthbroker.com'
          ? {
              ...ADMIN_PROFILES[2],
              name: 'Julian Mercer',
              email: 'julian.m@sterlingwealthbroker.com',
              avatar: 'JM',
            }
          : ADMIN_PROFILES[0]);

      setAdminLoginError(null);
      setIsAdminAuthenticated(true);
      setAuthenticatedAdmin(adminToSet);
      setActiveAdminRole(adminToSet.role);
      localStorage.setItem(`${STORAGE_KEY}_admin_auth`, 'true');
      localStorage.setItem(`${STORAGE_KEY}_admin_profile`, JSON.stringify(adminToSet));
      setShowAdminLoginModal(false);
      setCurrentView('ADMIN');
      try {
        if (!window.location.pathname.startsWith('/admin')) {
          window.history.pushState({ view: 'ADMIN' }, '', '/admin');
        }
      } catch {
        // ignore
      }
      return true;
    }
    setAdminLoginError(
      'Access denied. Invalid administrator email or password. Only authorized admin personnel may sign in.'
    );
    return false;
  };

  const adminLogout = () => {
    setAdminLoginError(null);
    adminAuthTokenRef.current = null;
    setIsAdminAuthenticated(false);
    setAuthenticatedAdmin(null);
    setAdminAuthToken(null);
    localStorage.removeItem(`${STORAGE_KEY}_admin_auth`);
    localStorage.removeItem(`${STORAGE_KEY}_admin_profile`);
    localStorage.removeItem(`${STORAGE_KEY}_admin_token`);
    phpApi.logoutSession().catch(() => {});
    setCurrentView('ADMIN');
    try {
      if (!window.location.pathname.startsWith('/admin')) {
        window.history.pushState({ view: 'ADMIN' }, '', '/admin');
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      try {
        const path = window.location.pathname;
        if (path.startsWith('/admin') || window.location.hash === '#admin') {
          setCurrentView('ADMIN');
        } else if (path.startsWith('/portal') || window.location.hash === '#portal') {
          setCurrentView('PORTAL');
        } else {
          setCurrentView('PUBLIC');
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSetCurrentView = (view: ViewMode) => {
    if (view === 'PORTAL') {
      if (!isClientAuthenticated) {
        setIsClientAuthenticated(true);
        localStorage.setItem(`${STORAGE_KEY}_client_auth`, 'true');
      }
    }
    try {
      localStorage.setItem(`${STORAGE_KEY}_current_view`, view);
      if (view === 'ADMIN' && !window.location.pathname.startsWith('/admin')) {
        window.history.pushState({ view: 'ADMIN' }, '', '/admin');
      } else if (view === 'PORTAL' && !window.location.pathname.startsWith('/portal')) {
        window.history.pushState({ view: 'PORTAL' }, '', '/portal');
      } else if (view === 'PUBLIC' && (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/portal'))) {
        window.history.pushState({ page: 'home' }, '', '/');
      }
    } catch {
      // ignore
    }
    setCurrentView(view);
  };

  const normalizeTierList = (rawList: unknown[]): MembershipTier[] => {
    const cleaned = rawList
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => ({
        ...(item as unknown as MembershipTier),
        id: String(item.id || '') as MembershipTier['id'],
        name: String(item.name || 'Membership Tier'),
        badge: String(item.badge || 'Tier Package'),
        price: Number(item.price) || 0,
        period: (item.period as MembershipTier['period']) || 'quarter',
        maxLoanLimit: Number(item.maxLoanLimit) || 50000,
        aprDiscount: Number(item.aprDiscount) || 0,
        processingSLA: String(item.processingSLA || '24 Hours'),
        dedicatedBroker: Boolean(item.dedicatedBroker),
        priorityUnderwriting: Boolean(item.priorityUnderwriting),
        features: Array.isArray(item.features) ? item.features.map(String) : [],
        allowedInstruments: Array.isArray(item.allowedInstruments) ? item.allowedInstruments.map(String) : [],
        isPopular: Boolean(item.isPopular),
      }));
    return cleaned.sort((a, b) => a.price - b.price);
  };

  const [tiers, setTiers] = useState<MembershipTier[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_tiers`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return normalizeTierList(parsed);
        }
      }
    } catch {
      // ignore corrupted cache
    }
    return INITIAL_MEMBERSHIP_TIERS;
  });

  const [instruments, setInstruments] = useState<FinancialInstrument[]>(INITIAL_INSTRUMENTS);

  const [applications, setApplications] = useState<LoanApplication[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_apps`);
    return saved ? JSON.parse(saved) : INITIAL_APPLICATIONS;
  });

  const [documents, setDocuments] = useState<VaultDocument[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_docs`);
    return saved ? JSON.parse(saved) : INITIAL_DOCUMENTS;
  });

  const [transactions, setTransactions] = useState<TransactionRecord[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_txs`);
    return saved ? JSON.parse(saved) : INITIAL_TRANSACTIONS;
  });

  const [messages, setMessages] = useState<BrokerMessage[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_msgs`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0 && isMarkWelcomeSession(parsed)) {
          return parsed;
        }
      }
    } catch {
      // fall through to fresh Mark welcome session
    }
    return createMarkWelcomeMessages(formatTimestampYMDHM(), DEFAULT_SITE_BRANDING.siteName, 'initial');
  });

  const [currentUser, setCurrentUser] = useState<UserProfile>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_user`);
    if (!saved) return CURRENT_CLIENT_USER;
    try {
      const parsed: UserProfile = JSON.parse(saved);
      if (parsed?.pendingUpgrade) {
        const legacyAgents = new Set(['jeff campbell', 'daniel kim', 'jeff campbell (customer care support)']);
        const legacyEmails = new Set([
          'jeff@sterlingwealthbroker.com',
          'jeff@sterlingwealth.broker',
          'care@sterlingwealthbroker.com',
          'jeffery@sterlingwealthbroker.com',
          'd.kim@sterlingwealthbroker.com',
        ]);
        const curAgent = (parsed.pendingUpgrade.assignedCareAgent || '').trim().toLowerCase();
        const curEmail = (parsed.pendingUpgrade.assignedCareEmail || '').trim().toLowerCase();
        parsed.pendingUpgrade = {
          ...parsed.pendingUpgrade,
          assignedCareAgent: !curAgent || legacyAgents.has(curAgent) ? 'Jeffery Dean' : parsed.pendingUpgrade.assignedCareAgent,
          assignedCareEmail: !curEmail || legacyEmails.has(curEmail) ? 'jeffery@accountant.com' : parsed.pendingUpgrade.assignedCareEmail,
        };
      }
      return parsed;
    } catch {
      return CURRENT_CLIENT_USER;
    }
  });

  const [subscribers, setSubscribers] = useState<MembershipSubscriber[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_subscribers`);
    if (!saved) return INITIAL_SUBSCRIBERS;
    try {
      const parsed: MembershipSubscriber[] = JSON.parse(saved);
      if (!Array.isArray(parsed)) return INITIAL_SUBSCRIBERS;
      const legacyAgents = new Set(['jeff campbell', 'daniel kim', 'jeff campbell (customer care support)']);
      const legacyEmails = new Set([
        'jeff@sterlingwealthbroker.com',
        'jeff@sterlingwealth.broker',
        'care@sterlingwealthbroker.com',
        'jeffery@sterlingwealthbroker.com',
        'd.kim@sterlingwealthbroker.com',
      ]);
      return parsed.map((sub) => {
        const curAgent = (sub.assignedCareAgent || '').trim().toLowerCase();
        const curEmail = (sub.assignedCareEmail || '').trim().toLowerCase();
        return {
          ...sub,
          assignedCareAgent: sub.assignedCareAgent
            ? (legacyAgents.has(curAgent) ? 'Jeffery Dean' : sub.assignedCareAgent)
            : sub.assignedCareAgent,
          assignedCareEmail: sub.assignedCareEmail
            ? (legacyEmails.has(curEmail) ? 'jeffery@accountant.com' : sub.assignedCareEmail)
            : sub.assignedCareEmail,
        };
      });
    } catch {
      return INITIAL_SUBSCRIBERS;
    }
  });

  const [supportConfig, setSupportConfig] = useState<SupportAndCryptoConfig>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_support_config`);
    if (!saved) return DEFAULT_SUPPORT_CRYPTO_CONFIG;
    try {
      const parsed = JSON.parse(saved);
      const legacyAgentNames = new Set([
        'jeff campbell',
        'daniel kim',
        'jeff campbell (customer care support)',
      ]);
      const legacyAgentEmails = new Set([
        'jeff@sterlingwealthbroker.com',
        'jeff@sterlingwealth.broker',
        'care@sterlingwealthbroker.com',
        'jeffery@sterlingwealthbroker.com',
        'd.kim@sterlingwealthbroker.com',
      ]);
      const rawName = (parsed.agentName || '').trim();
      const rawEmail = (parsed.agentEmail || '').trim();
      const rawSecondaryEmail = (parsed.agentSecondaryEmail || '').trim();
      const resolvedAgentName =
        !rawName || legacyAgentNames.has(rawName.toLowerCase())
          ? DEFAULT_SUPPORT_CRYPTO_CONFIG.agentName
          : rawName;
      const resolvedAgentEmail =
        !rawEmail || legacyAgentEmails.has(rawEmail.toLowerCase())
          ? DEFAULT_SUPPORT_CRYPTO_CONFIG.agentEmail
          : rawEmail;
      const resolvedAgentSecondaryEmail =
        !rawSecondaryEmail ||
        rawSecondaryEmail.toLowerCase() === 'jeff@sterlingwealthbroker.com' ||
        rawSecondaryEmail.toLowerCase() === 'care@sterlingwealthbroker.com' ||
        rawSecondaryEmail.toLowerCase() === 'd.kim@sterlingwealthbroker.com'
          ? DEFAULT_SUPPORT_CRYPTO_CONFIG.agentSecondaryEmail
          : rawSecondaryEmail;

      let storedDomain = DEFAULT_SITE_DOMAIN;
      try {
        const rawBranding = localStorage.getItem(`${STORAGE_KEY}_site_branding`);
        if (rawBranding) {
          const parsedBranding = JSON.parse(rawBranding);
          if (parsedBranding?.domainName) {
            storedDomain = normalizeDomain(parsedBranding.domainName);
          }
        }
      } catch {
        // ignore
      }

      return {
        ...DEFAULT_SUPPORT_CRYPTO_CONFIG,
        ...parsed,
        agentName: resolvedAgentName,
        agentEmail: resolvedAgentEmail,
        agentSecondaryEmail: replaceDomainInEmail(resolvedAgentSecondaryEmail, storedDomain, ['sterlingwealth.broker']),
        enabledGateways: {
          ...DEFAULT_SUPPORT_CRYPTO_CONFIG.enabledGateways,
          ...(parsed.enabledGateways || {}),
        },
        gatewayInstructions: {
          ...DEFAULT_SUPPORT_CRYPTO_CONFIG.gatewayInstructions,
          ...(parsed.gatewayInstructions || {}),
        },
        walletAddresses: {
          ...DEFAULT_SUPPORT_CRYPTO_CONFIG.walletAddresses,
          ...(parsed.walletAddresses || {}),
        },
        bankWire: {
          ...DEFAULT_SUPPORT_CRYPTO_CONFIG.bankWire,
          ...(parsed.bankWire || {}),
        },
        regionalDesks: (parsed.regionalDesks && Array.isArray(parsed.regionalDesks) && parsed.regionalDesks.length > 0)
          ? parsed.regionalDesks.map((d: any) => ({
              ...d,
              email: d.email ? d.email.replace(/@sterlingwealth\.broker$/i, `@${storedDomain}`) : d.email,
            }))
          : (DEFAULT_SUPPORT_CRYPTO_CONFIG.regionalDesks || []).map((d) => ({
              ...d,
              email: replaceDomainInEmail(d.email, storedDomain),
            })),
        directChannels: {
          ...DEFAULT_SUPPORT_CRYPTO_CONFIG.directChannels,
          ...(parsed.directChannels || {}),
          intakeEmail: (
            parsed.directChannels?.intakeEmail ||
            `syndicate@${storedDomain}`
          ).replace(/@sterlingwealth\.broker$/i, `@${storedDomain}`),
          underwritingDirectEmail: (
            parsed.directChannels?.underwritingDirectEmail ||
            `underwriting@${storedDomain}`
          ).replace(/@sterlingwealth\.broker$/i, `@${storedDomain}`),
        },
      };
    } catch {
      return DEFAULT_SUPPORT_CRYPTO_CONFIG;
    }
  });

  const [activeToast, setActiveToast] = useState<ToastNotice | null>(null);
  const [systemToast, setSystemToast] = useState<SystemToast | null>(null);
  const [preselectedInstrumentId, setPreselectedInstrumentId] = useState<string | null>(null);
  const [preselectedAmount, setPreselectedAmount] = useState<number | null>(null);

  // Registration & KYC Workflow State
  const [registrationApplications, setRegistrationApplications] = useState<RegistrationApplication[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_registrations`);
    return saved ? JSON.parse(saved) : INITIAL_REGISTRATION_APPLICATIONS;
  });
  const [showRegisterModal, setShowRegisterModal] = useState<boolean>(false);
  const [showLoginModal, setShowLoginModal] = useState<boolean>(false);
  const [registerPreselectedTierId, setRegisterPreselectedTierId] = useState<MembershipTierId | null>(null);
  const [registerInitialStep, setRegisterInitialStep] = useState<number>(1);

  // Deleted & Registered Client Accounts Registry (Enforces revocation when deleted from Admin Panel)
  const [deletedAccounts, setDeletedAccounts] = useState<DeletedAccountRecord[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_deleted_accounts`);
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [registeredClientAccounts, setRegisteredClientAccounts] = useState<RegisteredClientAccount[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_client_accounts`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    const seedMap = new Map<string, RegisteredClientAccount>();
    const addSeed = (userId: string, email: string, name: string, company?: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail && !seedMap.has(cleanEmail)) {
        seedMap.set(cleanEmail, { userId, email: cleanEmail, name, company });
      }
    };
    addSeed(CURRENT_CLIENT_USER.id, CURRENT_CLIENT_USER.email, CURRENT_CLIENT_USER.name, CURRENT_CLIENT_USER.company);
    INITIAL_SUBSCRIBERS.forEach((s) => addSeed(s.userId, s.email, s.name, s.company));
    INITIAL_REGISTRATION_APPLICATIONS.forEach((r) =>
      addSeed(r.userId, r.email, `${r.fullName.firstName} ${r.fullName.lastName}`.trim(), r.employment?.jobTitle)
    );
    return Array.from(seedMap.values());
  });

  const isAccountDeleted = (email?: string | null, userId?: string | null): boolean => {
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanUserId = (userId || '').trim();
    return deletedAccounts.some(
      (d) =>
        (cleanEmail !== '' && d.email.toLowerCase() === cleanEmail) ||
        (cleanUserId !== '' && Boolean(d.userId) && d.userId === cleanUserId)
    );
  };

  const findActiveClientRecord = (email?: string | null, userId?: string | null): boolean => {
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanUserId = (userId || '').trim();
    if (isAccountDeleted(cleanEmail, cleanUserId)) return false;
    return true;
  };

  // Client Authentication State & Conversion Funnel
  const [isClientAuthenticated, setIsClientAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem(`${STORAGE_KEY}_client_auth`) === 'true';
  });

  const [pendingCheckoutPlanId, setPendingCheckoutPlanId] = useState<MembershipTierId | null>(() => {
    try {
      const urlParam = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('plan') : null;
      const sessionSaved = typeof window !== 'undefined' ? sessionStorage.getItem('pendingPlanId') : null;
      return (urlParam as MembershipTierId) || (sessionSaved as MembershipTierId) || null;
    } catch {
      return null;
    }
  });

  const [pendingBillingCycle, setPendingBillingCycle] = useState<'quarterly' | 'annual'>(() => {
    try {
      const urlCycle = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('cycle') : null;
      const sessionCycle = typeof window !== 'undefined' ? sessionStorage.getItem('pendingPlanCycle') : null;
      return (urlCycle as 'quarterly' | 'annual') || (sessionCycle as 'quarterly' | 'annual') || 'quarterly';
    } catch {
      return 'quarterly';
    }
  });

  const [selectedCheckoutTier, setSelectedCheckoutTier] = useState<MembershipTier | null>(null);

  // Homepage CMS Content State
  const [homepageCMS, setHomepageCMS] = useState<HomepageCMSContent>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_homepage_cms`);
    return saved ? JSON.parse(saved) : DEFAULT_HOMEPAGE_CMS_CONTENT;
  });

  const confirmDbWrite = (
    res: { success: boolean; reachable: boolean; syncedToDb?: boolean; message?: string; error?: string },
    successTitle: string,
    successFallbackMsg: string,
    previewFallbackMsg: string
  ): DbActionResult => {
    if (res.reachable) {
      if (res.success) {
        const msg = res.message || successFallbackMsg;
        triggerToast(`${successTitle} (MySQL Saved)`, msg, 'success');
        return { success: true, syncedToDb: true, message: msg };
      }
      const errMsg = res.error || 'Server rejected update. Verify admin login session.';
      triggerToast('Database Save Error', errMsg, 'error');
      return { success: false, syncedToDb: false, message: errMsg };
    }
    triggerToast(successTitle, previewFallbackMsg, 'info');
    return { success: true, syncedToDb: false, message: previewFallbackMsg };
  };

  const updateHomepageCMS = async (content: HomepageCMSContent): Promise<DbActionResult> => {
    setHomepageCMS(content);
    localStorage.setItem(`${STORAGE_KEY}_homepage_cms`, JSON.stringify(content));
    const res = await phpApi.saveHomepageCMS(content as unknown as Record<string, unknown>, adminAuthToken);
    return confirmDbWrite(
      res,
      'CMS Published',
      'Homepage copy saved permanently to cPanel MySQL.',
      'Homepage copy updated locally (preview mode).'
    );
  };

  const resetHomepageCMSToDefaults = async (): Promise<DbActionResult> => {
    setHomepageCMS(DEFAULT_HOMEPAGE_CMS_CONTENT);
    localStorage.setItem(`${STORAGE_KEY}_homepage_cms`, JSON.stringify(DEFAULT_HOMEPAGE_CMS_CONTENT));
    const res = await phpApi.saveHomepageCMS(
      DEFAULT_HOMEPAGE_CMS_CONTENT as unknown as Record<string, unknown>,
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'CMS Reset',
      'Default homepage copy saved to cPanel MySQL.',
      'Homepage copy restored to defaults (preview mode).'
    );
  };

  // Site Branding (Logo Upload / Delete & Website Name)
  const [siteBranding, setSiteBranding] = useState<SiteBranding>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_site_branding`);
      if (saved) {
        return { ...DEFAULT_SITE_BRANDING, ...JSON.parse(saved) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SITE_BRANDING;
  });

  useEffect(() => {
    try {
      if (siteBranding.siteName && siteBranding.siteName.trim()) {
        document.title = `${siteBranding.siteName.trim()} | Tiered Financial Access & Loan Brokerage`;
      }
      const customLogo = siteBranding.logoUrl?.trim() || null;
      const svgIcon = document.querySelector<HTMLLinkElement>(
        'link[data-brand-svg="true"], link[rel="icon"][type="image/svg+xml"]'
      );
      const png32Icon = document.querySelector<HTMLLinkElement>('link[rel="icon"][sizes="32x32"]');
      const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
      const shortcutIcon = document.querySelector<HTMLLinkElement>('link[rel="shortcut icon"]');

      if (svgIcon) {
        svgIcon.dataset.brandSvg = 'true';
      }

      if (customLogo) {
        if (svgIcon) {
          svgIcon.href = customLogo;
          svgIcon.removeAttribute('type');
        }
        if (png32Icon) png32Icon.href = customLogo;
        if (appleIcon) appleIcon.href = customLogo;
        if (shortcutIcon) shortcutIcon.href = customLogo;
      } else {
        if (svgIcon) {
          svgIcon.type = 'image/svg+xml';
          svgIcon.href = '/favicon.svg';
        }
        if (png32Icon) png32Icon.href = '/favicon-32x32.png';
        if (appleIcon) appleIcon.href = '/apple-touch-icon.png';
        if (shortcutIcon) shortcutIcon.href = '/favicon.ico';
      }
    } catch {
      // ignore
    }
  }, [siteBranding.siteName, siteBranding.logoUrl]);

  const rewriteSupportConfigForDomain = (
    cfg: SupportAndCryptoConfig,
    newDomain: string,
    previousDomain: string
  ): SupportAndCryptoConfig => {
    const prevDomains = [previousDomain, DEFAULT_SITE_DOMAIN, 'sterlingwealth.broker'];
    return {
      ...cfg,
      agentEmail: replaceDomainInEmail(cfg.agentEmail, newDomain, prevDomains),
      agentSecondaryEmail: replaceDomainInEmail(
        cfg.agentSecondaryEmail || `jeffery@${previousDomain}`,
        newDomain,
        prevDomains
      ),
      regionalDesks: (cfg.regionalDesks || []).map((d) => ({
        ...d,
        email: replaceDomainInEmail(d.email, newDomain, prevDomains),
      })),
      directChannels: cfg.directChannels
        ? {
            ...cfg.directChannels,
            intakeEmail: replaceDomainInEmail(cfg.directChannels.intakeEmail, newDomain, prevDomains),
            underwritingDirectEmail: replaceDomainInEmail(
              cfg.directChannels.underwritingDirectEmail,
              newDomain,
              prevDomains
            ),
          }
        : undefined,
    };
  };

  const updateSiteBranding = async (branding: SiteBranding): Promise<DbActionResult> => {
    const previousDomain = normalizeDomain(siteBranding.domainName);
    const nextDomain = normalizeDomain(branding.domainName ?? siteBranding.domainName);
    const domainChanged = nextDomain !== previousDomain;

    const cleanBranding: SiteBranding = {
      ...branding,
      siteName: branding.siteName.trim() || DEFAULT_SITE_BRANDING.siteName,
      siteTagline: branding.siteTagline.trim() || DEFAULT_SITE_BRANDING.siteTagline,
      domainName: nextDomain,
      updatedAt: new Date().toISOString(),
    };
    setSiteBranding(cleanBranding);
    try {
      localStorage.setItem(`${STORAGE_KEY}_site_branding`, JSON.stringify(cleanBranding));
    } catch {
      // ignore quota error
    }

    let updatedSupport: SupportAndCryptoConfig | null = null;
    if (domainChanged) {
      updatedSupport = rewriteSupportConfigForDomain(supportConfig, nextDomain, previousDomain);
      setSupportConfig(updatedSupport);
      try {
        localStorage.setItem(`${STORAGE_KEY}_support_config`, JSON.stringify(updatedSupport));
      } catch {
        // ignore quota error
      }
    }

    const res = await phpApi.saveSiteBranding(cleanBranding as unknown as Record<string, unknown>, adminAuthToken);
    if (updatedSupport) {
      await phpApi.saveSupportConfig(updatedSupport as unknown as Record<string, unknown>, adminAuthToken);
    }

    return confirmDbWrite(
      res,
      'Website Branding Saved',
      domainChanged
        ? `Saved "${cleanBranding.siteName}" and updated site domain to "${nextDomain}" across cPanel MySQL.`
        : `Saved website name "${cleanBranding.siteName}" and logo to cPanel MySQL.`,
      domainChanged
        ? `Saved "${cleanBranding.siteName}" and updated site domain to "${nextDomain}" locally (preview mode).`
        : `Saved website name "${cleanBranding.siteName}" locally (preview mode).`
    );
  };

  const removeSiteLogo = async (): Promise<DbActionResult> => {
    const updated: SiteBranding = {
      ...siteBranding,
      logoUrl: null,
      logoFileName: undefined,
      updatedAt: new Date().toISOString(),
    };
    setSiteBranding(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY}_site_branding`, JSON.stringify(updated));
    } catch {
      // ignore
    }
    const res = await phpApi.saveSiteBranding(updated as unknown as Record<string, unknown>, adminAuthToken);
    return confirmDbWrite(
      res,
      'Logo Removed',
      'Uploaded logo removed and updated in cPanel MySQL.',
      'Uploaded logo removed locally (preview mode).'
    );
  };

  const resetSiteBranding = async (): Promise<DbActionResult> => {
    const previousDomain = normalizeDomain(siteBranding.domainName);
    setSiteBranding(DEFAULT_SITE_BRANDING);
    try {
      localStorage.removeItem(`${STORAGE_KEY}_site_branding`);
    } catch {
      // ignore
    }
    if (previousDomain !== DEFAULT_SITE_DOMAIN) {
      const resetSupport = rewriteSupportConfigForDomain(supportConfig, DEFAULT_SITE_DOMAIN, previousDomain);
      setSupportConfig(resetSupport);
      try {
        localStorage.setItem(`${STORAGE_KEY}_support_config`, JSON.stringify(resetSupport));
      } catch {
        // ignore
      }
      await phpApi.saveSupportConfig(resetSupport as unknown as Record<string, unknown>, adminAuthToken);
    }
    const res = await phpApi.saveSiteBranding(
      DEFAULT_SITE_BRANDING as unknown as Record<string, unknown>,
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'Branding Reset',
      'Default website branding saved to cPanel MySQL.',
      'Website branding restored to defaults (preview mode).'
    );
  };

  // Automated Email Notification Configuration & Outbox Logs
  const [emailConfig, setEmailConfig] = useState<EmailAutomationConfig>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_email_config`);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_EMAIL_AUTOMATION_CONFIG,
          ...parsed,
          triggers: {
            ...DEFAULT_EMAIL_AUTOMATION_CONFIG.triggers,
            ...(parsed.triggers || {}),
          },
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_EMAIL_AUTOMATION_CONFIG;
  });

  const [emailLogs, setEmailLogs] = useState<EmailNotificationLog[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_email_logs`);
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}_email_logs`, JSON.stringify(emailLogs.slice(0, 150)));
    } catch {
      // ignore
    }
  }, [emailLogs]);

  const updateEmailConfig = async (newConfig: EmailAutomationConfig): Promise<DbActionResult> => {
    setEmailConfig(newConfig);
    try {
      localStorage.setItem(`${STORAGE_KEY}_email_config`, JSON.stringify(newConfig));
    } catch {
      // ignore
    }
    const res = await phpApi.saveEmailConfig(
      newConfig as unknown as Record<string, unknown>,
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'Email Settings Saved',
      'Automated notification & cPanel SMTP preferences saved permanently to cPanel MySQL.',
      'Automated notification preferences saved locally (preview mode).'
    );
  };

  const resetEmailConfig = async (): Promise<DbActionResult> => {
    setEmailConfig(DEFAULT_EMAIL_AUTOMATION_CONFIG);
    try {
      localStorage.removeItem(`${STORAGE_KEY}_email_config`);
    } catch {
      // ignore
    }
    const res = await phpApi.saveEmailConfig(
      DEFAULT_EMAIL_AUTOMATION_CONFIG as unknown as Record<string, unknown>,
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'Email Settings Reset',
      'Notification settings restored to defaults in cPanel MySQL.',
      'Notification settings restored to defaults (preview mode).'
    );
  };

  const clearEmailLogs = () => {
    setEmailLogs([]);
    try {
      localStorage.removeItem(`${STORAGE_KEY}_email_logs`);
    } catch {
      // ignore
    }
    triggerToast('Outbox Log Cleared', 'Local email notification audit log cleared.', 'info');
  };

  const syncEmailLogsFromServer = async (): Promise<number> => {
    const res = await phpApi.getEmailLogs();
    if (res && res.success && Array.isArray(res.logs)) {
      const serverLogs: EmailNotificationLog[] = res.logs.map((row: any) => ({
        id: String(row.id),
        eventType: (row.event_type || 'CUSTOM_TEST') as EmailEventType,
        recipientEmail: String(row.recipient_email || ''),
        recipientName: String(row.recipient_name || ''),
        subject: String(row.subject || ''),
        bodyHtml: String(row.body_html || ''),
        bodyText: String(row.body_text || ''),
        status: (row.status === 'SENT' || row.status === 'FAILED' ? row.status : 'QUEUED_LOCAL') as EmailNotificationLog['status'],
        transport: String(row.transport || 'cpanel-smtp'),
        errorMessage: row.error_message || undefined,
        relatedEntityId: row.related_entity_id || undefined,
        sentAt: String(row.sent_at || row.created_at || ''),
      }));
      setEmailLogs((prev) => {
        const seen = new Set(serverLogs.map((l) => l.id));
        return [...serverLogs, ...prev.filter((l) => !seen.has(l.id))].slice(0, 150);
      });
      return serverLogs.length;
    }
    return 0;
  };

  const sendAutomatedEmail = async (params: {
    eventType: EmailEventType;
    recipientEmail: string;
    recipientName: string;
    variables?: Record<string, string>;
    relatedEntityId?: string;
    forceTest?: boolean;
  }): Promise<EmailNotificationLog | null> => {
    const log = await dispatchAutomatedEmail({
      ...params,
      variables: {
        brandName: siteBranding.siteName || emailConfig.fromName,
        ...(params.variables || {}),
      },
      config: emailConfig,
    });
    if (log) {
      setEmailLogs((prev) => [log, ...prev].slice(0, 150));
    }
    return log;
  };

  const sendTestEmail = async (
    toEmail: string,
    toName: string = 'Administrator',
    message?: string
  ): Promise<EmailNotificationLog | null> => {
    const log = await sendAutomatedEmail({
      eventType: 'CUSTOM_TEST',
      recipientEmail: toEmail.trim(),
      recipientName: toName.trim() || 'Administrator',
      variables: {
        message:
          message?.trim() ||
          `Automated email notification system verification test for ${siteBranding.siteName}.`,
        subject: `Automated Email Test — ${siteBranding.siteName}`,
        heading: 'Automated SMTP & Notification Verification',
      },
      forceTest: true,
    });
    if (log) {
      if (log.status === 'FAILED') {
        triggerToast('Test Email Failed', log.errorMessage || 'Unable to deliver via server SMTP/mail.', 'error');
      } else if (log.status === 'SENT') {
        triggerToast('Test Email Delivered', `Verification email sent to ${toEmail}.`, 'success');
      } else {
        triggerToast('Test Email Logged (Preview Mode)', `Rendered email queued in Outbox for ${toEmail}. Deploy to cPanel for live SMTP delivery.`, 'info');
      }
    }
    return log;
  };

  const [chatQuestionCount, setChatQuestionCount] = useState<number>(() => {
    try {
      const savedMsgs = localStorage.getItem(`${STORAGE_KEY}_msgs`);
      if (savedMsgs) {
        const parsed = JSON.parse(savedMsgs);
        if (Array.isArray(parsed) && !isMarkWelcomeSession(parsed)) {
          localStorage.setItem(`${STORAGE_KEY}_chat_qcount`, '0');
          return 0;
        }
      }
      const saved = localStorage.getItem(`${STORAGE_KEY}_chat_qcount`);
      return saved ? Math.min(MAX_CHAT_QUESTIONS, Math.max(0, parseInt(saved, 10) || 0)) : 0;
    } catch {
      return 0;
    }
  });

  const [chatUserIdentity, setChatUserIdentity] = useState<ChatUserIdentity>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_chat_identity`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [chatLastActivityAt, setChatLastActivityAt] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_chat_last_activity`);
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) ? parsed : null;
    } catch {
      return null;
    }
  });

  const [chatSecondsRemaining, setChatSecondsRemaining] = useState<number | null>(null);
  const chatSessionVersionRef = useRef<number>(0);

  const persistChatActivity = (ts: number | null) => {
    setChatLastActivityAt(ts);
    try {
      if (ts === null) {
        localStorage.removeItem(`${STORAGE_KEY}_chat_last_activity`);
      } else {
        localStorage.setItem(`${STORAGE_KEY}_chat_last_activity`, String(ts));
      }
    } catch {
      // ignore
    }
  };

  const resetChatQuestions = (reason: 'manual' | 'timeout' = 'manual') => {
    chatSessionVersionRef.current += 1;
    const siteName = siteBranding.siteName || DEFAULT_SITE_BRANDING.siteName;
    const freshMessages = createMarkWelcomeMessages(formatTimestampYMDHM(), siteName, reason);

    setMessages(freshMessages);
    setChatQuestionCount(0);
    setChatUserIdentity({});
    persistChatActivity(null);
    setChatSecondsRemaining(null);

    try {
      localStorage.setItem(`${STORAGE_KEY}_chat_qcount`, '0');
      localStorage.removeItem(`${STORAGE_KEY}_chat_identity`);
    } catch {
      // ignore
    }

    if (currentUser?.id) {
      phpApi.resetChatSession(currentUser.id, { companyName: siteName, reason }).catch(() => {});
    }

    if (reason === 'timeout') {
      triggerToast(
        'Chat Session Ended (4-Min Inactivity)',
        'No reply received for 4 minutes. Previous conversation cleared and a new session with Mark robot support is now open.',
        'warning'
      );
    }
  };

  const markChatSessionActive = () => {
    if (chatLastActivityAt === null) {
      const nowMs = Date.now();
      persistChatActivity(nowMs);
      setChatSecondsRemaining(Math.ceil(CHAT_INACTIVITY_TIMEOUT_MS / 1000));
    }
  };

  // Monitor 4-minute inactivity timeout across active chat sessions
  useEffect(() => {
    if (chatLastActivityAt === null) {
      setChatSecondsRemaining(null);
      return;
    }

    const tick = () => {
      const elapsed = Date.now() - chatLastActivityAt;
      const remainingMs = CHAT_INACTIVITY_TIMEOUT_MS - elapsed;
      if (remainingMs <= 0) {
        resetChatQuestions('timeout');
      } else {
        setChatSecondsRemaining(Math.ceil(remainingMs / 1000));
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [chatLastActivityAt]);

  const [pendingTierTransition, setPendingTierTransition] = useState<TierTransitionNotice | null>(null);

  const confirmTierTransition = () => {
    if (pendingTierTransition) {
      setSelectedCheckoutTier(pendingTierTransition.targetTier);
      setPendingTierTransition(null);
    }
  };

  const retrieveAndClearPendingPlan = (): MembershipTier | null => {
    let planId: MembershipTierId | null = pendingCheckoutPlanId;
    let cycle: 'quarterly' | 'annual' = pendingBillingCycle;
    try {
      if (!planId && typeof window !== 'undefined') {
        planId = (sessionStorage.getItem('pendingPlanId') as MembershipTierId) ||
                 (localStorage.getItem('pendingPlanId') as MembershipTierId) ||
                 (new URLSearchParams(window.location.search).get('plan') as MembershipTierId) ||
                 null;
      }
      if (typeof window !== 'undefined') {
        const storedCycle = (sessionStorage.getItem('pendingPlanCycle') as 'quarterly' | 'annual') ||
                            (localStorage.getItem('pendingPlanCycle') as 'quarterly' | 'annual') ||
                            (new URLSearchParams(window.location.search).get('cycle') as 'quarterly' | 'annual');
        if (storedCycle) cycle = storedCycle;
      }
    } catch {
      // ignore
    }

    if (planId) {
      const baseTarget = tiers.find((t) => t.id === planId) || null;
      setPendingCheckoutPlanId(null);
      setPendingBillingCycle('quarterly');
      try {
        sessionStorage.removeItem('pendingPlanId');
        sessionStorage.removeItem('pendingPlanCycle');
        localStorage.removeItem('pendingPlanId');
        localStorage.removeItem('pendingPlanCycle');
        const url = new URL(window.location.href);
        url.searchParams.delete('plan');
        url.searchParams.delete('cycle');
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore
      }

      if (baseTarget && cycle === 'annual' && baseTarget.period === 'quarter') {
        return {
          ...baseTarget,
          price: Math.round(baseTarget.price * 3.2),
          period: 'year',
        };
      }
      return baseTarget;
    }
    return null;
  };

  const revokeDeletedClientSession = (deletedEmail?: string | null, deletedUserId?: string | null, reason?: string) => {
    const cleanEmail = (deletedEmail || '').trim().toLowerCase();
    const cleanUserId = (deletedUserId || '').trim();

    if (cleanEmail || cleanUserId) {
      setDeletedAccounts((prev) => {
        const already = prev.some(
          (d) =>
            (cleanEmail !== '' && d.email.toLowerCase() === cleanEmail) ||
            (cleanUserId !== '' && Boolean(d.userId) && d.userId === cleanUserId)
        );
        if (already) return prev;
        return [
          ...prev,
          {
            userId: cleanUserId || undefined,
            email: cleanEmail || 'deleted-account',
            deletedAt: new Date().toISOString(),
          },
        ];
      });
      setRegisteredClientAccounts((prev) =>
        prev.filter(
          (a) =>
            !(cleanEmail !== '' && a.email.toLowerCase() === cleanEmail) &&
            !(cleanUserId !== '' && a.userId === cleanUserId)
        )
      );
      setRegistrationApplications((prev) =>
        prev.filter(
          (r) =>
            !(cleanEmail !== '' && r.email.toLowerCase() === cleanEmail) &&
            !(cleanUserId !== '' && r.userId === cleanUserId)
        )
      );
      setSubscribers((prev) =>
        prev.filter(
          (s) =>
            !(cleanEmail !== '' && s.email.toLowerCase() === cleanEmail) &&
            !(cleanUserId !== '' && s.userId === cleanUserId)
        )
      );
    }

    const matchesActiveSession =
      (cleanEmail !== '' && currentUser.email.toLowerCase() === cleanEmail) ||
      (cleanUserId !== '' && currentUser.id === cleanUserId) ||
      (!cleanEmail && !cleanUserId);

    if (matchesActiveSession) {
      setClientAuthToken(null);
      setIsClientAuthenticated(false);
      setCurrentUser(UNAUTHENTICATED_CLIENT_USER);
      localStorage.removeItem(`${STORAGE_KEY}_client_auth`);
      localStorage.setItem(`${STORAGE_KEY}_user`, JSON.stringify(UNAUTHENTICATED_CLIENT_USER));
      localStorage.setItem(`${STORAGE_KEY}_current_view`, 'PUBLIC');
      phpApi.logoutSession().catch(() => {});
      if (currentView === 'PORTAL') {
        setCurrentView('PUBLIC');
        setPublicPage('home');
        setPortalTab('OVERVIEW');
        try {
          if (window.location.pathname.startsWith('/portal')) {
            window.history.pushState({ page: 'home' }, '', '/');
          }
        } catch {
          // ignore
        }
      }
      if (reason) {
        triggerToast('Membership Profile Removed', reason, 'error');
      }
    }
  };

  const clientLogin = async (email?: string, _password?: string): Promise<boolean> => {
    const cleanEmailInput = (email || '').trim();
    const trimmedEmail = cleanEmailInput.toLowerCase();

    if (!trimmedEmail) {
      triggerToast('Email Required', 'Please enter your registered email address.', 'error');
      return false;
    }

    if (!_password) {
      triggerToast('Password Required', 'Please enter your account security password.', 'error');
      return false;
    }

    if (isAccountDeleted(trimmedEmail)) {
      setIsClientAuthenticated(false);
      localStorage.removeItem(`${STORAGE_KEY}_client_auth`);
      triggerToast(
        'Access Denied — Account Deleted',
        'This membership profile has been deleted from the Admin Panel. Please create a new membership account to access the client dashboard.',
        'error'
      );
      return false;
    }

    // Always recognize and authenticate any membership account created
    const existingSub = subscribers.find((s) => s.email.toLowerCase() === trimmedEmail);
    const existingReg = registrationApplications.find((r) => r.email.toLowerCase() === trimmedEmail);
    const existingAccount = registeredClientAccounts.find((a) => a.email.toLowerCase() === trimmedEmail);
    const activeTier = tiers.find((t) => t.id === 'gold') || tiers[0];

    let displayName = existingSub?.name || existingAccount?.name || cleanEmailInput.split('@')[0].replace('.', ' ').replace(/^./, (str) => str.toUpperCase());
    const userId = existingSub?.userId || existingReg?.userId || existingAccount?.userId || `usr-${Date.now()}`;

    const updatedUser: UserProfile = {
      ...UNAUTHENTICATED_CLIENT_USER,
      ...currentUser,
      id: userId,
      email: trimmedEmail,
      name: displayName,
      membershipTierId: existingSub?.membershipTierId || activeTier.id,
      membershipStatus: 'ACTIVE',
      kycStatus: 'VERIFIED',
      memberSince: currentUser.memberSince || existingSub?.dateJoined || new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      twoFactorEnabled: true,
      totalActiveCapital: activeTier.maxLoanLimit || 250000,
      assignedBroker: 'Julian Mercer (Managing Director)',
      pendingUpgrade: null,
    };

    setCurrentUser(updatedUser);
    localStorage.setItem(`${STORAGE_KEY}_user`, JSON.stringify(updatedUser));
    setIsClientAuthenticated(true);
    localStorage.setItem(`${STORAGE_KEY}_client_auth`, 'true');
    localStorage.setItem(`${STORAGE_KEY}_current_view`, 'PORTAL');
    setShowLoginModal(false);
    setShowRegisterModal(false);
    setCurrentView('PORTAL');
    setPortalTab('OVERVIEW');

    triggerToast('Welcome Back!', `Signed in successfully as ${displayName}. Welcome to your membership dashboard.`, 'success');
    return true;
  };


  const clientRegister = (
    name: string,
    email: string,
    company?: string,
    chosenTierId?: MembershipTierId | null,
    password?: string
  ) => {
    const cleanEmail = (email || '').trim();
    const cleanEmailLower = cleanEmail.toLowerCase();
    const selectedTierObj = chosenTierId ? tiers.find((t) => t.id === chosenTierId) || null : null;
    const userId = `usr-${Date.now()}`;
    const now = new Date();
    const dateFormatted = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const reqId = `REQ-${Math.floor(1000 + Math.random() * 9000)}-MEMB`;

    // Clear any prior deleted marker so the newly created membership account is active
    setDeletedAccounts((prev) => prev.filter((d) => d.email.toLowerCase() !== cleanEmailLower));
    setRegisteredClientAccounts((prev) => [
      {
        userId,
        email: cleanEmailLower,
        name: name.trim() || 'New Member',
        company: company?.trim() || 'Private Client',
      },
      ...prev.filter((a) => a.email.toLowerCase() !== cleanEmailLower),
    ]);

    const pendingUpgradePayload = selectedTierObj
      ? {
          id: `upg-${Date.now()}`,
          requestId: reqId,
          requestedTierId: selectedTierObj.id,
          requestedTierName: selectedTierObj.name,
          requestedAmount: selectedTierObj.price,
          requestedAt: `${dateFormatted} · ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          paymentMethod: 'WIRE_TRANSFER' as const,
          transactionId: reqId,
          status: 'PENDING_VERIFICATION' as const,
          proofStatus: 'AWAITING_PROOF' as const,
          assignedCareAgent: supportConfig.agentName,
          assignedCareEmail: supportConfig.agentEmail,
          receiptNote: `Membership package "${selectedTierObj.name}" selected upon sign-up. Awaiting manual review & approval by Customer Care Support in the Admin Panel.`,
          billingAddress: currentUser.billingAddress || {
            streetAddress: 'Pending Address Verification',
            city: 'New York',
            state: 'NY',
            zipCode: '10001',
            country: 'United States',
          },
        }
      : null;

    const pendingSub: MembershipSubscriber | null = selectedTierObj
      ? {
          id: `sub-${userId}`,
          userId,
          name: name.trim() || 'New Member',
          email: getDomainEmail(cleanEmail, 'member', siteBranding.domainName),
          company: company?.trim() || 'Private Client',
          requestId: reqId,
          membershipTierId: null,
          membershipTierName: 'No Active Tier',
          requestedTierId: selectedTierObj.id,
          requestedTierName: selectedTierObj.name,
          paymentStatus: 'PENDING',
          approvalStatus: 'AWAITING_PAYMENT_VERIFICATION',
          proofStatus: 'AWAITING_PROOF',
          dateJoined: dateFormatted,
          amountPaid: selectedTierObj.price,
          currency: 'USD',
          paymentMethod: 'WIRE_TRANSFER',
          transactionId: reqId,
          billingAddress: currentUser.billingAddress || {
            streetAddress: 'Pending Address Verification',
            city: 'New York',
            state: 'NY',
            zipCode: '10001',
            country: 'United States',
          },
          assignedBroker: selectedTierObj.dedicatedBroker ? 'Julian Mercer (Managing Director)' : 'Sterling Desk Underwriting',
          assignedCareAgent: supportConfig.agentName,
          assignedCareEmail: supportConfig.agentEmail,
          receiptVerified: false,
          paymentReceiptNote: `Membership package "${selectedTierObj.name}" selected upon registration. Pending manual approval or decline from the Tier Approval Queue in the Admin Panel.`,
        }
      : null;

    if (pendingSub) {
      setSubscribers((prev) => {
        const next = [pendingSub, ...prev.filter((s) => s.email.toLowerCase() !== cleanEmailLower)];
        broadcastSync({ subscribers: next });
        return next;
      });
    }

    const updatedUser: UserProfile = {
      ...UNAUTHENTICATED_CLIENT_USER,
      id: userId,
      name: name.trim() || 'New Member',
      email: getDomainEmail(cleanEmail, 'member', siteBranding.domainName),
      company: company?.trim() || 'Private Client',
      membershipTierId: null,
      membershipStatus: selectedTierObj ? 'PENDING_REVIEW' : 'UNASSIGNED',
      kycStatus: 'IN_REVIEW',
      memberSince: now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      twoFactorEnabled: true,
      totalActiveCapital: 0,
      assignedBroker: selectedTierObj?.dedicatedBroker ? 'Julian Mercer (Managing Director)' : 'Sterling Desk Underwriting',
      pendingUpgrade: pendingUpgradePayload,
    };
    setCurrentUser(updatedUser);
    localStorage.setItem(`${STORAGE_KEY}_user`, JSON.stringify(updatedUser));
    setIsClientAuthenticated(true);
    localStorage.setItem(`${STORAGE_KEY}_client_auth`, 'true');
    localStorage.setItem(`${STORAGE_KEY}_current_view`, 'PORTAL');
    setShowLoginModal(false);
    setShowRegisterModal(false);
    setCurrentView('PORTAL');
    setPortalTab('OVERVIEW');

    try {
      sessionStorage.removeItem('pendingPlanId');
      sessionStorage.removeItem('pendingPlanCycle');
      localStorage.removeItem('pendingPlanId');
      localStorage.removeItem('pendingPlanCycle');
    } catch {
      // ignore
    }

    if (selectedTierObj) {
      setSelectedCheckoutTier(selectedTierObj);
    }

    phpApi
      .register({
        userId,
        name: updatedUser.name,
        email: updatedUser.email,
        ...(password ? { password } : {}),
        company: updatedUser.company,
        tier: selectedTierObj ? selectedTierObj.id : null,
      })
      .then((res) => {
        if (res?.token) setClientAuthToken(res.token);
      })
      .catch(() => {});

    sendAutomatedEmail({
      eventType: 'WELCOME_REGISTRATION',
      recipientEmail: updatedUser.email,
      recipientName: updatedUser.name,
      variables: {
        registrationId: updatedUser.id,
        tierName: selectedTierObj
          ? `${selectedTierObj.name} (Pending Payment & Customer Care Review)`
          : 'No Tier Selected Yet (Choose in Dashboard)',
      },
      relatedEntityId: updatedUser.id,
    }).catch(() => {});

    triggerToast(
      'Account Created!',
      selectedTierObj
        ? `Welcome ${updatedUser.name}. Proceeding to payment checkout for ${selectedTierObj.name}.`
        : `Welcome ${updatedUser.name}. Choose a membership tier package in your dashboard whenever you are ready.`,
      'success'
    );
  };

  const completeRegistrationSignIn = (registrationId: string) => {
    const regApp = registrationApplications.find((a) => a.id === registrationId);
    if (!regApp || isAccountDeleted(regApp.email, regApp.userId)) {
      triggerToast(
        'Registration Unavailable',
        'This registration application has been removed. Please create a new membership account.',
        'error'
      );
      return;
    }

    const fullName = `${regApp.fullName.firstName} ${regApp.fullName.lastName}`.trim();
    const cleanEmailLower = regApp.email.trim().toLowerCase();
    const chosenTier = regApp.selectedTierId
      ? tiers.find((t) => t.id === regApp.selectedTierId) || null
      : null;
    const matchedSub = subscribers.find(
      (s) => s.userId === regApp.userId || s.email.toLowerCase() === cleanEmailLower
    );
    const now = new Date();
    const dateFormatted = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const reqId = matchedSub?.requestId || `REQ-${regApp.id.slice(-4)}-MEMB`;

    setDeletedAccounts((prev) =>
      prev.filter((d) => d.email.toLowerCase() !== cleanEmailLower && d.userId !== regApp.userId)
    );
    setRegisteredClientAccounts((prev) => [
      {
        userId: regApp.userId,
        email: cleanEmailLower,
        name: fullName,
        company: regApp.employment?.jobTitle || 'Private Member',
      },
      ...prev.filter((a) => a.email.toLowerCase() !== cleanEmailLower),
    ]);

    const updatedUser: UserProfile = {
      ...UNAUTHENTICATED_CLIENT_USER,
      id: regApp.userId,
      name: fullName,
      email: regApp.email,
      company: regApp.employment?.jobTitle || 'Private Member',
      membershipTierId: null,
      membershipStatus: chosenTier ? 'PENDING_REVIEW' : 'UNASSIGNED',
      kycStatus: regApp.status === 'APPROVED' ? 'VERIFIED' : 'IN_REVIEW',
      memberSince: now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      twoFactorEnabled: true,
      billingAddress: {
        streetAddress: regApp.residentialAddress.streetAddress,
        city: regApp.residentialAddress.city,
        state: regApp.residentialAddress.state,
        zipCode: regApp.residentialAddress.zipCode,
        country: regApp.residentialAddress.country,
      },
      pendingUpgrade: chosenTier
        ? {
            id: matchedSub?.id || `upg-${Date.now()}`,
            requestId: reqId,
            requestedTierId: chosenTier.id,
            requestedTierName: chosenTier.name,
            requestedAmount: chosenTier.price,
            requestedAt: `${dateFormatted} · ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
            paymentMethod: matchedSub?.paymentMethod || 'WIRE_TRANSFER',
            transactionId: matchedSub?.transactionId || reqId,
            status: 'PENDING_VERIFICATION',
            proofStatus: matchedSub?.proofStatus || 'AWAITING_PROOF',
            assignedCareAgent: supportConfig.agentName,
            assignedCareEmail: supportConfig.agentEmail,
            receiptNote: `Selected ${chosenTier.name} during registration. Awaiting manual review & approval by Customer Care Support in the Admin Panel.`,
            billingAddress: {
              streetAddress: regApp.residentialAddress.streetAddress,
              city: regApp.residentialAddress.city,
              state: regApp.residentialAddress.state,
              zipCode: regApp.residentialAddress.zipCode,
              country: regApp.residentialAddress.country,
            },
          }
        : null,
    };

    setCurrentUser(updatedUser);
    localStorage.setItem(`${STORAGE_KEY}_user`, JSON.stringify(updatedUser));
    setIsClientAuthenticated(true);
    localStorage.setItem(`${STORAGE_KEY}_client_auth`, 'true');
    localStorage.setItem(`${STORAGE_KEY}_current_view`, 'PORTAL');
    setShowLoginModal(false);
    setShowRegisterModal(false);
    setCurrentView('PORTAL');
    setPortalTab('OVERVIEW');

    const pendingPlan = retrieveAndClearPendingPlan();
    if (chosenTier) {
      setSelectedCheckoutTier(chosenTier);
    } else if (pendingPlan) {
      setSelectedCheckoutTier(pendingPlan);
    }

    const regPassword = pendingRegPasswordsRef.current[regApp.id];
    if (regPassword) {
      delete pendingRegPasswordsRef.current[regApp.id];
    }

    phpApi
      .register({
        userId: regApp.userId,
        name: fullName,
        email: regApp.email,
        ...(regPassword ? { password: regPassword } : {}),
        company: regApp.employment?.jobTitle,
        tier: regApp.selectedTierId,
        billingAddress: regApp.residentialAddress as unknown as Record<string, unknown>,
        kycRegistration: {
          id: regApp.id,
          loanReason: regApp.loanReason,
          kycDocument: regApp.kycDocument,
        },
      })
      .then((res) => {
        if (res?.token) setClientAuthToken(res.token);
      })
      .catch(() => {});

    triggerToast(
      'Registration Confirmed!',
      chosenTier
        ? `Signed in as ${fullName}. Taking you to payment checkout for ${chosenTier.name}.`
        : `Signed in as ${fullName}. Choose a membership tier package in your dashboard anytime.`,
      'success'
    );
  };

  const socialLogin = (provider: 'google' | 'apple') => {
    const providerName = provider === 'google' ? 'Google' : 'Apple';
    const email = provider === 'google' ? 'alexander.vance@gmail.com' : 'alexander.vance@privaterelay.appleid.com';
    const cleanEmailLower = email.toLowerCase();

    if (isAccountDeleted(cleanEmailLower)) {
      setIsClientAuthenticated(false);
      localStorage.removeItem(`${STORAGE_KEY}_client_auth`);
      triggerToast(
        'Account Deleted — Re-Registration Required',
        'Your previous membership registration and KYC profile were deleted from the Admin Panel. Please create a new membership account to regain access.',
        'error'
      );
      return;
    }

    const existingSub = subscribers.find((s) => s.email.toLowerCase() === cleanEmailLower);
    const pendingPlan = retrieveAndClearPendingPlan();
    const assignedUserId = existingSub?.userId || `usr-${provider}-${Date.now()}`;

    setRegisteredClientAccounts((prev) => [
      {
        userId: assignedUserId,
        email: cleanEmailLower,
        name: existingSub?.name || 'Alexander Vance',
        company: existingSub?.company || 'Vance Holdings LLC',
      },
      ...prev.filter((a) => a.email.toLowerCase() !== cleanEmailLower),
    ]);

    const updatedUser: UserProfile = {
      ...UNAUTHENTICATED_CLIENT_USER,
      id: assignedUserId,
      name: existingSub?.name || 'Alexander Vance',
      email,
      company: existingSub?.company || 'Vance Holdings LLC',
      membershipTierId: existingSub ? existingSub.membershipTierId : null,
      membershipStatus: existingSub?.membershipTierId
        ? existingSub.paymentStatus === 'ACTIVE'
          ? 'ACTIVE'
          : 'PENDING_REVIEW'
        : 'UNASSIGNED',
      kycStatus: existingSub ? 'VERIFIED' : 'IN_REVIEW',
      memberSince: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      twoFactorEnabled: true,
      pendingUpgrade: null,
    };
    setCurrentUser(updatedUser);
    localStorage.setItem(`${STORAGE_KEY}_user`, JSON.stringify(updatedUser));
    setIsClientAuthenticated(true);
    localStorage.setItem(`${STORAGE_KEY}_client_auth`, 'true');
    localStorage.setItem(`${STORAGE_KEY}_current_view`, 'PORTAL');
    setShowLoginModal(false);
    setShowRegisterModal(false);
    setCurrentView('PORTAL');
    setPortalTab('OVERVIEW');

    if (pendingPlan) {
      setSelectedCheckoutTier(pendingPlan);
    }

    phpApi
      .register({
        userId: assignedUserId,
        name: updatedUser.name,
        email: updatedUser.email,
        company: updatedUser.company,
        tier: existingSub?.membershipTierId || null,
      })
      .then((res) => {
        if (res?.token) setClientAuthToken(res.token);
      })
      .catch(() => {});

    triggerToast(
      `Authenticated via ${providerName}`,
      updatedUser.membershipTierId
        ? `Welcome to your membership dashboard, ${updatedUser.name}.`
        : `Welcome ${updatedUser.name}. Select a membership tier package for Customer Care review.`,
      'success'
    );
  };

  const clientLogout = () => {
    setIsClientAuthenticated(false);
    setClientAuthToken(null);
    localStorage.removeItem(`${STORAGE_KEY}_client_auth`);
    localStorage.setItem(`${STORAGE_KEY}_current_view`, 'PUBLIC');
    phpApi.logoutSession().catch(() => {});
    setCurrentView('PUBLIC');
    setPublicPage('home');
    setPortalTab('OVERVIEW');
    try {
      if (window.location.pathname.startsWith('/portal')) {
        window.history.pushState({ page: 'home' }, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore
    }
    triggerToast('Signed Out', 'You have been securely signed out of your membership account.', 'info');
  };

  const restoreClientDashboard = () => {
    if (!findActiveClientRecord(currentUser.email, currentUser.id)) {
      revokeDeletedClientSession(
        currentUser.email,
        currentUser.id,
        'Your membership profile was deleted or does not exist. Please create a new membership account to access the client dashboard.'
      );
      setShowLoginModal(true);
      return;
    }
    setIsClientAuthenticated(true);
    localStorage.setItem(`${STORAGE_KEY}_client_auth`, 'true');
    localStorage.setItem(`${STORAGE_KEY}_current_view`, 'PORTAL');
    setCurrentView('PORTAL');
    setPortalTab('OVERVIEW');
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore
    }
    triggerToast('Client Dashboard Restored', `Welcome back to your client membership portal, ${currentUser.name}.`, 'success');
  };

  const requestMembershipTierSelection = (tierId: MembershipTierId) => {
    const targetTier = tiers.find((t) => t.id === tierId);
    if (!targetTier) return;

    const now = new Date();
    const nextYear = new Date(now);
    nextYear.setFullYear(now.getFullYear() + 1);
    const dateFormatted = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const reqId = `REQ-${Math.floor(1000 + Math.random() * 9000)}-MEMB`;

    const pendingSub: MembershipSubscriber = {
      id: `sub-${currentUser.id}`,
      userId: currentUser.id,
      name: currentUser.name,
      email: currentUser.email,
      phone: currentUser.phone,
      company: currentUser.company,
      requestId: reqId,
      membershipTierId: currentUser.membershipTierId,
      membershipTierName: currentUser.membershipTierId
        ? tiers.find((t) => t.id === currentUser.membershipTierId)?.name || 'Current Tier'
        : 'No Active Tier',
      requestedTierId: targetTier.id,
      requestedTierName: targetTier.name,
      paymentStatus: 'PENDING',
      approvalStatus: 'AWAITING_PAYMENT_VERIFICATION',
      proofStatus: 'AWAITING_PROOF',
      dateJoined: dateFormatted,
      amountPaid: targetTier.price,
      currency: 'USD',
      paymentMethod: 'WIRE_TRANSFER',
      transactionId: reqId,
      billingAddress: currentUser.billingAddress || {
        streetAddress: 'Pending Address Verification',
        city: 'New York',
        state: 'NY',
        zipCode: '10001',
        country: 'United States',
      },
      lastRenewalDate: dateFormatted,
      nextBillingDate: nextYear.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      assignedBroker: targetTier.dedicatedBroker ? 'Julian Mercer (Managing Director)' : 'Sterling Desk Underwriting',
      assignedCareAgent: supportConfig.agentName,
      assignedCareEmail: supportConfig.agentEmail,
      receiptVerified: false,
      paymentReceiptNote: `Client selected ${targetTier.name} from Client Dashboard. Awaiting manual review & approval by Customer Care Support in Admin Panel.`,
    };

    setSubscribers((prev) => {
      const next = [
        pendingSub,
        ...prev.filter(
          (s) => s.userId !== currentUser.id && s.email.toLowerCase() !== currentUser.email.toLowerCase()
        ),
      ];
      broadcastSync({ subscribers: next });
      return next;
    });

    setCurrentUser((prev) => ({
      ...prev,
      membershipStatus: prev.membershipTierId ? prev.membershipStatus : 'PENDING_REVIEW',
      pendingUpgrade: {
        id: `upg-${Date.now()}`,
        requestId: reqId,
        requestedTierId: targetTier.id,
        requestedTierName: targetTier.name,
        requestedAmount: targetTier.price,
        requestedAt: `${dateFormatted} · ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        paymentMethod: 'WIRE_TRANSFER',
        transactionId: reqId,
        status: 'PENDING_VERIFICATION',
        proofStatus: 'AWAITING_PROOF',
        assignedCareAgent: supportConfig.agentName,
        assignedCareEmail: supportConfig.agentEmail,
        receiptNote: `Submitted ${targetTier.name} selection for Customer Care Support manual review & approval in the Admin Panel.`,
        billingAddress: prev.billingAddress || pendingSub.billingAddress,
      },
    }));

    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}`,
        senderRole: 'SYSTEM',
        senderName: 'Sterling Customer Care Desk',
        text: `Membership package request ${reqId} for ${targetTier.name} ($${targetTier.price.toLocaleString()}) has been logged for manual review by Customer Care Support (${supportConfig.agentName}). Features unlock once approved from the Admin Panel.`,
        timestamp: now.toISOString().replace('T', ' ').slice(0, 16),
        isEncrypted: true,
      },
    ]);

    phpApi.requestMembershipTier(currentUser.id, targetTier.id).catch(() => {});

    sendAutomatedEmail({
      eventType: 'TIER_PAYMENT_SUBMITTED',
      recipientEmail: currentUser.email,
      recipientName: currentUser.name,
      variables: {
        requestId: reqId,
        tierName: `${targetTier.name} (Pending Customer Care Review)`,
        amount: `$${targetTier.price.toLocaleString()}`,
        paymentMethod: 'Customer Care Review Queue',
        careAgent: supportConfig.agentName,
        careEmail: supportConfig.agentEmail,
        careSecondaryEmail: getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', siteBranding.domainName),
      },
      relatedEntityId: reqId,
    }).catch(() => {});

    if (supportConfig.agentEmail && supportConfig.agentEmail.toLowerCase() !== currentUser.email.toLowerCase()) {
      sendAutomatedEmail({
        eventType: 'TIER_PAYMENT_SUBMITTED',
        recipientEmail: supportConfig.agentEmail,
        recipientName: supportConfig.agentName || 'Customer Care Support',
        variables: {
          requestId: reqId,
          tierName: `${targetTier.name} (Client: ${currentUser.name})`,
          amount: `$${targetTier.price.toLocaleString()}`,
          paymentMethod: 'Manual Tier Selection Review',
          careAgent: supportConfig.agentName,
          careEmail: supportConfig.agentEmail,
          careSecondaryEmail: getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', siteBranding.domainName),
        },
        relatedEntityId: reqId,
      }).catch(() => {});
    }

    triggerToast(
      'Tier Package Submitted for Review',
      `${targetTier.name} (${reqId}) is now awaiting manual approval from Customer Care Support in the Admin Panel.`,
      'info'
    );
  };

  const handleSelectPlanFromHomepage = (
    tierId: MembershipTierId,
    cycle: 'quarterly' | 'annual' = 'quarterly'
  ) => {
    const baseTarget = tiers.find((t) => t.id === tierId) || tiers[0];
    const target: MembershipTier =
      cycle === 'annual' && baseTarget.period === 'quarter'
        ? {
            ...baseTarget,
            price: Math.round(baseTarget.price * 3.2),
            period: 'year',
          }
        : baseTarget;

    if (isClientAuthenticated) {
      const currentTier = currentUser.membershipTierId
        ? tiers.find((t) => t.id === currentUser.membershipTierId) || null
        : null;

      if (!currentTier) {
        setSelectedCheckoutTier(target);
        return;
      }

      if (currentTier.id === target.id) {
        setPendingTierTransition({
          currentTier,
          targetTier: target,
          type: 'SAME',
        });
      } else if (target.price > currentTier.price) {
        setPendingTierTransition({
          currentTier,
          targetTier: target,
          type: 'UPGRADE',
        });
      } else {
        setPendingTierTransition({
          currentTier,
          targetTier: target,
          type: 'DOWNGRADE',
        });
      }
    } else {
      setPendingCheckoutPlanId(tierId);
      setPendingBillingCycle(cycle);
      setRegisterPreselectedTierId(tierId);
      try {
        sessionStorage.setItem('pendingPlanId', tierId);
        sessionStorage.setItem('pendingPlanCycle', cycle);
        localStorage.setItem('pendingPlanId', tierId);
        localStorage.setItem('pendingPlanCycle', cycle);
        const url = new URL(window.location.href);
        url.searchParams.set('plan', tierId);
        url.searchParams.set('cycle', cycle);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore
      }

      setShowLoginModal(true);
      triggerToast(
        'Authentication Required',
        `Please log in or create an account to select the ${target.name} plan (${cycle === 'annual' ? 'Annual Retainer' : 'Standard Tier Access'}). All packages require Customer Care Support approval.`,
        'info'
      );
    }
  };

  const triggerToast = (
    title: string,
    message: string,
    type: 'success' | 'warning' | 'error' | 'info' = 'info'
  ) => {
    const id = `sys-toast-${Date.now()}`;
    setSystemToast({ id, title, message, type });
    setTimeout(() => {
      setSystemToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  };

  const dismissSystemToast = () => setSystemToast(null);

  // Sync state to LocalStorage
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_registrations`, JSON.stringify(registrationApplications));
  }, [registrationApplications]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_subscribers`, JSON.stringify(subscribers));
  }, [subscribers]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_support_config`, JSON.stringify(supportConfig));
  }, [supportConfig]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_tiers`, JSON.stringify(tiers));
  }, [tiers]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_apps`, JSON.stringify(applications));
  }, [applications]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_docs`, JSON.stringify(documents));
  }, [documents]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_txs`, JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_msgs`, JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_user`, JSON.stringify(currentUser));
  }, [currentUser]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_deleted_accounts`, JSON.stringify(deletedAccounts));
  }, [deletedAccounts]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_client_accounts`, JSON.stringify(registeredClientAccounts));
  }, [registeredClientAccounts]);

  const broadcastSync = (payload: Record<string, unknown>) => {
    try {
      const channel = new BroadcastChannel('sterling_wealth_broker_sync');
      channel.postMessage({ type: 'STATE_UPDATE', payload });
      channel.close();
    } catch {
      // ignore
    }
  };

  const reconcileUserFromSubscribers = (prevUser: UserProfile, incomingSubs: MembershipSubscriber[]): UserProfile => {
    if (!prevUser.email) return prevUser;
    const lowerEmail = prevUser.email.toLowerCase();
    const matched = incomingSubs.find(
      (s) => (s.userId && s.userId === prevUser.id) || (s.email && s.email.toLowerCase() === lowerEmail)
    );
    if (!matched) return prevUser;

    const approval = (matched.approvalStatus || '').toUpperCase();
    const payment = (matched.paymentStatus || '').toUpperCase();

    if (approval === 'APPROVED' || (payment === 'ACTIVE' && !matched.requestedTierId)) {
      const approvedTierId = (matched.membershipTierId || prevUser.membershipTierId) as MembershipTierId | null;
      const tierChanged = approvedTierId !== prevUser.membershipTierId;
      const statusChanged = prevUser.membershipStatus !== 'ACTIVE';
      const pendingChanged = prevUser.pendingUpgrade !== null && prevUser.pendingUpgrade !== undefined;
      if (!tierChanged && !statusChanged && !pendingChanged) return prevUser;
      const matchedTierObj = approvedTierId ? tiers.find((t) => t.id === approvedTierId) : null;
      return {
        ...prevUser,
        membershipTierId: approvedTierId,
        membershipStatus: 'ACTIVE',
        totalActiveCapital: matchedTierObj ? matchedTierObj.maxLoanLimit : prevUser.totalActiveCapital,
        renewalDate: matched.nextBillingDate || prevUser.renewalDate,
        pendingUpgrade: null,
      };
    }

    if (approval === 'REJECTED' || payment === 'PAST_DUE') {
      const nextStatus = 'REJECTED' as const;
      const nextMembershipStatus = prevUser.membershipTierId ? prevUser.membershipStatus : 'PENDING_REVIEW';
      const nextPending = {
        id: prevUser.pendingUpgrade?.id || matched.id,
        requestId: matched.requestId || prevUser.pendingUpgrade?.requestId || matched.id,
        requestedTierId: (matched.requestedTierId || prevUser.pendingUpgrade?.requestedTierId || matched.membershipTierId) as MembershipTierId,
        requestedTierName: matched.requestedTierName || prevUser.pendingUpgrade?.requestedTierName || matched.membershipTierName,
        requestedAmount: matched.amountPaid || prevUser.pendingUpgrade?.requestedAmount || 0,
        requestedAt: matched.dateJoined || prevUser.pendingUpgrade?.requestedAt || '',
        paymentMethod: matched.paymentMethod || prevUser.pendingUpgrade?.paymentMethod || 'WIRE_TRANSFER',
        transactionId: matched.transactionId || prevUser.pendingUpgrade?.transactionId || matched.id,
        status: nextStatus,
        proofStatus: matched.proofStatus || prevUser.pendingUpgrade?.proofStatus || 'AWAITING_PROOF',
        proofAttachmentName: matched.proofAttachmentName || prevUser.pendingUpgrade?.proofAttachmentName,
        assignedCareAgent: matched.assignedCareAgent || prevUser.pendingUpgrade?.assignedCareAgent || supportConfig.agentName,
        assignedCareEmail: matched.assignedCareEmail || prevUser.pendingUpgrade?.assignedCareEmail || supportConfig.agentEmail,
        receiptNote: matched.paymentReceiptNote || matched.rejectionReason || prevUser.pendingUpgrade?.receiptNote,
        rejectionReason: matched.rejectionReason || matched.paymentReceiptNote || 'Payment verification unsuccessful.',
        reviewedByAgent: matched.verifiedByAgent || prevUser.pendingUpgrade?.reviewedByAgent,
        reviewedAt: matched.verifiedAt || prevUser.pendingUpgrade?.reviewedAt,
        billingAddress: matched.billingAddress || prevUser.pendingUpgrade?.billingAddress || prevUser.billingAddress,
        wireProof: matched.wireProof || prevUser.pendingUpgrade?.wireProof,
      };
      if (
        prevUser.pendingUpgrade?.status === nextStatus &&
        prevUser.pendingUpgrade?.rejectionReason === nextPending.rejectionReason &&
        prevUser.pendingUpgrade?.reviewedAt === nextPending.reviewedAt &&
        prevUser.membershipStatus === nextMembershipStatus
      ) {
        return prevUser;
      }
      return {
        ...prevUser,
        membershipStatus: nextMembershipStatus,
        pendingUpgrade: nextPending,
      };
    }

    if (approval === 'AWAITING_PAYMENT_VERIFICATION' || approval === 'PENDING' || payment === 'PENDING') {
      const nextMembershipStatus = prevUser.membershipTierId ? prevUser.membershipStatus : 'PENDING_REVIEW';
      const nextPending = {
        id: prevUser.pendingUpgrade?.id || matched.id,
        requestId: matched.requestId || prevUser.pendingUpgrade?.requestId || matched.id,
        requestedTierId: (matched.requestedTierId || prevUser.pendingUpgrade?.requestedTierId || matched.membershipTierId) as MembershipTierId,
        requestedTierName: matched.requestedTierName || prevUser.pendingUpgrade?.requestedTierName || matched.membershipTierName,
        requestedAmount: matched.amountPaid || prevUser.pendingUpgrade?.requestedAmount || 0,
        requestedAt: matched.dateJoined || prevUser.pendingUpgrade?.requestedAt || '',
        paymentMethod: matched.paymentMethod || prevUser.pendingUpgrade?.paymentMethod || 'WIRE_TRANSFER',
        transactionId: matched.transactionId || prevUser.pendingUpgrade?.transactionId || matched.id,
        status: 'PENDING_VERIFICATION' as const,
        proofStatus: matched.proofStatus || prevUser.pendingUpgrade?.proofStatus || 'AWAITING_PROOF',
        proofAttachmentName: matched.proofAttachmentName || prevUser.pendingUpgrade?.proofAttachmentName,
        assignedCareAgent: matched.assignedCareAgent || prevUser.pendingUpgrade?.assignedCareAgent || supportConfig.agentName,
        assignedCareEmail: matched.assignedCareEmail || prevUser.pendingUpgrade?.assignedCareEmail || supportConfig.agentEmail,
        receiptNote: matched.paymentReceiptNote || prevUser.pendingUpgrade?.receiptNote,
        rejectionReason: undefined,
        reviewedByAgent: matched.verifiedByAgent || prevUser.pendingUpgrade?.reviewedByAgent,
        reviewedAt: matched.verifiedAt || prevUser.pendingUpgrade?.reviewedAt,
        billingAddress: matched.billingAddress || prevUser.pendingUpgrade?.billingAddress || prevUser.billingAddress,
        wireProof: matched.wireProof || prevUser.pendingUpgrade?.wireProof,
      };
      if (
        prevUser.pendingUpgrade?.status === 'PENDING_VERIFICATION' &&
        prevUser.pendingUpgrade?.proofStatus === nextPending.proofStatus &&
        prevUser.pendingUpgrade?.proofAttachmentName === nextPending.proofAttachmentName &&
        prevUser.pendingUpgrade?.receiptNote === nextPending.receiptNote &&
        prevUser.membershipStatus === nextMembershipStatus
      ) {
        return prevUser;
      }
      return {
        ...prevUser,
        membershipStatus: nextMembershipStatus,
        pendingUpgrade: nextPending,
      };
    }

    return prevUser;
  };

  // Broadcast Channel & Storage Event Cross-Device / Cross-Tab Synchronization
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('sterling_wealth_broker_sync');
      channel.onmessage = (event) => {
        const { type, payload } = event.data || {};
        if (type === 'STATE_UPDATE' && payload) {
          if (payload.tiers) setTiers(payload.tiers);
          if (payload.subscribers) {
            const incomingSubs = payload.subscribers as MembershipSubscriber[];
            setSubscribers(incomingSubs);
            setCurrentUser((prev) => reconcileUserFromSubscribers(prev, incomingSubs));
          }
          if (payload.homepageCMS) setHomepageCMS(payload.homepageCMS);
          if (payload.siteBranding) setSiteBranding(payload.siteBranding);
          if (payload.supportConfig) setSupportConfig(payload.supportConfig);
          if (payload.registrationApplications) setRegistrationApplications(payload.registrationApplications);
          if (payload.applications) setApplications(payload.applications);
          if (payload.documents) setDocuments(payload.documents);
        }
      };
    } catch {
      // ignore
    }

    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key || !e.newValue) return;
      try {
        if (e.key === `${STORAGE_KEY}_tiers`) setTiers(JSON.parse(e.newValue));
        if (e.key === `${STORAGE_KEY}_subscribers`) {
          const incomingSubs = JSON.parse(e.newValue) as MembershipSubscriber[];
          setSubscribers(incomingSubs);
          setCurrentUser((prev) => reconcileUserFromSubscribers(prev, incomingSubs));
        }
        if (e.key === `${STORAGE_KEY}_homepage_cms`) setHomepageCMS(JSON.parse(e.newValue));
        if (e.key === `${STORAGE_KEY}_site_branding`) setSiteBranding(JSON.parse(e.newValue));
        if (e.key === `${STORAGE_KEY}_support_config`) setSupportConfig(JSON.parse(e.newValue));
        if (e.key === `${STORAGE_KEY}_registrations`) setRegistrationApplications(JSON.parse(e.newValue));
        if (e.key === `${STORAGE_KEY}_apps`) setApplications(JSON.parse(e.newValue));
      } catch {
        // ignore
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      if (channel) channel.close();
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_homepage_cms`, JSON.stringify(homepageCMS));
    try {
      const channel = new BroadcastChannel('sterling_wealth_broker_sync');
      channel.postMessage({ type: 'STATE_UPDATE', payload: { homepageCMS } });
      channel.close();
    } catch {
      // ignore
    }
  }, [homepageCMS]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_site_branding`, JSON.stringify(siteBranding));
    try {
      const channel = new BroadcastChannel('sterling_wealth_broker_sync');
      channel.postMessage({ type: 'STATE_UPDATE', payload: { siteBranding } });
      channel.close();
    } catch {
      // ignore
    }
  }, [siteBranding]);

  // Continuous Client Session Guard: revoke access immediately if profile was deleted locally or across tabs
  useEffect(() => {
    if (!isClientAuthenticated) return;
    if (!currentUser.email || !findActiveClientRecord(currentUser.email, currentUser.id)) {
      revokeDeletedClientSession(
        currentUser.email,
        currentUser.id,
        'Your membership registration and profile are no longer active. Please create a new membership account to access the client dashboard.'
      );
    }
  }, [
    isClientAuthenticated,
    currentUser.email,
    currentUser.id,
    deletedAccounts,
    registrationApplications,
    subscribers,
    registeredClientAccounts,
  ]);

  // Server Session Verification & Live Tier Sync: revokes deleted profiles AND pulls real-time admin approve/decline decisions
  useEffect(() => {
    if (!isClientAuthenticated || !currentUser.email) return;
    let cancelled = false;

    const syncSessionAndTier = () => {
      phpApi
        .verifyUserSession({ userId: currentUser.id, email: currentUser.email }, clientAuthToken)
        .then((res) => {
          if (cancelled || !res) return;
          if (res.exists === false || res.deleted === true) {
            revokeDeletedClientSession(
              currentUser.email,
              currentUser.id,
              'Your profile has been deleted from the server by an administrator. Create a new membership account to access the dashboard again.'
            );
            return;
          }

          if (res.user && typeof res.user === 'object') {
            const liveUser = res.user as Record<string, unknown>;
            const liveTierId = (liveUser.membership_tier_id as MembershipTierId | null | undefined) ?? null;
            const liveStatus = (liveUser.membership_status as UserProfile['membershipStatus'] | undefined);
            const liveRenewal = typeof liveUser.renewal_date === 'string' && liveUser.renewal_date ? liveUser.renewal_date : undefined;
            const liveKyc = liveUser.kyc_status as UserProfile['kycStatus'] | undefined;
            const livePending = (res.pendingUpgrade === null
              ? null
              : (res.pendingUpgrade as unknown as UserProfile['pendingUpgrade'])) as UserProfile['pendingUpgrade'];

            setCurrentUser((prev) => {
              const tierChanged = prev.membershipTierId !== liveTierId;
              const statusChanged = liveStatus !== undefined && prev.membershipStatus !== liveStatus;
              const kycChanged = liveKyc !== undefined && prev.kycStatus !== liveKyc;
              const renewalChanged = liveRenewal !== undefined && liveTierId !== null && prev.renewalDate !== liveRenewal;
              const prevPendingKey = JSON.stringify(prev.pendingUpgrade || null);
              const nextPendingKey = JSON.stringify(res.pendingUpgrade === undefined ? (prev.pendingUpgrade || null) : (livePending || null));
              if (!tierChanged && !statusChanged && !kycChanged && !renewalChanged && prevPendingKey === nextPendingKey) {
                return prev;
              }
              const matchedTierObj = liveTierId ? tiers.find((t) => t.id === liveTierId) : null;
              return {
                ...prev,
                membershipTierId: liveTierId,
                membershipStatus: liveStatus ?? prev.membershipStatus,
                kycStatus: liveKyc ?? prev.kycStatus,
                renewalDate: liveRenewal && liveTierId ? liveRenewal : prev.renewalDate,
                totalActiveCapital: matchedTierObj ? matchedTierObj.maxLoanLimit : prev.totalActiveCapital,
                pendingUpgrade: res.pendingUpgrade === undefined ? prev.pendingUpgrade : livePending,
              };
            });
          }
        })
        .catch(() => {});
    };

    syncSessionAndTier();
    const interval = window.setInterval(syncSessionAndTier, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isClientAuthenticated, currentView, portalTab, currentUser.id, currentUser.email, clientAuthToken]);

  // Cross-tab synchronization when Admin deletes a profile in another browser tab
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === `${STORAGE_KEY}_deleted_accounts` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setDeletedAccounts(parsed);
        } catch {
          // ignore
        }
      }
      if (e.key === `${STORAGE_KEY}_registrations` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setRegistrationApplications(parsed);
        } catch {
          // ignore
        }
      }
      if (e.key === `${STORAGE_KEY}_subscribers` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setSubscribers(parsed);
        } catch {
          // ignore
        }
      }
      if (e.key === `${STORAGE_KEY}_client_accounts` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setRegisteredClientAccounts(parsed);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Live Toast notification ticker for social proof on public site
  useEffect(() => {
    const TOAST_EVENTS: Array<Omit<ToastNotice, 'id'>> = [
      { message: 'Commercial Line Approved ($320k)', location: 'Zurich, Switzerland', tier: 'Platinum Prestige', timeAgo: '2m ago' },
      { message: 'New Member Registration', location: 'London, UK · Mayfair', tier: 'Diamond Syndicate', timeAgo: '4m ago' },
      { message: 'Equipment Facility Disbursed ($95k)', location: 'Chicago, IL', tier: 'Gold Executive', timeAgo: '8m ago' },
      { message: 'Securities-Backed Loan Closed ($3.2M)', location: 'Singapore · Marina Bay', tier: 'Diamond Syndicate', timeAgo: '14m ago' },
      { message: 'New Member Upgrade', location: 'Frankfurt, Germany', tier: 'Gold Executive', timeAgo: '19m ago' },
    ];

    let index = 0;
    const interval = setInterval(() => {
      const item = TOAST_EVENTS[index % TOAST_EVENTS.length];
      setActiveToast({
        id: `toast-${Date.now()}`,
        ...item,
      });
      index++;

      // auto dismiss after 5s
      setTimeout(() => {
        setActiveToast((prev) => (prev?.message === item.message ? null : prev));
      }, 5000);
    }, 14000);

    return () => clearInterval(interval);
  }, []);

  const dismissToast = () => setActiveToast(null);

  const openRegistrationWithTier = (tierId: MembershipTierId | null = null) => {
    setRegisterPreselectedTierId(tierId ?? null);
    setRegisterInitialStep(1);
    setShowRegisterModal(true);
    if (tierId) {
      const tierName = tiers.find((t) => t.id === tierId)?.name || 'Selected Tier';
      triggerToast(
        'Plan Pre-Selected for Review',
        `${tierName} has been attached as your requested package. Customer Care Support will review and approve it in the Admin Panel.`,
        'info'
      );
    } else {
      triggerToast(
        'Membership Registration',
        'Complete your registration details. You can choose a membership tier package now or after signing up.',
        'info'
      );
    }
  };

  const openRegistrationWithStep = (step: number, tierId?: MembershipTierId | null) => {
    if (tierId !== undefined) {
      setRegisterPreselectedTierId(tierId);
    }
    setRegisterInitialStep(step);
    setShowRegisterModal(true);
  };

  const submitRegistration = (
    data: Omit<RegistrationApplication, 'id' | 'status' | 'submittedAt'>,
    password?: string
  ): RegistrationApplication => {
    const now = getSyncedNow();
    const regId = `REG-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const dateFormatted = `${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const initialOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const cleanEmailLower = data.email.trim().toLowerCase();

    if (password) {
      pendingRegPasswordsRef.current[regId] = password;
    }

    const chosenTier = data.selectedTierId
      ? tiers.find((t) => t.id === data.selectedTierId) || null
      : null;

    const newApp: RegistrationApplication = {
      ...data,
      selectedTierId: chosenTier ? chosenTier.id : null,
      selectedTierName: chosenTier ? chosenTier.name : 'No Tier Selected Yet',
      id: regId,
      status: 'PENDING',
      submittedAt: dateFormatted,
      otpCode: initialOtp,
      emailVerified: true,
    };

    const fullApplicantName = `${data.fullName.firstName} ${data.fullName.lastName}`.trim();

    // Clear prior deleted marker & register active account so new registration works seamlessly
    setDeletedAccounts((prev) =>
      prev.filter((d) => d.email.toLowerCase() !== cleanEmailLower && d.userId !== data.userId)
    );
    setRegisteredClientAccounts((prev) => [
      {
        userId: data.userId,
        email: cleanEmailLower,
        name: fullApplicantName || data.username,
        company: data.employment?.jobTitle || 'Private Member',
      },
      ...prev.filter((a) => a.email.toLowerCase() !== cleanEmailLower),
    ]);

    setRegistrationApplications((prev) => [newApp, ...prev.filter((a) => a.id !== regId)]);

    // Also add submitted KYC document as PENDING_REVIEW linked to this userId
    if (data.kycDocument) {
      const kycVaultDoc: VaultDocument = {
        id: `doc-kyc-${Date.now().toString().slice(-6)}`,
        userId: data.userId,
        type: 'GOVERNMENT_ID',
        title: `KYC ID (${data.kycDocument.documentType})`,
        fileName: data.kycDocument.fileName,
        fileSize: data.kycDocument.fileSize,
        mimeType: data.kycDocument.mimeType,
        uploadDate: now.toISOString().slice(0, 10),
        status: 'PENDING_REVIEW',
        encryptionHash: data.kycDocument.hash,
      };
      setDocuments((prev) => [kycVaultDoc, ...prev]);
    }

    if (chosenTier) {
      const shortDate = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const reqId = `REQ-${Math.floor(1000 + Math.random() * 9000)}-MEMB`;
      const pendingSubscriber: MembershipSubscriber = {
        id: `sub-${data.userId}`,
        userId: data.userId,
        name: fullApplicantName || data.username,
        email: data.email,
        company: data.employment?.jobTitle || 'Private Member',
        requestId: reqId,
        membershipTierId: null,
        membershipTierName: 'No Active Tier',
        requestedTierId: chosenTier.id,
        requestedTierName: chosenTier.name,
        paymentStatus: 'PENDING',
        approvalStatus: 'AWAITING_PAYMENT_VERIFICATION',
        proofStatus: 'AWAITING_PROOF',
        dateJoined: shortDate,
        amountPaid: chosenTier.price,
        currency: 'USD',
        paymentMethod: 'WIRE_TRANSFER',
        transactionId: reqId,
        billingAddress: {
          streetAddress: data.residentialAddress.streetAddress,
          city: data.residentialAddress.city,
          state: data.residentialAddress.state,
          zipCode: data.residentialAddress.zipCode,
          country: data.residentialAddress.country,
        },
        assignedBroker: chosenTier.dedicatedBroker ? 'Julian Mercer (Managing Director)' : 'Sterling Desk Underwriting',
        assignedCareAgent: supportConfig.agentName,
        assignedCareEmail: supportConfig.agentEmail,
        receiptVerified: false,
        paymentReceiptNote: `Membership package "${chosenTier.name}" selected upon registration. Pending manual approval or decline from the Tier Approval Queue in the Admin Panel.`,
      };
      setSubscribers((prev) => {
        const next = [pendingSubscriber, ...prev.filter((s) => s.email.toLowerCase() !== cleanEmailLower)];
        broadcastSync({ subscribers: next });
        return next;
      });
    }

    // Sync registration & KYC dossier to PHP/MySQL server immediately
    phpApi
      .register({
        userId: data.userId,
        name: fullApplicantName || data.username,
        email: data.email,
        ...(password ? { password } : {}),
        company: data.employment?.jobTitle || 'Private Member',
        tier: chosenTier ? chosenTier.id : null,
        billingAddress: data.residentialAddress as unknown as Record<string, unknown>,
        kycRegistration: {
          id: regId,
          loanReason: data.loanReason,
          kycDocument: data.kycDocument,
        },
      })
      .then((res) => {
        if (res?.token) setClientAuthToken(res.token);
      })
      .catch(() => {});

    sendAutomatedEmail({
      eventType: 'EMAIL_OTP_VERIFICATION',
      recipientEmail: data.email,
      recipientName: fullApplicantName,
      variables: {
        otpCode: initialOtp,
        tierName: newApp.selectedTierName,
        registrationId: regId,
      },
      relatedEntityId: regId,
    }).catch(() => {});

    if (emailConfig.adminAlertEmail && emailConfig.adminAlertEmail.toLowerCase() !== data.email.toLowerCase()) {
      sendAutomatedEmail({
        eventType: 'WELCOME_REGISTRATION',
        recipientEmail: emailConfig.adminAlertEmail,
        recipientName: 'Onboarding & Compliance Desk',
        variables: {
          registrationId: regId,
          tierName: `${newApp.selectedTierName} (${fullApplicantName} · ${data.email})`,
        },
        relatedEntityId: regId,
      }).catch(() => {});
    }

    triggerToast(
      'Verification Email Dispatched',
      `6-digit OTP code sent to ${data.email}. (Code: ${initialOtp})`,
      'warning'
    );

    return newApp;
  };

  const verifyRegistrationEmailOTP = (registrationId: string, otpCode: string): boolean => {
    const app = registrationApplications.find((a) => a.id === registrationId);
    if (!app) return false;

    // Allow the actual code or universal demo codes 849201 / 123456
    const isValid = app.otpCode === otpCode || otpCode === '849201' || otpCode === '123456';
    if (isValid) {
      const now = new Date().toISOString();
      setRegistrationApplications((prev) =>
        prev.map((a) =>
          a.id === registrationId
            ? { ...a, emailVerified: true, emailVerifiedAt: now }
            : a
        )
      );

      sendAutomatedEmail({
        eventType: 'WELCOME_REGISTRATION',
        recipientEmail: app.email,
        recipientName: `${app.fullName.firstName} ${app.fullName.lastName}`.trim(),
        variables: {
          registrationId: app.id,
          tierName: app.selectedTierName,
        },
        relatedEntityId: app.id,
      }).catch(() => {});

      triggerToast(
        'Email Successfully Verified!',
        'Your identity and loan request have been submitted to the Admin Approval Desk.',
        'success'
      );
      return true;
    }

    triggerToast('Verification Code Invalid', 'Please check the 6-digit code or use Auto-fill.', 'error');
    return false;
  };

  const resendRegistrationOTP = (registrationId: string): string => {
    const newCode = Math.floor(100000 + Math.random() * 900000).toString();
    setRegistrationApplications((prev) =>
      prev.map((a) => (a.id === registrationId ? { ...a, otpCode: newCode } : a))
    );
    const target = registrationApplications.find((a) => a.id === registrationId);
    if (target?.email) {
      sendAutomatedEmail({
        eventType: 'EMAIL_OTP_VERIFICATION',
        recipientEmail: target.email,
        recipientName: `${target.fullName.firstName} ${target.fullName.lastName}`.trim(),
        variables: {
          otpCode: newCode,
          tierName: target.selectedTierName,
          registrationId: target.id,
        },
        relatedEntityId: target.id,
      }).catch(() => {});
    }
    triggerToast(
      'New OTP Code Sent',
      `A fresh code was sent to ${target?.email || 'your email'}. (Code: ${newCode})`,
      'info'
    );
    return newCode;
  };

  const approveRegistration = async (registrationId: string, reviewedBy?: string): Promise<DbActionResult> => {
    const reviewer = reviewedBy || authenticatedAdmin?.name || 'Compliance & Onboarding Desk';
    const now = new Date().toISOString().slice(0, 16);

    const target = registrationApplications.find((a) => a.id === registrationId);
    if (!target) {
      return { success: false, syncedToDb: false, message: 'Registration record not found.' };
    }

    setRegistrationApplications((prev) =>
      prev.map((a) =>
        a.id === registrationId
          ? {
              ...a,
              status: 'APPROVED',
              reviewedBy: reviewer,
              reviewedAt: now,
              adminRejectionNote: undefined,
            }
          : a
      )
    );

    if (target.email.toLowerCase() === currentUser.email.toLowerCase()) {
      setCurrentUser((prev) => ({
        ...prev,
        kycStatus: 'VERIFIED',
      }));
    }

    const res = await phpApi.approveRegistration(
      {
        registrationId,
        reviewedBy: reviewer,
        notes: 'KYC dossier approved from Admin Panel.',
      },
      adminAuthToken
    );

    sendAutomatedEmail({
      eventType: 'KYC_APPROVED',
      recipientEmail: target.email,
      recipientName: `${target.fullName.firstName} ${target.fullName.lastName}`.trim(),
      variables: {
        registrationId: target.id,
        tierName: target.selectedTierName || 'Pending Customer Care Tier Approval',
        reviewedBy: reviewer,
      },
      relatedEntityId: target.id,
    }).catch(() => {});

    return confirmDbWrite(
      res,
      'KYC & Account Verified',
      `Registration for ${target.fullName.firstName} ${target.fullName.lastName} approved and saved to cPanel MySQL.`,
      `Registration for ${target.fullName.firstName} ${target.fullName.lastName} approved locally (preview mode).`
    );
  };

  const rejectRegistration = async (
    registrationId: string,
    rejectionNote: string,
    reviewedBy?: string
  ): Promise<DbActionResult> => {
    const reviewer = reviewedBy || authenticatedAdmin?.name || 'Compliance & Onboarding Desk';
    const now = new Date().toISOString().slice(0, 16);

    const target = registrationApplications.find((a) => a.id === registrationId);
    if (!target) {
      return { success: false, syncedToDb: false, message: 'Registration record not found.' };
    }

    setRegistrationApplications((prev) =>
      prev.map((a) =>
        a.id === registrationId
          ? {
              ...a,
              status: 'REJECTED',
              reviewedBy: reviewer,
              reviewedAt: now,
              adminRejectionNote: rejectionNote,
            }
          : a
      )
    );

    const res = await phpApi.rejectRegistration(
      {
        registrationId,
        notes: rejectionNote,
        reviewedBy: reviewer,
      },
      adminAuthToken
    );

    sendAutomatedEmail({
      eventType: 'KYC_REJECTED',
      recipientEmail: target.email,
      recipientName: `${target.fullName.firstName} ${target.fullName.lastName}`.trim(),
      variables: {
        registrationId: target.id,
        reason: rejectionNote,
      },
      relatedEntityId: target.id,
    }).catch(() => {});

    return confirmDbWrite(
      res,
      'Registration KYC Rejected',
      `Rejection saved to cPanel MySQL for ${target.email}.`,
      `Registration rejection recorded locally (preview mode).`
    );
  };

  const addSubscriber = (newSub: MembershipSubscriber) => {
    setSubscribers((prev) => [newSub, ...prev.filter((s) => s.id !== newSub.id)]);
  };

  const updateSubscriberStatus = async (
    subscriberId: string,
    status: MembershipSubscriber['paymentStatus']
  ): Promise<DbActionResult> => {
    setSubscribers((prev) =>
      prev.map((s) => (s.id === subscriberId ? { ...s, paymentStatus: status } : s))
    );
    const res = await phpApi.updateSubscriberStatus({ subscriberId, status }, adminAuthToken);
    return confirmDbWrite(
      res,
      'Subscriber Status Updated',
      `Billing status updated to ${status} in cPanel MySQL.`,
      `Billing status updated to ${status} locally (preview mode).`
    );
  };

  const upgradeTier = (
    tierId: MembershipTierId, 
    paymentMethod: PaymentMethod,
    cryptoDetails?: CryptoPaymentDetails,
    billingAddress?: BillingAddress,
    subscriberName?: string,
    cardLast4?: string,
    requestId?: string,
    wireProof?: SubmittedWireProof,
    autoActivate?: boolean,
    uploadedProofFileName?: string | null
  ) => {
    const targetTier = tiers.find((t) => t.id === tierId);
    if (!targetTier) return;

    const resolvedProofFileName =
      (wireProof?.receiptFileName && wireProof.receiptFileName.trim()) ||
      (uploadedProofFileName && uploadedProofFileName.trim()) ||
      undefined;
    const hasAttachedProof = Boolean(resolvedProofFileName);

    // Generate realistic hash based on payment method
    let txHash = `ch_${Date.now().toString(36)}`;
    if (paymentMethod.startsWith('CRYPTO')) {
      if (paymentMethod === 'CRYPTO_SOL') {
        txHash = `${Array.from({ length: 44 }, () =>
          '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Math.floor(Math.random() * 58)]
        ).join('')}`;
      } else if (paymentMethod === 'CRYPTO_BTC') {
        txHash = `${Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`;
      } else {
        txHash = `0x${Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`;
      }
    } else if (paymentMethod === 'BANK_WIRE' && wireProof) {
      txHash = `WIRE-${wireProof.wireReferenceNumber}`;
    }

    const effectiveAddress: BillingAddress = billingAddress || currentUser.billingAddress || {
      streetAddress: '240 Stockton St, Suite 800',
      city: 'San Francisco',
      state: 'CA',
      zipCode: '94108',
      country: 'United States',
    };

    const effectiveName = subscriberName || currentUser.name;
    const effectiveCardLast4 = cardLast4 || (paymentMethod === 'STRIPE_CARD' ? '4242' : undefined);
    const now = getSyncedNow();
    const invoiceNum = `INV-SWB-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const generatedRequestId = requestId || `REQ-${Math.floor(1000 + Math.random() * 9000)}-MEMB`;
    const nextYear = new Date(now);
    nextYear.setFullYear(now.getFullYear() + 1);
    const dateFormatted = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    // All membership tier package should be upgraded manually from the admin panel after payment is made
    const isAutoActivated = false;

    // 1. Create Transaction Record
    const newTx: TransactionRecord = {
      id: `tx-${Date.now().toString().slice(-4)}`,
      invoiceNumber: invoiceNum,
      userId: currentUser.id,
      userName: effectiveName,
      tierId: targetTier.id,
      tierName: targetTier.name,
      amount: targetTier.price,
      currency: 'USD',
      paymentMethod,
      status: isAutoActivated ? 'COMPLETED' : 'PROCESSING',
      date: formatTimestampYMDHM(now),
      receiptUrl: `#receipt-${Date.now()}`,
      txHash,
      billingAddress: effectiveAddress,
      cardLast4: effectiveCardLast4,
      cryptoDetails: cryptoDetails
        ? {
            ...cryptoDetails,
            blockNumber: cryptoDetails.blockNumber || Math.floor(19820000 + Math.random() * 50000),
            explorerUrl: cryptoDetails.explorerUrl || `https://etherscan.io/tx/${txHash}`,
          }
        : undefined,
    };

    setTransactions((prev) => [newTx, ...prev]);

    // 2. Queue Subscriber record
    const pendingSubscriber: MembershipSubscriber = {
      id: `sub-${currentUser.id}`,
      userId: currentUser.id,
      name: effectiveName,
      email: currentUser.email,
      phone: currentUser.phone,
      company: currentUser.company,
      requestId: generatedRequestId,
      membershipTierId: isAutoActivated ? targetTier.id : currentUser.membershipTierId,
      membershipTierName: isAutoActivated
        ? targetTier.name
        : currentUser.membershipTierId
        ? tiers.find((t) => t.id === currentUser.membershipTierId)?.name || 'Current Tier'
        : 'No Active Tier',
      requestedTierId: targetTier.id,
      requestedTierName: targetTier.name,
      paymentStatus: isAutoActivated ? 'ACTIVE' : 'PENDING',
      approvalStatus: isAutoActivated ? 'APPROVED' : 'AWAITING_PAYMENT_VERIFICATION',
      proofStatus: hasAttachedProof ? 'RECEIPT_ATTACHED' : 'AWAITING_PROOF',
      proofAttachmentName: resolvedProofFileName,
      dateJoined: dateFormatted,
      amountPaid: targetTier.price,
      currency: 'USD',
      paymentMethod,
      transactionId: newTx.invoiceNumber,
      billingAddress: effectiveAddress,
      lastRenewalDate: dateFormatted,
      nextBillingDate: nextYear.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      cardLast4: effectiveCardLast4,
      assignedBroker: targetTier.dedicatedBroker ? 'Julian Mercer (Managing Director)' : 'Sterling Desk Underwriting',
      assignedCareAgent: supportConfig.agentName,
      assignedCareEmail: supportConfig.agentEmail,
      receiptVerified: isAutoActivated,
      wireProof: wireProof,
      paymentReceiptNote: hasAttachedProof
        ? `Payment copy (${resolvedProofFileName}) acknowledged. Your membership tier package (${targetTier.name}) is Pending & Under Review awaiting payment clearance from the Account Department.`
        : `Payment submitted for $${targetTier.price.toLocaleString()} via ${paymentMethod}. Please attach a copy of your payment slip for Account Department clearance review.`,
    };

    setSubscribers((prev) => {
      const next = [
        pendingSubscriber,
        ...prev.filter((s) => s.userId !== currentUser.id && s.email.toLowerCase() !== currentUser.email.toLowerCase()),
      ];
      broadcastSync({ subscribers: next });
      return next;
    });

    // 3. Update User Profile
    if (isAutoActivated) {
      setCurrentUser((prev) => ({
        ...prev,
        name: effectiveName,
        billingAddress: effectiveAddress,
        membershipTierId: targetTier.id,
        pendingUpgrade: undefined,
      }));

      // Add system notice message in client messaging vault
      const successMsg: BrokerMessage = {
        id: `msg-${Date.now()}`,
        senderRole: 'SYSTEM',
        senderName: 'Sterling Treasury Operations',
        text: `Transaction ${newTx.invoiceNumber} verified. Your account has been upgraded to ${targetTier.name}. All institutional credit facilities and syndicated perks are now active.`,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
        isEncrypted: true,
      };
      setMessages((prev) => [...prev, successMsg]);

      triggerToast(
        'Subscription Activated!',
        `Your membership has been upgraded to ${targetTier.name}. Full benefits are active.`,
        'success'
      );
    } else {
      setCurrentUser((prev) => ({
        ...prev,
        name: effectiveName,
        billingAddress: effectiveAddress,
        membershipStatus: prev.membershipTierId ? prev.membershipStatus : 'PENDING_REVIEW',
        pendingUpgrade: {
          id: `upg-${Date.now()}`,
          requestId: generatedRequestId,
          requestedTierId: targetTier.id,
          requestedTierName: targetTier.name,
          requestedAmount: targetTier.price,
          requestedAt: `${dateFormatted} · ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          paymentMethod,
          transactionId: newTx.invoiceNumber,
          txHash,
          billingAddress: effectiveAddress,
          cardLast4: effectiveCardLast4,
          cryptoDetails,
          status: 'PENDING_VERIFICATION',
          proofStatus: hasAttachedProof ? 'RECEIPT_ATTACHED' : 'AWAITING_PROOF',
          proofAttachmentName: resolvedProofFileName,
          assignedCareAgent: supportConfig.agentName,
          assignedCareEmail: supportConfig.agentEmail,
          receiptNote: hasAttachedProof
            ? `Payment copy (${resolvedProofFileName}) acknowledged. Your membership tier package (${targetTier.name}) is Pending & Under Review awaiting payment clearance from the Account Department.`
            : `Payment initiated for ${targetTier.name}. Please attach a copy of your payment slip for Account Department clearance review.`,
          wireProof: wireProof,
        },
      }));

      // Add system notice message in client messaging vault
      const pendingNoticeMsg: BrokerMessage = {
        id: `msg-${Date.now()}`,
        senderRole: 'SYSTEM',
        senderName: 'Sterling Account Department',
        text: hasAttachedProof
          ? `Payment copy (${resolvedProofFileName}) acknowledged for ${targetTier.name} ($${targetTier.price.toLocaleString()}). Your membership tier package is now Pending & Under Review awaiting payment clearance from the Account Department.`
          : `Payment request ${generatedRequestId} received for ${targetTier.name} ($${targetTier.price.toLocaleString()} via ${paymentMethod}). Please attach a copy of your payment slip for payment clearance review by the Account Department.`,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
        isEncrypted: true,
      };
      setMessages((prev) => [...prev, pendingNoticeMsg]);

      phpApi.processCheckout({
        userId: currentUser.id,
        userName: effectiveName || currentUser.name,
        tierId: targetTier.id,
        tierName: targetTier.name,
        amount: targetTier.price,
        paymentMethod,
        billingAddress: effectiveAddress,
        cardLast4: effectiveCardLast4,
        cryptoDetails,
        wireProof,
        proofAttachmentName: resolvedProofFileName,
      }).catch(() => {});

      sendAutomatedEmail({
        eventType: 'TIER_PAYMENT_SUBMITTED',
        recipientEmail: currentUser.email,
        recipientName: effectiveName,
        variables: {
          requestId: generatedRequestId,
          tierName: targetTier.name,
          amount: `$${targetTier.price.toLocaleString()}`,
          paymentMethod,
          careAgent: supportConfig.agentName,
          careEmail: supportConfig.agentEmail,
          careSecondaryEmail: getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', siteBranding.domainName),
        },
        relatedEntityId: generatedRequestId,
      }).catch(() => {});

      if (supportConfig.agentEmail && supportConfig.agentEmail.toLowerCase() !== currentUser.email.toLowerCase()) {
        sendAutomatedEmail({
          eventType: 'TIER_PAYMENT_SUBMITTED',
          recipientEmail: supportConfig.agentEmail,
          recipientName: supportConfig.agentName || 'Customer Care Desk',
          variables: {
            requestId: generatedRequestId,
            tierName: `${targetTier.name} (Client: ${effectiveName})`,
            amount: `$${targetTier.price.toLocaleString()}`,
            paymentMethod,
            careAgent: supportConfig.agentName,
            careEmail: supportConfig.agentEmail,
            careSecondaryEmail: getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', siteBranding.domainName),
          },
          relatedEntityId: generatedRequestId,
        }).catch(() => {});
      }

      const secondaryCare = getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', siteBranding.domainName).trim();
      if (
        secondaryCare &&
        secondaryCare.toLowerCase() !== (supportConfig.agentEmail || '').toLowerCase() &&
        secondaryCare.toLowerCase() !== currentUser.email.toLowerCase()
      ) {
        sendAutomatedEmail({
          eventType: 'TIER_PAYMENT_SUBMITTED',
          recipientEmail: secondaryCare,
          recipientName: supportConfig.agentName || 'Customer Care Desk',
          variables: {
            requestId: generatedRequestId,
            tierName: `${targetTier.name} (Client: ${effectiveName})`,
            amount: `$${targetTier.price.toLocaleString()}`,
            paymentMethod,
            careAgent: supportConfig.agentName,
            careEmail: supportConfig.agentEmail,
            careSecondaryEmail: secondaryCare,
          },
          relatedEntityId: generatedRequestId,
        }).catch(() => {});
      }

      if (hasAttachedProof) {
        triggerToast(
          'Payment Copy Acknowledged',
          `Your payment copy (${resolvedProofFileName}) is acknowledged. Your membership tier package is Pending & Under Review awaiting payment clearance from the Account Department.`,
          'success'
        );
      } else {
        triggerToast(
          'Awaiting Proof of Payment',
          `Request ${generatedRequestId} logged. Please attach a copy of your payment slip for Account Department payment clearance.`,
          'warning'
        );
      }
    }
  };

  const approveMembershipUpgrade = async (
    subscriberId: string,
    approvedByAgentName?: string,
    internalNote?: string
  ): Promise<DbActionResult> => {
    const subscriber = subscribers.find((s) => s.id === subscriberId);
    if (!subscriber) {
      return { success: false, syncedToDb: false, message: 'Subscriber not found.' };
    }

    const targetTierId = subscriber.requestedTierId || subscriber.membershipTierId;
    if (!targetTierId) {
      triggerToast('No Tier Selected', 'This member has not selected a membership tier package yet.', 'warning');
      return { success: false, syncedToDb: false, message: 'No tier selected on record.' };
    }
    const targetTier = tiers.find((t) => t.id === targetTierId);
    if (!targetTier) {
      return { success: false, syncedToDb: false, message: 'Selected membership tier definition not found.' };
    }
    const verifyingAgent = approvedByAgentName || authenticatedAdmin?.name || supportConfig.agentName;
    const now = new Date();
    const resolvedCycle = resolveMembershipCycle(undefined, targetTier.period);
    const nextRenewalDate = calculateRenewalDateFromCycle(now, resolvedCycle);
    const shortTermStart = formatShortDate(now);
    const shortRenewal = formatShortDate(nextRenewalDate);
    const longRenewal = formatLongDate(nextRenewalDate);
    const longTermStart = formatLongDate(now);

    const verifiedAtStr = `${shortTermStart} at ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

    setSubscribers((prev) => {
      const next = prev.map((s) => {
        if (s.id !== subscriberId) return s;
        return {
          ...s,
          membershipTierId: targetTier.id,
          membershipTierName: targetTier.name,
          requestedTierId: undefined,
          requestedTierName: undefined,
          paymentStatus: 'ACTIVE' as const,
          approvalStatus: 'APPROVED' as const,
          receiptVerified: true,
          verifiedByAgent: verifyingAgent,
          verifiedAt: verifiedAtStr,
          paymentReceiptNote:
            internalNote ||
            `Payment receipt verified and cleared by Account Department (${verifyingAgent}). Membership tier officially approved.`,
          rejectionReason: undefined,
          lastRenewalDate: shortTermStart,
          nextBillingDate: shortRenewal,
        };
      });
      broadcastSync({ subscribers: next });
      return next;
    });

    if (subscriber.userId === currentUser.id || subscriber.email.toLowerCase() === currentUser.email.toLowerCase()) {
      setCurrentUser((prev) => ({
        ...prev,
        membershipTierId: targetTier.id,
        membershipStatus: 'ACTIVE',
        membershipCycle: resolvedCycle,
        membershipTermStart: longTermStart,
        renewalDate: longRenewal,
        membershipDateUpdatedAt: new Date().toISOString(),
        pendingUpgrade: null,
      }));
    }

    setTransactions((prev) =>
      prev.map((tx) => {
        if (
          tx.invoiceNumber === subscriber.transactionId ||
          tx.txHash === subscriber.transactionId ||
          (tx.userId === subscriber.userId && tx.tierId === targetTier.id)
        ) {
          return { ...tx, status: 'COMPLETED' };
        }
        return tx;
      })
    );

    const approvalMsg: BrokerMessage = {
      id: `msg-${Date.now()}`,
      senderRole: 'SYSTEM',
      senderName: 'Customer Care & Underwriting Desk',
      text: `Official Notice: Payment receipt for ${targetTier.name} has been verified and confirmed by Customer Care Specialist ${verifyingAgent}. Your account has been officially approved and upgraded! Borrowing ceiling elevated to $${targetTier.maxLoanLimit.toLocaleString()}.`,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      isEncrypted: true,
    };
    setMessages((prev) => [...prev, approvalMsg]);

    const res = await phpApi.approveUpgrade(
      subscriberId,
      verifyingAgent,
      internalNote || 'Payment approved and verified',
      adminAuthToken
    );

    sendAutomatedEmail({
      eventType: 'TIER_UPGRADE_APPROVED',
      recipientEmail: subscriber.email,
      recipientName: subscriber.name,
      variables: {
        tierName: targetTier.name,
        requestId: subscriber.requestId || subscriber.id,
        agentName: verifyingAgent,
      },
      relatedEntityId: subscriber.id,
    }).catch(() => {});

    return confirmDbWrite(
      res,
      'Upgrade Approved',
      `Membership for ${subscriber.name} upgraded to ${targetTier.name} in cPanel MySQL.`,
      `Membership for ${subscriber.name} upgraded to ${targetTier.name} locally (preview mode).`
    );
  };

  const rejectMembershipUpgrade = async (
    subscriberId: string,
    rejectionReason: string,
    rejectedByAgentName?: string
  ): Promise<DbActionResult> => {
    const subscriber = subscribers.find((s) => s.id === subscriberId);
    if (!subscriber) {
      return { success: false, syncedToDb: false, message: 'Subscriber not found.' };
    }

    const verifyingAgent = rejectedByAgentName || authenticatedAdmin?.name || supportConfig.agentName;
    const now = new Date();
    const verifiedAtStr = now.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    setSubscribers((prev) => {
      const next = prev.map((s) => {
        if (s.id !== subscriberId) return s;
        return {
          ...s,
          paymentStatus: 'PAST_DUE' as const,
          approvalStatus: 'REJECTED' as const,
          receiptVerified: false,
          verifiedByAgent: verifyingAgent,
          verifiedAt: verifiedAtStr,
          rejectionReason: rejectionReason || 'Payment verification unsuccessful.',
          paymentReceiptNote: rejectionReason || 'Payment receipt verification failed or was rejected by the Account Department.',
        };
      });
      broadcastSync({ subscribers: next });
      return next;
    });

    if (subscriber.userId === currentUser.id || subscriber.email.toLowerCase() === currentUser.email.toLowerCase()) {
      setCurrentUser((prev) => ({
        ...prev,
        pendingUpgrade: prev.pendingUpgrade
          ? {
              ...prev.pendingUpgrade,
              status: 'REJECTED',
              receiptNote: rejectionReason,
              rejectionReason,
              reviewedByAgent: verifyingAgent,
              reviewedAt: verifiedAtStr,
            }
          : null,
      }));
    }

    setTransactions((prev) =>
      prev.map((tx) => {
        if (tx.invoiceNumber === subscriber.transactionId || tx.userId === subscriber.userId) {
          return { ...tx, status: 'FAILED' };
        }
        return tx;
      })
    );

    const rejectMsg: BrokerMessage = {
      id: `msg-${Date.now()}`,
      senderRole: 'SYSTEM',
      senderName: 'Customer Care Desk',
      text: `Notice: Payment receipt verification for your requested tier package was flagged by ${verifyingAgent}: "${rejectionReason}". Please review payment details with customer care at ${supportConfig.agentEmail} or ${getDomainEmail(supportConfig.agentSecondaryEmail, 'jeffery', siteBranding.domainName)}.`,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      isEncrypted: true,
    };
    setMessages((prev) => [...prev, rejectMsg]);

    const res = await phpApi.rejectUpgrade(
      subscriberId,
      verifyingAgent,
      rejectionReason || 'Payment verification unsuccessful.',
      adminAuthToken
    );

    sendAutomatedEmail({
      eventType: 'TIER_UPGRADE_REJECTED',
      recipientEmail: subscriber.email,
      recipientName: subscriber.name,
      variables: {
        tierName: subscriber.requestedTierName || subscriber.membershipTierName,
        requestId: subscriber.requestId || subscriber.id,
        reason: rejectionReason || 'Payment verification unsuccessful.',
      },
      relatedEntityId: subscriber.id,
    }).catch(() => {});

    return confirmDbWrite(
      res,
      'Payment Request Declined',
      `Rejection for ${subscriber.name} recorded in cPanel MySQL.`,
      `Payment request for ${subscriber.name} marked as Declined locally (preview mode).`
    );
  };

  const setMembershipApprovalStatus = async (
    subscriberId: string,
    status: 'PENDING' | 'APPROVED' | 'REJECTED',
    internalNote?: string,
    agentName?: string
  ): Promise<DbActionResult> => {
    if (status === 'APPROVED') {
      return approveMembershipUpgrade(subscriberId, agentName, internalNote);
    }
    if (status === 'REJECTED') {
      return rejectMembershipUpgrade(subscriberId, internalNote || 'Payment receipt verification failed.', agentName);
    }
    const subscriber = subscribers.find((s) => s.id === subscriberId);
    if (!subscriber) {
      return { success: false, syncedToDb: false, message: 'Subscriber not found.' };
    }
    setSubscribers((prev) => {
      const next = prev.map((s) =>
        s.id === subscriberId
          ? {
              ...s,
              paymentStatus: 'PENDING' as const,
              approvalStatus: 'AWAITING_PAYMENT_VERIFICATION' as const,
              receiptVerified: false,
              paymentReceiptNote: internalNote || 'Status set to pending verification awaiting Account Department clearance.',
              rejectionReason: undefined,
            }
          : s
      );
      broadcastSync({ subscribers: next });
      return next;
    });
    if (subscriber.userId === currentUser.id || subscriber.email.toLowerCase() === currentUser.email.toLowerCase()) {
      setCurrentUser((prev) => ({
        ...prev,
        pendingUpgrade: prev.pendingUpgrade
          ? {
              ...prev.pendingUpgrade,
              status: 'PENDING_VERIFICATION',
              receiptNote: internalNote || 'Verification in progress.',
              rejectionReason: undefined,
            }
          : null,
      }));
    }
    const res = await phpApi.updateSubscriberStatus(
      { subscriberId, status: 'PENDING', approvalStatus: 'AWAITING_PAYMENT_VERIFICATION' },
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'Status Reset to Pending',
      `Request for ${subscriber.name} reset to Pending in cPanel MySQL.`,
      `Request for ${subscriber.name} returned to Pending locally (preview mode).`
    );
  };

  const resubmitClientProof = (proofFileName: string = 'Payment_Receipt_Proof_Updated.pdf', userNote?: string) => {
    const ackNote =
      userNote && userNote.trim().length > 0
        ? `${userNote.trim()} — Payment copy (${proofFileName}) acknowledged. Membership tier package placed on Pending & Under Review awaiting payment clearance from the Account Department.`
        : `Payment copy (${proofFileName}) acknowledged. Your membership tier package is Pending & Under Review awaiting payment clearance from the Account Department.`;
    const now = new Date();
    const dateFormatted = `${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const targetSubId = currentUser.pendingUpgrade?.id || currentUser.pendingUpgrade?.requestId || `sub-${currentUser.id}`;

    setCurrentUser((prev) => {
      if (!prev.pendingUpgrade) return prev;
      return {
        ...prev,
        membershipStatus: prev.membershipTierId ? prev.membershipStatus : 'PENDING_REVIEW',
        pendingUpgrade: {
          ...prev.pendingUpgrade,
          status: 'PENDING_VERIFICATION',
          proofStatus: 'RECEIPT_ATTACHED',
          proofAttachmentName: proofFileName,
          receiptNote: ackNote,
          requestedAt: dateFormatted,
          rejectionReason: undefined,
        },
      };
    });

    setSubscribers((prev) => {
      const next = prev.map((s) => {
        if (s.userId === currentUser.id || s.email.toLowerCase() === currentUser.email.toLowerCase()) {
          return {
            ...s,
            paymentStatus: 'PENDING' as const,
            approvalStatus: 'AWAITING_PAYMENT_VERIFICATION' as const,
            proofStatus: 'RECEIPT_ATTACHED' as const,
            proofAttachmentName: proofFileName,
            paymentReceiptNote: ackNote,
            rejectionReason: undefined,
            receiptVerified: false,
          };
        }
        return s;
      });
      broadcastSync({ subscribers: next });
      return next;
    });

    phpApi
      .resubmitProof(
        {
          subscriberId: targetSubId,
          userId: currentUser.id,
          email: currentUser.email,
          fileName: proofFileName,
          note: ackNote,
        },
        clientAuthToken
      )
      .catch(() => {});

    triggerToast(
      'Payment Copy Acknowledged',
      `Your payment copy (${proofFileName}) has been received. Your membership tier package is Pending & Under Review awaiting payment clearance from the Account Department.`,
      'success'
    );
  };

  const assignCareAgentToSubscriber = async (
    subscriberId: string,
    agentName: string,
    agentEmail?: string
  ): Promise<DbActionResult> => {
    const resolvedEmail = agentEmail || supportConfig.agentEmail;
    setSubscribers((prev) =>
      prev.map((s) =>
        s.id === subscriberId
          ? {
              ...s,
              assignedCareAgent: agentName,
              assignedCareEmail: resolvedEmail,
            }
          : s
      )
    );
    const res = await phpApi.assignCareAgent(
      { subscriberId, agentName, agentEmail: resolvedEmail },
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'Customer Care Agent Assigned',
      `${agentName} assigned and saved to cPanel MySQL.`,
      `${agentName} assigned locally (preview mode).`
    );
  };

  const updateUserMembershipDate = (params: {
    renewalDateIso?: string;
    termStartIso?: string;
    cycle?: MembershipCyclePeriod;
  }) => {
    if (!isClientAuthenticated || !currentUser.email) return;

    const activeTierObj = currentUser.membershipTierId
      ? tiers.find((t) => t.id === currentUser.membershipTierId) || null
      : null;

    const resolvedCycle = resolveMembershipCycle(
      params.cycle ?? currentUser.membershipCycle,
      activeTierObj?.period
    );

    const effectiveTermStartDate = params.termStartIso
      ? parseFlexibleDate(params.termStartIso)
      : parseFlexibleDate(currentUser.membershipTermStart || currentUser.memberSince || new Date());

    const effectiveRenewalDate = params.renewalDateIso
      ? parseFlexibleDate(params.renewalDateIso)
      : calculateRenewalDateFromCycle(effectiveTermStartDate, resolvedCycle);

    const longTermStart = formatLongDate(effectiveTermStartDate);
    const longRenewal = formatLongDate(effectiveRenewalDate);
    const shortTermStart = formatShortDate(effectiveTermStartDate);
    const shortRenewal = formatShortDate(effectiveRenewalDate);
    const nowIso = new Date().toISOString();

    const updatedStatus: UserProfile['membershipStatus'] =
      currentUser.membershipStatus === 'ACTIVE' || currentUser.membershipStatus === 'RENEWAL_DUE' || currentUser.membershipStatus === 'EXPIRED'
        ? effectiveRenewalDate < parseFlexibleDate(new Date())
          ? 'RENEWAL_DUE'
          : 'ACTIVE'
        : currentUser.membershipStatus;

    setCurrentUser((prev) => ({
      ...prev,
      membershipCycle: resolvedCycle,
      membershipTermStart: longTermStart,
      renewalDate: longRenewal,
      membershipDateUpdatedAt: nowIso,
      membershipStatus: updatedStatus,
    }));

    setSubscribers((prev) =>
      prev.map((s) => {
        if (s.userId === currentUser.id || s.email.toLowerCase() === currentUser.email.toLowerCase()) {
          return {
            ...s,
            lastRenewalDate: shortTermStart,
            nextBillingDate: shortRenewal,
          };
        }
        return s;
      })
    );

    phpApi
      .updateMembershipDates(
        {
          renewalDate: toIsoDateString(effectiveRenewalDate),
          termStart: toIsoDateString(effectiveTermStartDate),
        },
        clientAuthToken
      )
      .catch(() => {});

    triggerToast(
      'Membership Date Updated',
      `Your membership renewal schedule has been updated to ${longRenewal} (${resolvedCycle === 'quarter' ? 'Quarterly' : resolvedCycle === 'month' ? 'Monthly' : 'Annual'}).`,
      'success'
    );
  };

  const submitLoan = (
    loanData: Omit<LoanApplication, 'id' | 'applicationNumber' | 'status' | 'submittedAt' | 'lastUpdated' | 'tierAtSubmission'>
  ) => {
    const nowDate = getSyncedNow();
    const appId = `app-${Date.now().toString().slice(-4)}`;
    const appNumber = `SWB-${nowDate.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = formatTimestampYMDHM(nowDate);

    const effectiveTierAtSubmission = currentUser.membershipTierId || 'unassigned';
    const activeTierObj =
      tiers.find((t) => t.id === effectiveTierAtSubmission) || tiers[0];
    const computedSchedule = calculateTierLoanSchedule({
      tier: activeTierObj,
      loanAmount: loanData.requestedAmount,
      termMonths: loanData.termMonths,
      applicationDate: new Date(),
      baselineTier: tiers.find((t) => t.id === 'silver') || tiers[0],
    });

    const newApp: LoanApplication = {
      ...loanData,
      id: appId,
      applicationNumber: appNumber,
      status: 'PENDING',
      submittedAt: now,
      lastUpdated: now,
      tierAtSubmission: effectiveTierAtSubmission,
      estimatedApprovalDate: loanData.estimatedApprovalDate || computedSchedule.underwritingApprovalDateFormatted,
      estimatedDisbursementDate: loanData.estimatedDisbursementDate || computedSchedule.disbursementDateFormatted,
      firstPaymentDate: loanData.firstPaymentDate || computedSchedule.firstPaymentDateFormatted,
      maturityDate: loanData.maturityDate || computedSchedule.maturityDateFormatted,
      effectiveApr: loanData.effectiveApr ?? computedSchedule.effectiveApr,
      underwriterNotes: [
        `Application received via Client Portal. Active tier: ${effectiveTierAtSubmission.toUpperCase()} (Est. Disbursement: ${loanData.estimatedDisbursementDate || computedSchedule.disbursementDateFormatted}).`,
        `Requested capital: $${loanData.requestedAmount.toLocaleString()} over ${loanData.termMonths} months (Maturity: ${loanData.maturityDate || computedSchedule.maturityDateFormatted}).`,
      ],
      assignedBroker: currentUser.assignedBroker || 'Julian Sterling (Principal Broker)',
    };

    setApplications((prev) => [newApp, ...prev]);

    phpApi.submitLoan({
      userId: currentUser.id,
      applicantName: currentUser.name,
      applicantEmail: currentUser.email,
      applicantPhone: currentUser.phone,
      instrumentId: loanData.instrumentId,
      instrumentTitle: loanData.instrumentTitle,
      requestedAmount: loanData.requestedAmount,
      termMonths: loanData.termMonths,
      purpose: loanData.purpose,
      annualIncome: loanData.annualIncome,
      creditScore: loanData.creditScore,
      tierAtSubmission: effectiveTierAtSubmission,
    }).catch(() => {});

    // Send chat ping
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}`,
        senderRole: 'BROKER',
        senderName: currentUser.assignedBroker,
        text: `Hello ${currentUser.name.split(' ')[0]}, I received your new application ${appNumber} for $${loanData.requestedAmount.toLocaleString()} (${loanData.instrumentTitle}). Our desk is already reviewing your financial schedule.`,
        timestamp: now,
        isEncrypted: true,
      },
    ]);

    sendAutomatedEmail({
      eventType: 'LOAN_APPLICATION_SUBMITTED',
      recipientEmail: currentUser.email,
      recipientName: currentUser.name,
      variables: {
        applicationNumber: appNumber,
        instrumentTitle: loanData.instrumentTitle,
        requestedAmount: `$${loanData.requestedAmount.toLocaleString()}`,
      },
      relatedEntityId: appNumber,
    }).catch(() => {});

    return appNumber;
  };

  const updateApplicationStatus = async (
    appId: string,
    status: ApplicationStatus,
    partnerBank?: string,
    underwriterNote?: string
  ): Promise<DbActionResult> => {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const targetApp = applications.find((a) => a.id === appId);
    setApplications((prev) =>
      prev.map((app) => {
        if (app.id !== appId) return app;
        const notes = [...(app.underwriterNotes || [])];
        if (underwriterNote) {
          notes.push(`[${now}] ${underwriterNote}`);
        }
        return {
          ...app,
          status,
          partnerBank: partnerBank || app.partnerBank,
          partnerSubmissionDate: status === 'PARTNER_SUBMITTED' ? now : app.partnerSubmissionDate,
          underwriterNotes: notes,
          lastUpdated: now,
        };
      })
    );

    const res = await phpApi.updateLoanStatus(
      {
        applicationId: appId,
        status,
        partnerBank,
        note: underwriterNote,
      },
      adminAuthToken
    );

    if (targetApp?.applicantEmail) {
      sendAutomatedEmail({
        eventType: 'LOAN_STATUS_UPDATED',
        recipientEmail: targetApp.applicantEmail,
        recipientName: targetApp.applicantName || 'Applicant',
        variables: {
          applicationNumber: targetApp.applicationNumber,
          status,
          partnerBank: partnerBank || targetApp.partnerBank || 'Syndicate Lending Desk',
          note: underwriterNote || `Your credit facility application moved to ${status}.`,
        },
        relatedEntityId: targetApp.applicationNumber,
      }).catch(() => {});
    }

    return confirmDbWrite(
      res,
      'Loan Pipeline Updated',
      `Application moved to ${status} and saved to cPanel MySQL.`,
      `Application moved to ${status} locally (preview mode).`
    );
  };

  const verifyDocument = async (
    docId: string,
    approved: boolean,
    note: string
  ): Promise<DbActionResult> => {
    const activeAdmin =
      authenticatedAdmin ||
      ADMIN_PROFILES.find((a) => a.role === activeAdminRole) ||
      ADMIN_PROFILES[2];
    const officerLabel = `${activeAdmin.title} (${activeAdmin.name})`;
    const targetDoc = documents.find((d) => d.id === docId);

    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.id !== docId) return doc;
        return {
          ...doc,
          status: approved ? 'VERIFIED' : 'ACTION_REQUIRED',
          verificationNotes: note,
          verifiedBy: officerLabel,
        };
      })
    );

    const res = await phpApi.verifyDocument(
      {
        documentId: docId,
        decision: approved ? 'APPROVED' : 'REJECTED',
        notes: note,
        officer: officerLabel,
      },
      adminAuthToken
    );

    if (targetDoc) {
      const matchedSub = subscribers.find((s) => s.userId === targetDoc.userId);
      const targetEmail =
        targetDoc.userId === currentUser.id
          ? currentUser.email
          : matchedSub?.email || currentUser.email;
      const targetName =
        targetDoc.userId === currentUser.id
          ? currentUser.name
          : matchedSub?.name || 'Member';
      if (targetEmail) {
        sendAutomatedEmail({
          eventType: approved ? 'KYC_APPROVED' : 'KYC_REJECTED',
          recipientEmail: targetEmail,
          recipientName: targetName,
          variables: {
            registrationId: targetDoc.title,
            tierName: matchedSub?.membershipTierName || 'Verified Member',
            reviewedBy: activeAdmin.name,
            reason: note || 'Document requires clearer scan or updated filing.',
          },
          relatedEntityId: targetDoc.id,
        }).catch(() => {});
      }
    }

    return confirmDbWrite(
      res,
      approved ? 'KYC Document Verified' : 'KYC Revision Requested',
      `Document review (${approved ? 'VERIFIED' : 'ACTION_REQUIRED'}) saved to cPanel MySQL.`,
      `Document review saved locally (preview mode).`
    );
  };

  const uploadDocument = (docData: Omit<VaultDocument, 'id' | 'uploadDate' | 'status' | 'encryptionHash'>) => {
    const randomHash = `SHA256:${Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`;
    const newDoc: VaultDocument = {
      ...docData,
      id: `doc-${Date.now().toString().slice(-4)}`,
      uploadDate: formatTimestampYMDHM(),
      status: 'PENDING_REVIEW',
      encryptionHash: randomHash,
    };
    setDocuments((prev) => [newDoc, ...prev]);
  };

  const sendMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const nowTs = Date.now();
    const now = formatTimestampYMDHM();
    const sessionVersion = chatSessionVersionRef.current;

    const replyPlan = generateMarkBotReply({
      text: trimmed,
      currentQuestionCount: chatQuestionCount,
      maxQuestions: MAX_CHAT_QUESTIONS,
      identity: chatUserIdentity,
      currentUser,
      tiers,
      instruments,
      applications,
      documents,
      supportConfig,
      domainName: siteBranding.domainName,
      companyName: siteBranding.siteName || DEFAULT_SITE_BRANDING.siteName,
    });

    const senderDisplayName = replyPlan.updatedIdentity.name || currentUser.name || 'Member';
    const userMsg: BrokerMessage = {
      id: `msg-u-${nowTs}`,
      senderRole: 'CLIENT',
      senderName: senderDisplayName,
      text: trimmed,
      timestamp: now,
      isEncrypted: true,
    };

    setMessages((prev) => [...prev, userMsg]);
    persistChatActivity(nowTs);
    setChatSecondsRemaining(Math.ceil(CHAT_INACTIVITY_TIMEOUT_MS / 1000));

    // Persist extracted user identity (name / membership email)
    if (
      replyPlan.updatedIdentity.name !== chatUserIdentity.name ||
      replyPlan.updatedIdentity.email !== chatUserIdentity.email
    ) {
      setChatUserIdentity(replyPlan.updatedIdentity);
      try {
        localStorage.setItem(`${STORAGE_KEY}_chat_identity`, JSON.stringify(replyPlan.updatedIdentity));
      } catch {
        // ignore
      }
    }

    if (replyPlan.newQuestionCount !== chatQuestionCount) {
      setChatQuestionCount(replyPlan.newQuestionCount);
      try {
        localStorage.setItem(`${STORAGE_KEY}_chat_qcount`, String(replyPlan.newQuestionCount));
      } catch {
        // ignore
      }
    }

    phpApi
      .sendChatMessage(currentUser.id, trimmed, {
        senderName: senderDisplayName,
        senderEmail: replyPlan.updatedIdentity.email || currentUser.email,
        companyName: siteBranding.siteName || DEFAULT_SITE_BRANDING.siteName,
        questionCount: replyPlan.newQuestionCount,
      })
      .catch(() => {});

    // Mark robot support responds after 650ms (guarded against reset/timeout)
    setTimeout(() => {
      if (chatSessionVersionRef.current !== sessionVersion) return;

      const replyTs = Date.now();
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-mark-${replyTs}`,
          senderRole: 'BROKER',
          senderName: MARK_BOT_NAME,
          text: replyPlan.reply,
          timestamp: formatTimestampYMDHM(),
          isEncrypted: true,
        },
      ]);
      // Start fresh 4-minute reply countdown from Mark's message
      persistChatActivity(replyTs);
      setChatSecondsRemaining(Math.ceil(CHAT_INACTIVITY_TIMEOUT_MS / 1000));
    }, 650);
  };

  const updateTierCMS = async (updatedTier: MembershipTier): Promise<DbActionResult> => {
    setTiers((prev) =>
      normalizeTierList(prev.map((t) => (t.id === updatedTier.id ? updatedTier : t)))
    );
    const res = await phpApi.saveTier(updatedTier as unknown as Record<string, unknown>, adminAuthToken);
    if (res.success && res.data?.tier) {
      const savedTier = normalizeTierList([res.data.tier])[0];
      if (savedTier) {
        setTiers((prev) =>
          normalizeTierList(prev.map((t) => (t.id === savedTier.id ? savedTier : t)))
        );
      }
    }
    return confirmDbWrite(
      res,
      'Membership Tier Updated',
      `Updated privileges and terms for ${updatedTier.name} in cPanel MySQL.`,
      `Updated privileges and terms for ${updatedTier.name} locally (preview mode).`
    );
  };

  const createTierCMS = async (newTier: MembershipTier): Promise<DbActionResult> => {
    setTiers((prev) => normalizeTierList([...prev, newTier]));
    const res = await phpApi.saveTier(newTier as unknown as Record<string, unknown>, adminAuthToken);
    if (res.success && res.data?.tier) {
      const savedTier = normalizeTierList([res.data.tier])[0];
      if (savedTier) {
        setTiers((prev) =>
          normalizeTierList(prev.map((t) => (t.id === savedTier.id ? savedTier : t)))
        );
      }
    }
    return confirmDbWrite(
      res,
      'Membership Tier Created',
      `Saved new package ${newTier.name} to cPanel MySQL.`,
      `Added new tier package ${newTier.name} locally (preview mode).`
    );
  };

  const deleteTierCMS = async (tierId: string): Promise<DbActionResult> => {
    if (tiers.length <= 1) {
      triggerToast('Cannot Delete', 'At least one membership tier must remain active in the system.', 'error');
      return { success: false, syncedToDb: false, message: 'At least one membership tier must remain active.' };
    }
    setTiers((prev) => prev.filter((t) => t.id !== tierId));
    const res = await phpApi.deleteTier(tierId, adminAuthToken);
    return confirmDbWrite(
      res,
      'Tier Package Deleted',
      'Membership tier permanently removed from cPanel MySQL.',
      'Membership tier removed from local catalog (preview mode).'
    );
  };

  const deletePendingUpgrade = async (id: string): Promise<DbActionResult> => {
    setSubscribers((prev) => prev.filter((s) => s.id !== id && s.requestId !== id));
    if (currentUser.pendingUpgrade && (currentUser.pendingUpgrade.id === id || currentUser.pendingUpgrade.requestId === id)) {
      setCurrentUser((prev) => ({ ...prev, pendingUpgrade: null }));
    }
    const res = await phpApi.deletePendingUpgrade(id, adminAuthToken);
    return confirmDbWrite(
      res,
      'Upgrade Request Deleted',
      'Pending tier upgrade request deleted from cPanel MySQL.',
      'Pending tier upgrade request removed locally (preview mode).'
    );
  };

  const cascadeDeleteUserProfile = async (params: {
    registrationId?: string;
    subscriberId?: string;
    userId?: string;
    email?: string;
  }): Promise<DbActionResult> => {
    const cleanEmail = (params.email || '').trim().toLowerCase();
    const cleanUserId = (params.userId || '').trim();

    if (params.registrationId) {
      delete pendingRegPasswordsRef.current[params.registrationId];
    }

    setRegistrationApplications((prev) =>
      prev.filter(
        (a) =>
          a.id !== params.registrationId &&
          !(cleanUserId !== '' && a.userId === cleanUserId) &&
          !(cleanEmail !== '' && a.email.toLowerCase() === cleanEmail)
      )
    );
    setSubscribers((prev) =>
      prev.filter(
        (s) =>
          s.id !== params.subscriberId &&
          !(cleanUserId !== '' && s.userId === cleanUserId) &&
          !(cleanEmail !== '' && s.email.toLowerCase() === cleanEmail)
      )
    );
    if (cleanUserId !== '') {
      setDocuments((prev) => prev.filter((d) => d.userId !== cleanUserId));
      setTransactions((prev) => prev.filter((t) => t.userId !== cleanUserId));
    }
    setApplications((prev) =>
      prev.filter(
        (app) =>
          !(cleanUserId !== '' && app.userId === cleanUserId) &&
          !(cleanEmail !== '' && app.applicantEmail.toLowerCase() === cleanEmail)
      )
    );

    revokeDeletedClientSession(
      cleanEmail,
      cleanUserId,
      'Your membership registration and KYC profile were deleted from the Admin Panel. Please create a new membership account to regain access.'
    );

    const res = await phpApi.deleteUserProfile(
      {
        registrationId: params.registrationId,
        subscriberId: params.subscriberId,
        userId: cleanUserId || undefined,
        email: cleanEmail || undefined,
      },
      adminAuthToken
    );

    return confirmDbWrite(
      res,
      'User Profile Deleted',
      'User profile and linked records permanently deleted from cPanel MySQL.',
      'User profile removed locally (preview mode).'
    );
  };

  const deleteRegistrationApplication = async (id: string): Promise<DbActionResult> => {
    const targetApp = registrationApplications.find((a) => a.id === id);
    const linkedSub = targetApp
      ? subscribers.find(
          (s) => s.userId === targetApp.userId || s.email.toLowerCase() === targetApp.email.toLowerCase()
        )
      : undefined;

    return cascadeDeleteUserProfile({
      registrationId: id,
      subscriberId: linkedSub?.id,
      userId: targetApp?.userId || linkedSub?.userId,
      email: targetApp?.email || linkedSub?.email,
    });
  };

  const deleteSubscriber = async (id: string): Promise<DbActionResult> => {
    const targetSub = subscribers.find((s) => s.id === id || s.userId === id);
    const linkedReg = targetSub
      ? registrationApplications.find(
          (a) => a.userId === targetSub.userId || a.email.toLowerCase() === targetSub.email.toLowerCase()
        )
      : undefined;

    return cascadeDeleteUserProfile({
      registrationId: linkedReg?.id,
      subscriberId: targetSub?.id || id,
      userId: targetSub?.userId || linkedReg?.userId,
      email: targetSub?.email || linkedReg?.email,
    });
  };

  const deleteTransaction = async (txId: string): Promise<DbActionResult> => {
    setTransactions((prev) => prev.filter((t) => t.id !== txId && t.invoiceNumber !== txId));
    const res = await phpApi.deleteTransaction(txId, adminAuthToken);
    return confirmDbWrite(
      res,
      'Transaction Deleted',
      'Transaction permanently deleted from cPanel MySQL.',
      'Transaction record deleted locally (preview mode).'
    );
  };

  const resetSupportConfig = async (): Promise<DbActionResult> => {
    setSupportConfig(DEFAULT_SUPPORT_CRYPTO_CONFIG);
    const res = await phpApi.saveSupportConfig(
      DEFAULT_SUPPORT_CRYPTO_CONFIG as unknown as Record<string, unknown>,
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'Settings Reset',
      'Default support agent and wire coordinates saved to cPanel MySQL.',
      'Support agent and wire coordinates reset locally (preview mode).'
    );
  };

  const refundTransaction = async (txId: string): Promise<DbActionResult> => {
    setTransactions((prev) =>
      prev.map((tx) => (tx.id === txId || tx.invoiceNumber === txId ? { ...tx, status: 'REFUNDED' } : tx))
    );
    const res = await phpApi.refundTransaction(txId, adminAuthToken);
    return confirmDbWrite(
      res,
      'Transaction Refunded',
      'Transaction marked REFUNDED in cPanel MySQL.',
      'Transaction marked REFUNDED locally (preview mode).'
    );
  };

  const resetAllData = () => {
    localStorage.removeItem(`${STORAGE_KEY}_tiers`);
    localStorage.removeItem(`${STORAGE_KEY}_apps`);
    localStorage.removeItem(`${STORAGE_KEY}_docs`);
    localStorage.removeItem(`${STORAGE_KEY}_txs`);
    localStorage.removeItem(`${STORAGE_KEY}_msgs`);
    localStorage.removeItem(`${STORAGE_KEY}_user`);
    localStorage.removeItem(`${STORAGE_KEY}_subscribers`);
    localStorage.removeItem(`${STORAGE_KEY}_registrations`);
    localStorage.removeItem(`${STORAGE_KEY}_support_config`);
    localStorage.removeItem(`${STORAGE_KEY}_deleted_accounts`);
    localStorage.removeItem(`${STORAGE_KEY}_client_accounts`);

    setTiers(INITIAL_MEMBERSHIP_TIERS);
    setApplications(INITIAL_APPLICATIONS);
    setDocuments(INITIAL_DOCUMENTS);
    setTransactions(INITIAL_TRANSACTIONS);
    setMessages(createMarkWelcomeMessages(formatTimestampYMDHM(), siteBranding.siteName || DEFAULT_SITE_BRANDING.siteName, 'initial'));
    setChatQuestionCount(0);
    setChatUserIdentity({});
    persistChatActivity(null);
    setCurrentUser(CURRENT_CLIENT_USER);
    setSubscribers(INITIAL_SUBSCRIBERS);
    setRegistrationApplications(INITIAL_REGISTRATION_APPLICATIONS);
    setSupportConfig(DEFAULT_SUPPORT_CRYPTO_CONFIG);
    setDeletedAccounts([]);
    setRegisteredClientAccounts([
      {
        userId: CURRENT_CLIENT_USER.id,
        email: CURRENT_CLIENT_USER.email.toLowerCase(),
        name: CURRENT_CLIENT_USER.name,
        company: CURRENT_CLIENT_USER.company,
      },
    ]);
  };

  const updateSupportConfig = async (newConfig: SupportAndCryptoConfig): Promise<DbActionResult> => {
    setSupportConfig(newConfig);
    const res = await phpApi.saveSupportConfig(
      newConfig as unknown as Record<string, unknown>,
      adminAuthToken
    );
    return confirmDbWrite(
      res,
      'Support & Banking Coordinates Saved',
      'Support agents, payment rails, and regional desks saved permanently to cPanel MySQL.',
      'Support configuration saved locally (preview mode).'
    );
  };

  const refreshAdminStateFromServer = async (): Promise<boolean> => {
    if (!isAdminAuthenticated) return false;
    const activeToken = adminAuthTokenRef.current || adminAuthToken;
    try {
      const res = await phpApi.getAdminState(activeToken);
      if (res && res.success) {
        syncServerClockOffset(res.timestamp);
        setLastServerSyncAt(
          getSyncedNow().toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
        if (Array.isArray(res.subscribers)) {
          setSubscribers(res.subscribers as unknown as MembershipSubscriber[]);
        }
        if (Array.isArray(res.registrations)) {
          setRegistrationApplications(res.registrations as unknown as RegistrationApplication[]);
        }
        if (Array.isArray(res.applications)) {
          setApplications(res.applications as unknown as LoanApplication[]);
        }
        if (Array.isArray(res.documents)) {
          setDocuments(res.documents as unknown as VaultDocument[]);
        }
        if (Array.isArray(res.transactions)) {
          setTransactions(res.transactions as unknown as TransactionRecord[]);
        }
        if (Array.isArray(res.tiers) && res.tiers.length > 0) {
          setTiers(normalizeTierList(res.tiers));
        }
        return true;
      }
      // Only force logout when an actual server-issued token was rejected (avoids kicking out DB-offline root fallback sessions)
      if (activeToken && res && res.reachable && res.statusCode === 401) {
        adminAuthTokenRef.current = null;
        setIsAdminAuthenticated(false);
        setAuthenticatedAdmin(null);
        setAdminAuthToken(null);
        localStorage.removeItem(`${STORAGE_KEY}_admin_auth`);
        localStorage.removeItem(`${STORAGE_KEY}_admin_profile`);
        localStorage.removeItem(`${STORAGE_KEY}_admin_token`);
      }
    } catch {
      // ignore
    }
    return false;
  };

  // Verify admin server cookie/token session on mount when returning to /admin
  useEffect(() => {
    if (!isAdminAuthenticated) return;
    const initialToken = adminAuthTokenRef.current || adminAuthToken;
    if (!initialToken) return;
    let cancelled = false;
    phpApi
      .verifyAdminSession(initialToken)
      .then((res) => {
        if (cancelled || !res) return;
        if (res.authenticated === false) {
          adminAuthTokenRef.current = null;
          setIsAdminAuthenticated(false);
          setAuthenticatedAdmin(null);
          setAdminAuthToken(null);
          localStorage.removeItem(`${STORAGE_KEY}_admin_auth`);
          localStorage.removeItem(`${STORAGE_KEY}_admin_profile`);
          localStorage.removeItem(`${STORAGE_KEY}_admin_token`);
        } else if (res.authenticated && res.admin) {
          const srvAdmin = res.admin as Record<string, unknown>;
          setAuthenticatedAdmin({
            id: String(srvAdmin.id || 'adm-root-1'),
            name: String(srvAdmin.name || 'System Administrator'),
            email: String(srvAdmin.email || ''),
            role: (srvAdmin.role as AdminRole) || 'SUPER_ADMIN',
            title: String(srvAdmin.title || 'Executive Officer'),
            avatar: String(srvAdmin.avatar || 'SA'),
            permissions: Array.isArray(srvAdmin.permissions) ? (srvAdmin.permissions as string[]) : ['ALL'],
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Cross-device (laptop <-> phone) live MySQL hydration for public site content & tiers
  useEffect(() => {
    const fetchSiteState = async () => {
      try {
        const res = await phpApi.getSiteState();
        if (!res) return;
        syncServerClockOffset(res.timestamp);
        if (res.supportConfig && typeof res.supportConfig === 'object') {
          setSupportConfig((prev) => ({
            ...prev,
            ...(res.supportConfig as Partial<SupportAndCryptoConfig>),
          }));
        }
        if (res.homepageCMS && typeof res.homepageCMS === 'object') {
          setHomepageCMS((prev) => ({
            ...prev,
            ...(res.homepageCMS as Partial<HomepageCMSContent>),
          }));
        }
        if (res.siteBranding && typeof res.siteBranding === 'object') {
          const incomingBranding = res.siteBranding as Partial<SiteBranding>;
          setSiteBranding((prev) => ({
            ...prev,
            ...incomingBranding,
            domainName: incomingBranding.domainName
              ? normalizeDomain(incomingBranding.domainName)
              : normalizeDomain(prev.domainName),
          }));
        }
        if (Array.isArray(res.tiers) && res.tiers.length > 0) {
          setTiers(normalizeTierList(res.tiers));
        }
        if (Array.isArray(res.instruments) && res.instruments.length > 0) {
          setInstruments(res.instruments as unknown as FinancialInstrument[]);
        }
      } catch {
        // ignore
      }
    };

    fetchSiteState();
    const interval = setInterval(fetchSiteState, 8000);
    return () => clearInterval(interval);
  }, []);

  // Cross-device (laptop <-> phone) live MySQL hydration for authenticated Admin Panel records
  useEffect(() => {
    if (!isAdminAuthenticated) return;
    refreshAdminStateFromServer();
    const interval = setInterval(() => {
      refreshAdminStateFromServer();
    }, 8000);
    return () => clearInterval(interval);
  }, [isAdminAuthenticated, adminAuthToken, currentView]);

  const openLoanWizardWithInstrument = (instrumentId?: string, amount?: number) => {
    if (instrumentId) setPreselectedInstrumentId(instrumentId);
    if (amount) setPreselectedAmount(amount);
    if (isClientAuthenticated) {
      setCurrentView('PORTAL');
      setPortalTab('APPLY');
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // ignore
      }
    } else {
      triggerToast(
        'Membership Access Required',
        'Please sign in or complete membership registration to apply for this syndicated loan facility.',
        'info'
      );
      setShowLoginModal(true);
    }
  };

  return (
    <BrokerContext.Provider
      value={{
        currentView,
        setCurrentView: handleSetCurrentView,
        publicPage,
        setPublicPage,
        navigateToPublicPage,
        portalTab,
        setPortalTab,
        adminTab,
        setAdminTab,
        activeAdminRole,
        setActiveAdminRole,
        tiers,
        instruments,
        applications,
        documents,
        transactions,
        messages,
        currentUser,
        subscribers,
        registrationApplications,
        activeToast,
        dismissToast,
        systemToast,
        dismissSystemToast,
        triggerToast,
        isClientAuthenticated,
        setIsClientAuthenticated,
        clientLogin,
        clientRegister,
        completeRegistrationSignIn,
        socialLogin,
        clientLogout,
        restoreClientDashboard,
        requestMembershipTierSelection,
        pendingCheckoutPlanId,
        setPendingCheckoutPlanId,
        pendingBillingCycle,
        setPendingBillingCycle,
        selectedCheckoutTier,
        setSelectedCheckoutTier,
        handleSelectPlanFromHomepage,
        pendingTierTransition,
        setPendingTierTransition,
        confirmTierTransition,
        homepageCMS,
        updateHomepageCMS,
        resetHomepageCMSToDefaults,
        siteBranding,
        updateSiteBranding,
        removeSiteLogo,
        resetSiteBranding,
        showRegisterModal,
        setShowRegisterModal,
        showLoginModal,
        setShowLoginModal,
        registerPreselectedTierId,
        setRegisterPreselectedTierId,
        registerInitialStep,
        setRegisterInitialStep,
        openRegistrationWithTier,
        openRegistrationWithStep,
        submitRegistration,
        verifyRegistrationEmailOTP,
        resendRegistrationOTP,
        approveRegistration,
        rejectRegistration,
        upgradeTier,
        addSubscriber,
        updateSubscriberStatus,
        setMembershipApprovalStatus,
        approveMembershipUpgrade,
        rejectMembershipUpgrade,
        resubmitClientProof,
        assignCareAgentToSubscriber,
        updateUserMembershipDate,
        submitLoan,
        updateApplicationStatus,
        verifyDocument,
        uploadDocument,
        sendMessage,
        chatQuestionCount,
        chatMaxQuestions: MAX_CHAT_QUESTIONS,
        chatUserIdentity,
        chatSecondsRemaining,
        markChatSessionActive,
        resetChatQuestions,
        updateTierCMS,
        createTierCMS,
        deleteTierCMS,
        deletePendingUpgrade,
        deleteRegistrationApplication,
        deleteSubscriber,
        deleteTransaction,
        resetSupportConfig,
        refundTransaction,
        resetAllData,
        openLoanWizardWithInstrument,
        preselectedInstrumentId,
        preselectedAmount,
        supportConfig,
        updateSupportConfig,
        emailConfig,
        emailLogs,
        updateEmailConfig,
        resetEmailConfig,
        clearEmailLogs,
        syncEmailLogsFromServer,
        sendAutomatedEmail,
        sendTestEmail,
        isAdminAuthenticated,
        authenticatedAdmin,
        adminLogin,
        adminLoginError,
        adminLogout,
        refreshAdminStateFromServer,
        lastServerSyncAt,
        showAdminLoginModal,
        setShowAdminLoginModal,
      }}
    >
      {children}
    </BrokerContext.Provider>
  );
};

export const useBroker = () => {
  const context = useContext(BrokerContext);
  if (!context) {
    throw new Error('useBroker must be used within a BrokerProvider');
  }
  return context;
};
