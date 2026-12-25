/**
 * Sterling Wealth Brokerage - PHP & MySQL Backend API Client
 *
 * Communicates with the cPanel PHP/MySQL backend endpoints via structured HTTP (GET/POST/PUT/DELETE)
 * with HttpOnly session cookies + Bearer token fallback + CSRF headers, returning explicit
 * database write confirmation and error diagnostics.
 */

const API_BASE_URL = import.meta.env.VITE_PHP_BACKEND_URL || '/backend/api';
export const SITE_DOMAIN = import.meta.env.VITE_SITE_DOMAIN || 'investproasset.com';
export const SITE_URL = import.meta.env.VITE_SITE_URL || 'https://investproasset.com';
export const CONTACT_RECIPIENT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'support-broker@consultant.com';

export interface DbMutationResponse<T = Record<string, unknown>> {
  success: boolean;
  reachable: boolean;
  syncedToDb?: boolean;
  message?: string;
  error?: string;
  statusCode?: number;
  data?: T;
}

export interface SetupCheckResponse {
  success: boolean;
  timestamp: string;
  deployment_domain?: string;
  contact_recipient?: string;
  php_version: string;
  php_compatible: boolean;
  env_config?: {
    env_file_loaded: boolean;
    env_source: string;
    app_env: string;
    site_url: string;
    uploads_writable: boolean;
  };
  extensions: {
    pdo: boolean;
    pdo_mysql: boolean;
    json: boolean;
    mbstring: boolean;
    openssl: boolean;
  };
  database: {
    connected: boolean;
    host: string;
    database: string;
    user: string;
    server_version?: string | null;
    error: string | null;
    tables: Record<string, { exists: boolean; rows?: number; error?: string }>;
  };
  all_tables_installed: boolean;
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  body?: Record<string, unknown>;
  token?: string | null;
}

/**
 * Shared JSON API request helper supporting cookies, Bearer tokens, CSRF header,
 * and distinguishing reachable backend errors vs unreachable static/preview hosting.
 */
async function apiRequest<T = Record<string, unknown>>(
  endpointPath: string,
  options: RequestOptions = {}
): Promise<DbMutationResponse<T> & Partial<T>> {
  const { method = 'GET', body, token } = options;

  try {
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Auth-Token'] = token;
    }

    const res = await fetch(`${API_BASE_URL}/${endpointPath}`, {
      method,
      credentials: 'include',
      headers,
      body: method !== 'GET' && body !== undefined ? JSON.stringify(body) : undefined,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        success: false,
        reachable: false,
        statusCode: res.status,
        error: 'PHP backend endpoint is not reachable in this preview environment.',
      } as DbMutationResponse<T> & Partial<T>;
    }

    const json = (await res.json()) as Record<string, unknown>;
    const ok = res.ok && json.success !== false;

    const jsonError = typeof json.error === 'string' ? json.error : undefined;
    const jsonMessage = typeof json.message === 'string' ? json.message : undefined;
    const resolvedError = !ok
      ? (jsonError && jsonMessage && jsonError !== jsonMessage
          ? `${jsonError}: ${jsonMessage}`
          : jsonError || jsonMessage || `HTTP ${res.status}`)
      : undefined;

    return {
      ...(json as Partial<T>),
      success: ok,
      reachable: true,
      syncedToDb: Boolean(json.syncedToDb ?? ok),
      message: jsonMessage,
      error: resolvedError,
      statusCode: res.status,
      data: json as T,
    };
  } catch {
    return {
      success: false,
      reachable: false,
      error: 'Unable to reach cPanel PHP/MySQL API endpoint.',
    } as DbMutationResponse<T> & Partial<T>;
  }
}

export const checkCPanelBackendHealth = async (): Promise<SetupCheckResponse | null> => {
  try {
    const res = await fetch(`${API_BASE_URL}/setup_check.php`, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    });
    if (!res.ok) {
      return null;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return null;
    }
    return await res.json();
  } catch {
    return null;
  }
};

