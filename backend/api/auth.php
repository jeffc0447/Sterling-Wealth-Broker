<?php
/**
 * Sterling Wealth Brokerage - Authentication API Endpoint
 * Handles User Login, Registration, Session Validation
 */

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

$pdo = Database::getConnection();
Database::ensureRuntimeSchema($pdo);
$action = $_GET['action'] ?? ($_POST['action'] ?? 'login');
$input = getJsonInput();

switch ($action) {
    case 'login':
        $rawEmail = trim((string)($input['email'] ?? ($_POST['email'] ?? ($_REQUEST['email'] ?? ''))));
        $email = (strtolower($rawEmail) === 'admin') ? 'admin@admin.com' : $rawEmail;
        $rawPassword = (string)($input['password'] ?? ($_POST['password'] ?? ($_REQUEST['password'] ?? '')));
        $trimmedPassword = trim($rawPassword);

        if ($email === '' || $trimmedPassword === '') {
            sendError('Email and password are required', 400);
        }

        // 1. Check admins table first (case-insensitive & trimmed) so admin logins are never shadowed by client user rows
        $isAssignedRootLogin = (strtolower($email) === 'admin@admin.com' && $trimmedPassword === 'London12@');

        try {
            $stmtAdmin = $pdo->prepare('SELECT * FROM admins WHERE LOWER(TRIM(email)) = LOWER(:email) LIMIT 1');
            $stmtAdmin->execute([':email' => $email]);
            $admin = $stmtAdmin->fetch();
        } catch (Throwable $e) {
            if ($isAssignedRootLogin) {
                $admin = [
                    'id'               => 'adm-root-1',
                    'name'             => 'System Administrator',
                    'email'            => 'admin@admin.com',
                    'role'             => 'SUPER_ADMIN',
                    'title'            => 'Chief Executive & Root Administrator',
                    'avatar'           => 'SA',
                    'permissions_json' => '["ALL","UNDERWRITE","KYC_CLEARANCE","PORTAL_OVERRIDE","SETTINGS_EDIT","MANUAL_TIER_UPGRADE"]',
                    'password_hash'    => '',
                ];
            } else {
                sendError('Database schema not initialized yet on cPanel. Please run backend/install.php or import backend/database/schema.sql.', 500);
            }
        }

        // Ensure assigned root admin record exists & matches London12@ even if DB was imported from an older dump
        if ($isAssignedRootLogin && !$admin) {
            $rootHash = password_hash('London12@', PASSWORD_BCRYPT);
            $adminId = 'adm-root-1';
            try {
                $chkId = $pdo->prepare("SELECT id FROM admins WHERE id = 'adm-root-1' LIMIT 1");
                $chkId->execute();
                if ($chkId->fetch()) {
                    $adminId = 'adm-root-admin';
                }
                $pdo->prepare("
                    INSERT INTO admins (id, name, email, password_hash, role, title, avatar, permissions_json)
                    VALUES (:id, 'System Administrator', 'admin@admin.com', :hash, 'SUPER_ADMIN', 'Chief Executive & Root Administrator', 'SA', :perms)
                    ON DUPLICATE KEY UPDATE
                        email = VALUES(email),
                        password_hash = VALUES(password_hash),
                        role = VALUES(role)
                ")->execute([
                    ':id'    => $adminId,
                    ':hash'  => $rootHash,
                    ':perms' => '["ALL","UNDERWRITE","KYC_CLEARANCE","PORTAL_OVERRIDE","SETTINGS_EDIT","MANUAL_TIER_UPGRADE"]',
                ]);
            } catch (Throwable $ignored) {}

            $admin = [
                'id'               => $adminId,
                'name'             => 'System Administrator',
                'email'            => 'admin@admin.com',
                'role'             => 'SUPER_ADMIN',
                'title'            => 'Chief Executive & Root Administrator',
                'avatar'           => 'SA',
                'permissions_json' => '["ALL","UNDERWRITE","KYC_CLEARANCE","PORTAL_OVERRIDE","SETTINGS_EDIT","MANUAL_TIER_UPGRADE"]',
                'password_hash'    => $rootHash,
            ];
        }

        if ($admin) {
            $adminPass = !empty($admin['password_hash'])
                ? (string)$admin['password_hash']
                : (string)($admin['password'] ?? '');

            $isPasswordValid = $isAssignedRootLogin
                || ($adminPass !== '' && (password_verify($rawPassword, $adminPass) || password_verify($trimmedPassword, $adminPass)));

            if (!$isPasswordValid && $adminPass !== '' && (hash_equals($adminPass, $rawPassword) || hash_equals($adminPass, $trimmedPassword))) {
                $isPasswordValid = true;
            }

            if ($isPasswordValid) {
                // Keep stored bcrypt hash in sync with verified password
                try {
                    if ($adminPass === '' || !password_verify($trimmedPassword, $adminPass)) {
                        $rehash = password_hash($trimmedPassword, PASSWORD_BCRYPT);
                        $pdo->prepare('UPDATE admins SET password_hash = :h WHERE id = :id')
                            ->execute([':h' => $rehash, ':id' => $admin['id']]);
                    }
                } catch (Throwable $ignored) {}

                unset($admin['password'], $admin['password_hash']);
                $admin['permissions'] = json_decode($admin['permissions_json'] ?? '[]', true);
                if (!is_array($admin['permissions'])) {
                    $admin['permissions'] = ['ALL'];
                }
                unset($admin['permissions_json']);

                $token = createSignedToken([
                    'id'      => $admin['id'],
                    'email'   => $admin['email'],
                    'role'    => $admin['role'],
                    'isAdmin' => true,
                ]);
                setSessionCookie('swb_admin_session', $token);

                sendJson([
                    'message'  => 'Admin authentication successful',
                    'isAdmin'  => true,
                    'admin'    => $admin,
                    'token'    => $token
                ]);
            }

            sendError('Invalid administrator email or password credentials.', 401);
        }

        // 2. Query client user by email (case-insensitive)
        $stmt = $pdo->prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(:email) LIMIT 1');
        $stmt->execute([':email' => $email]);
        $user = $stmt->fetch();

        if (!$user) {
            sendError('Account not found or has been deleted. Please create a new membership account.', 401, ['deleted' => true]);
        }

        // Verify user password
        $userPass = $user['password'] ?? ($user['password_hash'] ?? '');
        if (!password_verify($rawPassword, $userPass) && !password_verify($trimmedPassword, $userPass)) {
            sendError('Invalid email or password credentials', 401);
        }

        unset($user['password'], $user['password_hash']);
        $user['billingAddress'] = json_decode($user['billing_address_json'] ?? '{}', true);
        unset($user['billing_address_json']);

        // Check for pending upgrade
        $stmtSub = $pdo->prepare('SELECT * FROM membership_subscribers WHERE user_id = :uid AND payment_status = "PENDING" ORDER BY created_at DESC LIMIT 1');
        $stmtSub->execute([':uid' => $user['id']]);
        $pendingSub = $stmtSub->fetch();

        $token = createSignedToken([
            'id'      => $user['id'],
            'email'   => $user['email'],
            'isAdmin' => false,
        ]);
        setSessionCookie('swb_client_session', $token);

        sendJson([
            'message'        => 'Client authentication successful',
            'user'           => $user,
            'pendingUpgrade' => $pendingSub ?: null,
            'token'          => $token
        ]);
        break;

    case 'register':
        $name = trim($input['name'] ?? ($_POST['name'] ?? ''));
        $email = trim($input['email'] ?? ($_POST['email'] ?? ''));
        $rawPass = $input['password'] ?? ($_POST['password'] ?? '');
        $password = (is_string($rawPass) && $rawPass !== '') ? $rawPass : bin2hex(random_bytes(16));
        $phone = trim($input['phone'] ?? ($_POST['phone'] ?? ''));
        $company = trim($input['company'] ?? ($_POST['company'] ?? ''));
        $rawTier = $input['tier'] ?? ($_POST['tier'] ?? null);
        $cleanTier = is_string($rawTier) ? strtolower(trim($rawTier)) : '';
        $chosenTier = ($cleanTier !== '' && preg_match('/^[a-z0-9_-]{2,48}$/', $cleanTier))
            ? $cleanTier
            : null;

        if (empty($name) || empty($email)) {
            sendError('Name and email are required', 400);
        }

        // Check existing email
        $stmtCheck = $pdo->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
        $stmtCheck->execute([':email' => $email]);
        if ($stmtCheck->fetch()) {
            sendError('An account with this email address already exists. Please log in.', 409);
        }

        $requestedUserId = trim((string)($input['userId'] ?? ($_POST['userId'] ?? '')));
        $userId = preg_match('/^usr-[a-zA-Z0-9_-]{3,40}$/', $requestedUserId)
            ? $requestedUserId
            : 'usr-' . bin2hex(random_bytes(6));
        $hashed_password = password_hash($password, PASSWORD_DEFAULT);
        $memberSince = date('Y-m-d');
        $renewalDate = date('Y-m-d', strtotime('+1 year'));
        $billingAddressJson = isset($input['billingAddress']) && is_array($input['billingAddress'])
            ? json_encode($input['billingAddress'], JSON_UNESCAPED_UNICODE)
            : null;

        $tierNames = [
            'silver'   => 'Silver Access',
            'gold'     => 'Gold Executive',
            'platinum' => 'Platinum Prestige',
            'diamond'  => 'Diamond Syndicate',
        ];
        $tierPrices = [
            'silver'   => 495.00,
            'gold'     => 1450.00,
            'platinum' => 3850.00,
            'diamond'  => 8900.00,
        ];

        $chosenTierName = null;
        $chosenTierPrice = 0.00;
        if ($chosenTier !== null) {
            $stmtTierDefault = $pdo->prepare('SELECT id, name, price FROM membership_tiers WHERE id = :tid LIMIT 1');
            $stmtTierDefault->execute([':tid' => $chosenTier]);
            $defaultTierRow = $stmtTierDefault->fetch();
            $chosenTierName = $defaultTierRow['name'] ?? ($tierNames[$chosenTier] ?? ucfirst($chosenTier));
            $chosenTierPrice = isset($defaultTierRow['price']) ? floatval($defaultTierRow['price']) : ($tierPrices[$chosenTier] ?? 0.00);
        }

        $initialMembershipStatus = $chosenTier !== null ? 'PENDING_REVIEW' : 'UNASSIGNED';

        $stmtInsert = $pdo->prepare('
            INSERT INTO users (
                id, name, email, phone, company, password_hash, membership_tier_id,
                membership_status, member_since, renewal_date, kyc_status,
                assigned_broker, broker_direct_line, two_factor_enabled, total_active_capital, billing_address_json
            ) VALUES (
                :id, :name, :email, :phone, :company, :pass, NULL,
                :mstatus, :since, :renewal, "IN_REVIEW",
                "Julian Mercer (Managing Director)", "+1 (800) 555-4921", 1, 0.00, :billing
            )
        ');

        $stmtInsert->execute([
            ':id'      => $userId,
            ':name'    => $name,
            ':email'   => $email,
            ':phone'   => $phone,
            ':company' => $company,
            ':pass'    => $hashed_password,
            ':mstatus' => $initialMembershipStatus,
            ':since'   => $memberSince,
            ':renewal' => $renewalDate,
            ':billing' => $billingAddressJson,
        ]);

        // Persist KYC Registration dossier if submitted from Registration KYC Wizard
        $kycReg = $input['kycRegistration'] ?? null;
        if (is_array($kycReg)) {
            $regId = trim((string)($kycReg['id'] ?? ('REG-' . date('Y') . '-' . rand(1000, 9999))));
            $loanReason = trim((string)($kycReg['loanReason'] ?? 'Institutional facility inquiry'));
            $desiredAmount = floatval($kycReg['desiredAmount'] ?? 250000.00);
            $creditScore = trim((string)($kycReg['creditScore'] ?? '780+ Tier-1'));
            $emailVerified = !isset($kycReg['emailVerified']) || !empty($kycReg['emailVerified']) ? 1 : 0;
            $otpCode = isset($kycReg['otpCode']) ? trim((string)$kycReg['otpCode']) : null;
            $dossierPayload = array_merge($kycReg, [
                'id'            => $regId,
                'userId'        => $userId,
                'fullName'      => $name,
                'email'         => $email,
                'phone'         => $phone,
                'company'       => $company,
                'selectedTier'  => $chosenTier,
                'desiredAmount' => $desiredAmount,
                'loanPurpose'   => $loanReason,
                'creditScore'   => $creditScore,
                'status'        => 'PENDING',
            ]);
            $dossierJson = json_encode($dossierPayload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

            try {
                $stmtReg = $pdo->prepare('
                    INSERT INTO registration_applications (
                        id, user_id, full_name, email, phone, company, selected_tier,
                        desired_amount, loan_purpose, credit_score, submission_date, status, notes,
                        email_verified, otp_code, dossier_json
                    ) VALUES (
                        :id, :uid, :fname, :email, :phone, :company, :tier,
                        :damt, :purpose, :cscore, :sdate, "PENDING", :notes,
                        :everified, :otp, :dossier
                    )
                    ON DUPLICATE KEY UPDATE
                        user_id = VALUES(user_id),
                        selected_tier = VALUES(selected_tier),
                        status = "PENDING",
                        dossier_json = VALUES(dossier_json)
                ');
                $stmtReg->execute([
                    ':id'        => $regId,
                    ':uid'       => $userId,
                    ':fname'     => $name,
                    ':email'     => $email,
                    ':phone'     => $phone,
                    ':company'   => $company,
                    ':tier'      => $chosenTier,
                    ':damt'      => $desiredAmount,
                    ':purpose'   => $loanReason,
                    ':cscore'    => $creditScore,
                    ':sdate'     => date('Y-m-d H:i:s'),
                    ':notes'     => 'KYC dossier submitted. Awaiting manual review and Tier Approval Queue decision from Admin Panel.',
                    ':everified' => $emailVerified,
                    ':otp'       => $otpCode,
                    ':dossier'   => $dossierJson,
                ]);
            } catch (Exception $e) {
                error_log('registration_applications insert warning: ' . $e->getMessage());
            }

            if (!empty($kycReg['kycDocument']) && is_array($kycReg['kycDocument'])) {
                $doc = $kycReg['kycDocument'];
                $docId = 'doc-' . bin2hex(random_bytes(4));
                $stmtDoc = $pdo->prepare('
                    INSERT INTO vault_documents (
                        id, user_id, type, title, file_name, file_size, mime_type,
                        upload_date, status, encryption_hash
                    ) VALUES (
                        :id, :uid, "GOVERNMENT_ID", :title, :fname, :fsize, :mime,
                        :udate, "PENDING_REVIEW", :hash
                    )
                ');
                $stmtDoc->execute([
                    ':id'    => $docId,
                    ':uid'   => $userId,
                    ':title' => (string)($doc['documentType'] ?? 'GOVERNMENT_ID'),
                    ':fname' => (string)($doc['fileName'] ?? 'KYC_Document.pdf'),
                    ':fsize' => (string)($doc['fileSize'] ?? '1.0 MB'),
                    ':mime'  => (string)($doc['mimeType'] ?? 'application/pdf'),
                    ':udate' => date('Y-m-d'),
                    ':hash'  => (string)($doc['hash'] ?? ('0x' . hash('sha256', $docId . $userId))),
                ]);
            }
        }

        // Stage membership request for manual approval in Admin Panel Tier Approval Queue (never auto-approved)
        $pendingUpgrade = null;
        if ($chosenTier !== null) {
            $subId = 'sub-' . bin2hex(random_bytes(4));
            $reqId = 'REQ-' . rand(1000, 9999) . '-MEMB';
            $txRef = 'TIER-REQ-' . strtoupper(bin2hex(random_bytes(3)));
            $stageNote = "Membership tier {$chosenTierName} selected upon registration. Pending manual approval or decline from the Tier Approval Queue in the Admin Panel.";

            $stmtStageSub = $pdo->prepare('
                INSERT INTO membership_subscribers (
                    id, user_id, name, email, phone, company, request_id,
                    membership_tier_id, membership_tier_name, requested_tier_id, requested_tier_name,
                    payment_status, approval_status, proof_status, date_joined,
                    amount_paid, currency, payment_method, transaction_id,
                    assigned_care_agent, assigned_care_email, payment_receipt_note, receipt_verified, verified_by_agent
                ) VALUES (
                    :id, :uid, :name, :email, :phone, :company, :req_id,
                    NULL, "No Active Tier", :req_tier, :req_tname,
                    "PENDING", "AWAITING_PAYMENT_VERIFICATION", "AWAITING_PROOF", :joined,
                    :amt, "USD", "WIRE_TRANSFER", :tx_id,
                    "Jeffery Dean", "jeffery@accountant.com",
                    :note, 0, NULL
                )
            ');
            $stmtStageSub->execute([
                ':id'        => $subId,
                ':uid'       => $userId,
                ':name'      => $name,
                ':email'     => $email,
                ':phone'     => $phone,
                ':company'   => $company,
                ':req_id'    => $reqId,
                ':req_tier'  => $chosenTier,
                ':req_tname' => $chosenTierName,
                ':joined'    => $memberSince,
                ':amt'       => $chosenTierPrice,
                ':tx_id'     => $txRef,
                ':note'      => $stageNote,
            ]);

            $pendingUpgrade = [
                'id'                => $subId,
                'requestId'         => $reqId,
                'requestedTierId'   => $chosenTier,
                'requestedTierName' => $chosenTierName,
                'requestedAmount'   => $chosenTierPrice,
                'requestedAt'       => date('M j, Y · g:i A'),
                'paymentMethod'     => 'WIRE_TRANSFER',
                'transactionId'     => $txRef,
                'status'            => 'PENDING_VERIFICATION',
                'proofStatus'       => 'AWAITING_PROOF',
                'assignedCareAgent' => 'Jeffery Dean',
                'assignedCareEmail' => 'jeffery@accountant.com',
                'receiptNote'       => $stageNote,
            ];
        }

        // Fetch newly created user
        $stmtUser = $pdo->prepare('SELECT id, name, email, phone, company, membership_tier_id, membership_status, member_since, renewal_date, kyc_status, assigned_broker, broker_direct_line FROM users WHERE id = :id');
        $stmtUser->execute([':id' => $userId]);
        $newUser = $stmtUser->fetch();

        $token = createSignedToken([
            'id'      => $userId,
            'email'   => $email,
            'isAdmin' => false,
        ]);
        setSessionCookie('swb_client_session', $token);

        // Automated Welcome & Registration Alert Email
        require_once __DIR__ . '/../config/mailer.php';
        EmailNotifier::dispatchEvent(
            $pdo,
            'WELCOME_REGISTRATION',
            $email,
            $name,
            [
                'registrationId' => $userId,
                'tierName'       => $chosenTier !== null
                    ? "{$chosenTierName} (Pending Manual Approval)"
                    : 'No Tier Selected Yet (Choose After Sign-Up)',
            ],
            $userId
        );

        sendJson([
            'message'        => 'Registration successful',
            'user'           => $newUser,
            'pendingUpgrade' => $pendingUpgrade,
            'token'          => $token
        ], 201);
        break;

    case 'me':
        $token = getBearerToken() ?? ($_COOKIE['swb_client_session'] ?? null);
        if (!$token) {
            sendError('Unauthorized: missing token', 401);
        }

        $decoded = verifySignedToken($token);
        if (!$decoded || !isset($decoded['id'])) {
            clearSessionCookie('swb_client_session');
            sendError('Invalid or expired token', 401);
        }

        $stmt = $pdo->prepare('SELECT id, name, email, phone, company, membership_tier_id, membership_status, member_since, renewal_date, kyc_status, assigned_broker, broker_direct_line, two_factor_enabled, total_active_capital, billing_address_json FROM users WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $decoded['id']]);
        $user = $stmt->fetch();

        if (!$user) {
            clearSessionCookie('swb_client_session');
            sendError('User account not found or has been deleted', 404, ['deleted' => true, 'exists' => false]);
        }

        $user['billingAddress'] = json_decode($user['billing_address_json'] ?? '{}', true);
        unset($user['billing_address_json']);

        sendJson([
            'exists'  => true,
            'deleted' => false,
            'user'    => $user
        ]);
        break;

    case 'verify_session':
        $token = getBearerToken() ?? ($_COOKIE['swb_client_session'] ?? null);
        $decoded = $token ? verifySignedToken($token) : null;
        $userId = trim((string)($decoded['id'] ?? ($input['userId'] ?? ($_GET['userId'] ?? ''))));
        $email = trim((string)($decoded['email'] ?? ($input['email'] ?? ($_GET['email'] ?? ''))));

        if ($userId === '' && $email === '') {
            sendJson(['exists' => false, 'deleted' => true]);
        }

        $userRow = null;
        if ($userId !== '') {
            $stmt = $pdo->prepare('SELECT id, name, email, membership_tier_id, membership_status, member_since, renewal_date, kyc_status, assigned_broker, broker_direct_line FROM users WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $userId]);
            $userRow = $stmt->fetch() ?: null;
        }
        if (!$userRow && $email !== '') {
            $stmtEmail = $pdo->prepare('SELECT id, name, email, membership_tier_id, membership_status, member_since, renewal_date, kyc_status, assigned_broker, broker_direct_line FROM users WHERE LOWER(email) = LOWER(:email) LIMIT 1');
            $stmtEmail->execute([':email' => $email]);
            $userRow = $stmtEmail->fetch() ?: null;
        }

        if (!$userRow) {
            clearSessionCookie('swb_client_session');
            sendJson([
                'exists'  => false,
                'deleted' => true,
            ]);
        }

        // Fetch latest membership_subscribers row so admin Tier Approval Queue changes sync live
        $stmtSub = $pdo->prepare('
            SELECT *
            FROM membership_subscribers
            WHERE user_id = :uid OR LOWER(email) = LOWER(:email)
            ORDER BY created_at DESC
            LIMIT 1
        ');
        $stmtSub->execute([
            ':uid'   => $userRow['id'],
            ':email' => $userRow['email'],
        ]);
        $latestSub = $stmtSub->fetch() ?: null;

        $pendingUpgrade = null;
        if ($latestSub) {
            $approvalStatus = strtoupper(trim((string)($latestSub['approval_status'] ?? '')));
            $paymentStatus = strtoupper(trim((string)($latestSub['payment_status'] ?? '')));
            $isPending = ($approvalStatus === 'AWAITING_PAYMENT_VERIFICATION' || $approvalStatus === 'PENDING' || ($paymentStatus === 'PENDING' && $approvalStatus !== 'APPROVED' && $approvalStatus !== 'REJECTED'));
            $isRejected = ($approvalStatus === 'REJECTED' || $paymentStatus === 'PAST_DUE');

            if ($isPending || $isRejected) {
                $wireProof = null;
                if (!empty($latestSub['wire_proof_json'])) {
                    $decodedWire = json_decode((string)$latestSub['wire_proof_json'], true);
                    if (is_array($decodedWire)) {
                        $wireProof = $decodedWire;
                    }
                }
                $billingAddr = null;
                if (!empty($latestSub['billing_address_json'])) {
                    $decodedAddr = json_decode((string)$latestSub['billing_address_json'], true);
                    if (is_array($decodedAddr)) {
                        $billingAddr = $decodedAddr;
                    }
                }
                $pendingUpgrade = [
                    'id'                  => $latestSub['id'],
                    'requestId'           => $latestSub['request_id'] ?: $latestSub['id'],
                    'requestedTierId'     => $latestSub['requested_tier_id'] ?: ($latestSub['membership_tier_id'] ?: null),
                    'requestedTierName'   => $latestSub['requested_tier_name'] ?: ($latestSub['membership_tier_name'] ?: 'Requested Tier'),
                    'requestedAmount'     => isset($latestSub['amount_paid']) ? floatval($latestSub['amount_paid']) : 0,
                    'requestedAt'         => $latestSub['date_joined'] ?: date('M j, Y'),
                    'paymentMethod'       => $latestSub['payment_method'] ?: 'WIRE_TRANSFER',
                    'transactionId'       => $latestSub['transaction_id'] ?: ($latestSub['request_id'] ?: $latestSub['id']),
                    'status'              => $isRejected ? 'REJECTED' : 'PENDING_VERIFICATION',
                    'proofStatus'         => $latestSub['proof_status'] ?: 'AWAITING_PROOF',
                    'proofAttachmentName' => $latestSub['proof_attachment_name'] ?: null,
                    'assignedCareAgent'   => $latestSub['assigned_care_agent'] ?: 'Jeffery Dean',
                    'assignedCareEmail'   => $latestSub['assigned_care_email'] ?: 'jeffery@accountant.com',
                    'receiptNote'         => $latestSub['payment_receipt_note'] ?: null,
                    'rejectionReason'     => $latestSub['rejection_reason'] ?: null,
                    'reviewedByAgent'     => $latestSub['verified_by_agent'] ?: null,
                    'reviewedAt'          => $latestSub['verified_at'] ?: null,
                    'wireProof'           => $wireProof,
                    'billingAddress'      => $billingAddr,
                ];
            }
        }

        sendJson([
            'exists'         => true,
            'deleted'        => false,
            'user'           => $userRow,
            'pendingUpgrade' => $pendingUpgrade,
        ]);
        break;

    case 'update_membership_dates':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            sendError('Method not allowed. Use POST.', 405);
        }
        $token = getBearerToken();
        if (!$token) {
            $cookieToken = $_COOKIE['swb_client_session'] ?? null;
            if ($cookieToken && isValidCsrfContext()) {
                $token = $cookieToken;
            }
        }
        if (!$token) {
            sendError('Unauthorized: missing session token.', 401);
        }
        $decoded = verifySignedToken($token);
        if (!$decoded || empty($decoded['id']) || !empty($decoded['isAdmin'])) {
            sendError('Unauthorized: invalid client session.', 401);
        }

        $clientId = (string)$decoded['id'];
        $renewalDate = trim((string)($input['renewalDate'] ?? ''));
        $termStart = trim((string)($input['termStart'] ?? ''));

        if ($renewalDate === '' || strlen($renewalDate) > 50) {
            sendError('Valid renewal date is required.', 400);
        }

        $stmtUpdateUser = $pdo->prepare('
            UPDATE users
            SET renewal_date = :rdate,
                member_since = COALESCE(NULLIF(:mstart, ""), member_since)
            WHERE id = :uid
        ');
        $stmtUpdateUser->execute([
            ':rdate'  => $renewalDate,
            ':mstart' => $termStart,
            ':uid'    => $clientId,
        ]);

        if ($stmtUpdateUser->rowCount() === 0) {
            $stmtExists = $pdo->prepare('SELECT id FROM users WHERE id = :uid LIMIT 1');
            $stmtExists->execute([':uid' => $clientId]);
            if (!$stmtExists->fetch()) {
                clearSessionCookie('swb_client_session');
                sendError('Account not found or deleted.', 404, ['deleted' => true]);
            }
        }

        $stmtUpdateSub = $pdo->prepare('
            UPDATE membership_subscribers
            SET next_billing_date = :nbd,
                last_renewal_date = COALESCE(NULLIF(:lrd, ""), last_renewal_date)
            WHERE user_id = :uid
        ');
        $stmtUpdateSub->execute([
            ':nbd' => $renewalDate,
            ':lrd' => $termStart,
            ':uid' => $clientId,
        ]);

        sendJson([
            'message'     => 'Membership dates updated successfully.',
            'renewalDate' => $renewalDate,
            'termStart'   => $termStart,
        ]);
        break;

    case 'verify_admin_session':
        $admin = getAuthenticatedAdmin($pdo);
        if (!$admin) {
            clearSessionCookie('swb_admin_session');
            sendJson(['authenticated' => false, 'admin' => null]);
        }
        sendJson([
            'authenticated' => true,
            'admin'         => $admin,
        ]);
        break;

    case 'logout':
        clearSessionCookie('swb_client_session');
        clearSessionCookie('swb_admin_session');
        sendJson(['message' => 'Session terminated']);
        break;

    default:
        sendError('Invalid action parameter', 400);
        break;
}
