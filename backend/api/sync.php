<?php
/**
 * Sterling Wealth Brokerage - Real-Time Cross-Device Synchronization API Endpoint
 * Handles fetching and persisting live user state, membership tiers, subscriptions,
 * loan applications, and vault documents across multiple client devices via MySQL.
 */

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

$pdo = Database::getConnection();
$action = $_GET['action'] ?? ($_POST['action'] ?? 'get_state');
$input = getJsonInput();

// Authenticate client session
$token = getBearerToken() ?? ($_COOKIE['swb_client_session'] ?? null);
if (!$token) {
    sendError('Unauthorized: missing session token', 401);
}

$decoded = verifySignedToken($token);
if (!$decoded || empty($decoded['id'])) {
    clearSessionCookie('swb_client_session');
    sendError('Unauthorized: invalid or expired session token', 401);
}

$userId = (string)$decoded['id'];

switch ($action) {
    case 'get_state':
        // 1. Fetch User Profile
        $stmtUser = $pdo->prepare('SELECT id, name, email, phone, company, membership_tier_id, membership_status, member_since, renewal_date, kyc_status, assigned_broker, broker_direct_line, two_factor_enabled, total_active_capital, billing_address_json FROM users WHERE id = :uid LIMIT 1');
        $stmtUser->execute([':uid' => $userId]);
        $user = $stmtUser->fetch();

        if (!$user) {
            clearSessionCookie('swb_client_session');
            sendError('User account not found or deleted from database', 404, ['deleted' => true]);
        }

        $user['billingAddress'] = json_decode($user['billing_address_json'] ?? '{}', true);
        unset($user['billing_address_json']);

        // 2. Fetch Membership Subscription / Pending Upgrade
        $stmtSub = $pdo->prepare('SELECT * FROM membership_subscribers WHERE user_id = :uid ORDER BY created_at DESC LIMIT 1');
        $stmtSub->execute([':uid' => $userId]);
        $subscriber = $stmtSub->fetch();

        // 3. Fetch Loan Applications
        $stmtLoans = $pdo->prepare('SELECT * FROM loan_applications WHERE user_id = :uid ORDER BY created_at DESC');
        $stmtLoans->execute([':uid' => $userId]);
        $loans = $stmtLoans->fetchAll();

        // 4. Fetch Vault Documents
        $stmtDocs = $pdo->prepare('SELECT * FROM vault_documents WHERE user_id = :uid ORDER BY upload_date DESC');
        $stmtDocs->execute([':uid' => $userId]);
        $documents = $stmtDocs->fetchAll();

        // 5. Fetch Registration / KYC Application
        $stmtReg = $pdo->prepare('SELECT * FROM registration_applications WHERE user_id = :uid ORDER BY submission_date DESC LIMIT 1');
        $stmtReg->execute([':uid' => $userId]);
        $registration = $stmtReg->fetch();

        sendJson([
            'success'      => true,
            'timestamp'    => date('c'),
            'user'         => $user,
            'subscriber'   => $subscriber ?: null,
            'loans'        => $loans,
            'documents'    => $documents,
            'registration' => $registration ?: null,
        ]);
        break;

    case 'update_state':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            sendError('Method not allowed. Use POST.', 405);
        }

        $phone   = trim((string)($input['phone'] ?? ($_POST['phone'] ?? '')));
        $company = trim((string)($input['company'] ?? ($_POST['company'] ?? '')));
        $billing = $input['billingAddress'] ?? ($_POST['billingAddress'] ?? null);

        $billingJson = is_array($billing) ? json_encode($billing, JSON_UNESCAPED_UNICODE) : null;

        $stmtUpd = $pdo->prepare('
            UPDATE users
            SET phone = COALESCE(NULLIF(:phone, ""), phone),
                company = COALESCE(NULLIF(:company, ""), company),
                billing_address_json = COALESCE(:billing, billing_address_json)
            WHERE id = :uid
        ');
        $stmtUpd->execute([
            ':phone'   => $phone,
            ':company' => $company,
            ':billing' => $billingJson,
            ':uid'     => $userId,
        ]);

        sendJson([
            'success' => true,
            'message' => 'User state successfully persisted to MySQL across devices in real-time.',
        ]);
        break;

    default:
        sendError('Invalid action parameter for sync API', 400);
        break;
}