export const phpApi = {
  checkHealth: checkCPanelBackendHealth,

  // Submit Contact Form Inquiry -> Emails support-broker@consultant.com
  submitContactInquiry: async (payload: {
    fullName: string;
    email: string;
    phone: string;
    company?: string;
    capitalNeeded: string;
    productType: string;
    message: string;
  }) => {
    const res = await apiRequest<{
      inquiryId?: string;
      inquiryNumber?: string;
      recipient?: string;
      mailSent?: boolean;
      message?: string;
      error?: string;
    }>('contact.php?action=submit', { method: 'POST', body: payload as unknown as Record<string, unknown> });
    return res.reachable ? res : null;
  },

  // User Login (Admin or Client)
  login: async (email: string, password: string) => {
    const res = await apiRequest<{
      isAdmin?: boolean;
      admin?: Record<string, unknown>;
      user?: Record<string, unknown>;
      pendingUpgrade?: Record<string, unknown> | null;
      token?: string;
      deleted?: boolean;
    }>('auth.php?action=login', {
      method: 'POST',
      body: { email, password },
    });
    return res.reachable ? res : null;
  },

  // Verify whether HTTP-only admin cookie / token is still valid
  verifyAdminSession: async (adminToken?: string | null) => {
    const res = await apiRequest<{ authenticated: boolean; admin?: Record<string, unknown> | null }>(
      'auth.php?action=verify_admin_session',
      { method: 'GET', token: adminToken }
    );
    return res.reachable ? res : null;
  },

  // User Registration (with optional KYC dossier)
  register: async (userData: {
    userId?: string;
    name: string;
    email: string;
    password?: string;
    phone?: string;
    company?: string;
    tier?: string | null;
    billingAddress?: Record<string, unknown>;
    kycRegistration?: Record<string, unknown>;
  }) => {
    const res = await apiRequest<{
      user?: Record<string, unknown>;
      pendingUpgrade?: Record<string, unknown> | null;
      token?: string;
    }>('auth.php?action=register', {
      method: 'POST',
      body: userData as unknown as Record<string, unknown>,
    });
    return res.reachable ? res : null;
  },

  // Verify user profile still exists on server (revokes access if deleted) and fetch live tier approval state
  verifyUserSession: async (
    payload: { userId?: string; email?: string },
    token?: string | null
  ): Promise<{
    success?: boolean;
    exists: boolean;
    deleted?: boolean;
    user?: Record<string, unknown> | null;
    pendingUpgrade?: Record<string, unknown> | null;
  } | null> => {
    const res = await apiRequest<{
      exists: boolean;
      deleted?: boolean;
      user?: Record<string, unknown> | null;
      pendingUpgrade?: Record<string, unknown> | null;
    }>('auth.php?action=verify_session', {
      method: 'POST',
      body: payload as Record<string, unknown>,
      token,
    });
    return res.reachable
      ? (res as {
          success?: boolean;
          exists: boolean;
          deleted?: boolean;
          user?: Record<string, unknown> | null;
          pendingUpgrade?: Record<string, unknown> | null;
        })
      : null;
  },

  logoutSession: async () => {
    const res = await apiRequest('auth.php?action=logout', { method: 'POST' });
    return res.reachable ? res : null;
  },

  updateMembershipDates: async (
    payload: { renewalDate: string; termStart?: string },
    token?: string | null
  ) => {
    const res = await apiRequest<{ renewalDate?: string }>(
      'auth.php?action=update_membership_dates',
      { method: 'POST', body: payload as Record<string, unknown>, token }
    );
    return res.reachable ? res : null;
  },

  // =========================================================================
  // CROSS-DEVICE HYDRATION (Public Site State & Admin Control State)
  // =========================================================================

  getSiteState: async () => {
    const res = await apiRequest<{
      supportConfig?: Record<string, unknown> | null;
      homepageCMS?: Record<string, unknown> | null;
      siteBranding?: Record<string, unknown> | null;
      tiers?: Array<Record<string, unknown>>;
      instruments?: Array<Record<string, unknown>>;
      timestamp?: string;
    }>('admin.php?action=get_site_state', { method: 'GET' });
    return res.reachable && res.success ? res : null;
  },

  getAdminState: async (adminToken?: string | null) => {
    const res = await apiRequest<{
      subscribers?: Array<Record<string, unknown>>;
      registrations?: Array<Record<string, unknown>>;
      applications?: Array<Record<string, unknown>>;
      documents?: Array<Record<string, unknown>>;
      transactions?: Array<Record<string, unknown>>;
      tiers?: Array<Record<string, unknown>>;
      admin?: Record<string, unknown>;
      timestamp?: string;
    }>('admin.php?action=get_admin_state', { method: 'GET', token: adminToken });
    return res.reachable ? res : null;
  },

  // =========================================================================
  // ADMIN PANEL WRITE OPERATIONS (POST / PUT / DELETE -> cPanel MySQL)
  // =========================================================================

  saveHomepageCMS: async (homepageCMS: Record<string, unknown>, adminToken?: string | null) =>
    apiRequest<{ homepageCMS: Record<string, unknown> }>('admin.php?action=save_homepage_cms', {
      method: 'PUT',
      body: { homepageCMS },
      token: adminToken,
    }),

  saveSiteBranding: async (siteBranding: Record<string, unknown>, adminToken?: string | null) =>
    apiRequest<{ siteBranding: Record<string, unknown> }>('admin.php?action=save_site_branding', {
      method: 'PUT',
      body: { siteBranding },
      token: adminToken,
    }),

  saveSupportConfig: async (config: Record<string, unknown>, adminToken?: string | null) =>
    apiRequest<{ config: Record<string, unknown> }>('admin.php?action=save_support_config', {
      method: 'PUT',
      body: { config },
      token: adminToken,
    }),

  saveTier: async (tier: Record<string, unknown>, adminToken?: string | null) =>
    apiRequest<{ tier: Record<string, unknown> }>('admin.php?action=save_tier', {
      method: 'POST',
      body: { tier },
      token: adminToken,
    }),

  deleteTier: async (tierId: string, adminToken?: string | null) =>
    apiRequest<{ deletedTierId: string }>('admin.php?action=delete_tier', {
      method: 'DELETE',
      body: { tierId },
      token: adminToken,
    }),

  approveRegistration: async (
    payload: { registrationId: string; notes?: string; reviewedBy?: string },
    adminToken?: string | null
  ) =>
    apiRequest<{ registrationId: string; status: string }>('admin.php?action=approve_registration', {
      method: 'PUT',
      body: payload as unknown as Record<string, unknown>,
      token: adminToken,
    }),

  rejectRegistration: async (
    payload: { registrationId: string; notes: string; reviewedBy?: string },
    adminToken?: string | null
  ) =>
    apiRequest<{ registrationId: string; status: string }>('admin.php?action=reject_registration', {
      method: 'PUT',
      body: payload as unknown as Record<string, unknown>,
      token: adminToken,
    }),

  deleteUserProfile: async (
    payload: {
      registrationId?: string;
      subscriberId?: string;
      userId?: string;
      email?: string;
    },
    adminToken?: string | null
  ) =>
    apiRequest<{
      deleted?: boolean;
      deletedUserId?: string | null;
      deletedEmail?: string | null;
    }>('admin.php?action=delete_user_profile', {
      method: 'DELETE',
      body: payload as unknown as Record<string, unknown>,
      token: adminToken,
    }),

  approveUpgrade: async (
    subscriberId: string,
    agentName: string,
    auditNote: string,
    adminToken?: string | null
  ) =>
    apiRequest<{ subscriberId: string; newTierId: string; status: string }>(
      'subscribers.php?action=approve_upgrade',
      {
        method: 'PUT',
        body: { subscriberId, agentName, auditNote },
        token: adminToken,
      }
    ),

  rejectUpgrade: async (
    subscriberId: string,
    agentName: string,
    reason: string,
    adminToken?: string | null
  ) =>
    apiRequest<{ subscriberId: string }>('subscribers.php?action=reject_upgrade', {
      method: 'PUT',
      body: { subscriberId, agentName, reason },
      token: adminToken,
    }),

  updateSubscriberStatus: async (
    payload: { subscriberId: string; status: string; approvalStatus?: string },
    adminToken?: string | null
  ) =>
    apiRequest<{ subscriberId: string; paymentStatus: string; approvalStatus?: string }>(
      'subscribers.php?action=update_status',
      {
        method: 'PUT',
        body: payload as unknown as Record<string, unknown>,
        token: adminToken,
      }
    ),

  assignCareAgent: async (
    payload: { subscriberId: string; agentName: string; agentEmail: string },
    adminToken?: string | null
  ) =>
    apiRequest<{ subscriberId: string; agentName: string; agentEmail: string }>(
      'subscribers.php?action=assign_care_agent',
      {
        method: 'PUT',
        body: payload as unknown as Record<string, unknown>,
        token: adminToken,
      }
    ),

  deletePendingUpgrade: async (subscriberId: string, adminToken?: string | null) =>
    apiRequest<{ subscriberId: string }>('subscribers.php?action=delete', {
      method: 'DELETE',
      body: { subscriberId },
      token: adminToken,
    }),

  resubmitProof: async (
    payload: {
      subscriberId: string;
      userId?: string;
      email?: string;
      fileName: string;
      note?: string;
    },
    clientToken?: string | null
  ) =>
    apiRequest<{
      subscriberId?: string;
      proofAttachmentName?: string;
      status?: string;
      proofStatus?: string;
      message?: string;
    }>('subscribers.php?action=resubmit_proof', {
      method: 'POST',
      body: payload as unknown as Record<string, unknown>,
      token: clientToken,
    }),

  updateLoanStatus: async (
    payload: { applicationId: string; status: string; note?: string; partnerBank?: string },
    adminToken?: string | null
  ) =>
    apiRequest<{ applicationId: string; status: string; partnerBank?: string }>(
      'loans.php?action=update_status',
      {
        method: 'PUT',
        body: payload as unknown as Record<string, unknown>,
        token: adminToken,
      }
    ),

  verifyDocument: async (
    payload: { documentId: string; decision: 'APPROVED' | 'REJECTED'; notes: string; officer?: string },
    adminToken?: string | null
  ) =>
    apiRequest<{ docId: string; status: string; verifiedBy?: string }>(
      'documents.php?action=verify',
      {
        method: 'PUT',
        body: payload as unknown as Record<string, unknown>,
        token: adminToken,
      }
    ),

  refundTransaction: async (transactionId: string, adminToken?: string | null) =>
    apiRequest<{ transactionId: string; status: string }>('checkout.php?action=refund_transaction', {
      method: 'PUT',
      body: { transactionId },
      token: adminToken,
    }),

  deleteTransaction: async (transactionId: string, adminToken?: string | null) =>
    apiRequest<{ transactionId: string }>('checkout.php?action=delete_transaction', {
      method: 'DELETE',
      body: { transactionId },
      token: adminToken,
    }),

  // =========================================================================
  // CLIENT & SHARED ENDPOINTS
  // =========================================================================

  submitLoan: async (loanData: Record<string, unknown>) => {
    const res = await apiRequest<{ applicationId?: string; applicationNumber?: string }>(
      'loans.php?action=apply',
      { method: 'POST', body: loanData }
    );
    return res.reachable ? res : null;
  },

  processCheckout: async (checkoutData: Record<string, unknown>) => {
    const res = await apiRequest<{
      transactionId?: string;
      invoiceNumber?: string;
      requestId?: string;
      wireProofId?: string;
    }>('checkout.php?action=process', { method: 'POST', body: checkoutData });
    return res.reachable ? res : null;
  },

  requestMembershipTier: async (userId: string, tierId: string) => {
    const res = await apiRequest<{ subscriberId?: string; requestId?: string }>(
      'subscribers.php?action=request_tier',
      { method: 'POST', body: { userId, tierId } }
    );
    return res.reachable ? res : null;
  },

  sendChatMessage: async (
    userId: string,
    text: string,
    options?: {
      senderName?: string;
      senderEmail?: string;
      companyName?: string;
      questionCount?: number;
    }
  ) => {
    const res = await apiRequest<{
      questionCount?: number;
      maxQuestions?: number;
      handedOffToCare?: boolean;
      robotResponse?: Record<string, unknown>;
    }>('chat.php?action=send', {
      method: 'POST',
      body: {
        userId,
        text,
        senderName: options?.senderName,
        senderEmail: options?.senderEmail,
        companyName: options?.companyName,
        questionCount: options?.questionCount,
      },
    });
    return res.reachable ? res : null;
  },

  resetChatSession: async (
    userId: string,
    options?: { companyName?: string; reason?: 'manual' | 'timeout' | 'initial' }
  ) => {
    const res = await apiRequest<{ messages?: Array<Record<string, unknown>> }>(
      'chat.php?action=reset',
      {
        method: 'POST',
        body: {
          userId,
          companyName: options?.companyName,
          reason: options?.reason || 'manual',
        },
      }
    );
    return res.reachable ? res : null;
  },

  getChatHistory: async (userId: string) => {
    const res = await apiRequest(`chat.php?action=history&user_id=${encodeURIComponent(userId)}`, {
      method: 'GET',
    });
    return res.reachable ? res : null;
  },

  // Legacy aliases kept compatible
  getConfig: async () => {
    const res = await apiRequest<{ config: Record<string, unknown> | null }>(
      'admin.php?action=get_config',
      { method: 'GET' }
    );
    return res.reachable ? res : null;
  },

  saveConfig: async (config: Record<string, unknown>, adminToken?: string | null) =>
    apiRequest<{ config: Record<string, unknown> }>('admin.php?action=save_config', {
      method: 'PUT',
      body: { config },
      token: adminToken,
    }),

  // Automated Email Notifications Endpoint
  sendEmailNotification: async (payload: {
    eventType: string;
    recipientEmail: string;
    recipientName: string;
    variables?: Record<string, string>;
    relatedEntityId?: string;
    subject?: string;
    htmlBody?: string;
  }) => {
    const res = await apiRequest<{
      notification?: {
        logId?: string;
        dispatched: boolean;
        status: string;
        transport: string;
        subject?: string;
        error?: string | null;
        sentAt?: string;
      };
    }>('notifications.php?action=send', {
      method: 'POST',
      body: payload as unknown as Record<string, unknown>,
    });
    return res.reachable ? res : null;
  },

  sendTestEmail: async (toEmail: string, toName?: string, message?: string) => {
    const res = await apiRequest<{
      notification?: {
        logId?: string;
        dispatched: boolean;
        status: string;
        transport: string;
        subject?: string;
        error?: string | null;
        sentAt?: string;
      };
    }>('notifications.php?action=test', {
      method: 'POST',
      body: { toEmail, toName, message },
    });
    return res.reachable ? res : null;
  },

  getEmailLogs: async () => {
    const res = await apiRequest<{ logs?: Array<Record<string, unknown>> }>(
      'notifications.php?action=list',
      { method: 'GET' }
    );
    return res.reachable ? res : null;
  },

  getEmailConfig: async () => {
    const res = await apiRequest<{
      config?: Record<string, unknown> & { triggers?: Record<string, boolean> };
    }>('notifications.php?action=config', { method: 'GET' });
    return res.reachable ? res : null;
  },

  saveEmailConfig: async (config: Record<string, unknown>, adminToken?: string | null) =>
    apiRequest<{ config?: Record<string, unknown> }>(
      'notifications.php?action=config',
      {
        method: 'PUT',
        body: { config },
        token: adminToken,
      }
    ),
};
