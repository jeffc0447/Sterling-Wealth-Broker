<?php
/**
 * Sterling Wealth Brokerage - Admin Panel Full CRUD, CMS, Tier & Hydration API
 * All admin mutations enforce HTTP method validation, admin auth, and parameterized PDO SQL queries.
 */

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

$pdo = Database::getConnection();
Database::ensureRuntimeSchema($pdo);
$action = $_GET['action'] ?? ($_POST['action'] ?? 'get_config');
$input = getJsonInput();

/**
 * Helper: Read JSON setting from system_settings
 */
function loadSystemSetting(PDO $pdo, string $key): ?array {
    $stmt = $pdo->prepare('SELECT setting_value FROM system_settings WHERE setting_key = :key LIMIT 1');
    $stmt->execute([':key' => $key]);
    $row = $stmt->fetch();
    if (!$row || empty($row['setting_value'])) {
        return null;
    }
    $decoded = json_decode((string)$row['setting_value'], true);
    return is_array($decoded) ? $decoded : null;
}

/**
 * Helper: Upsert JSON setting in system_settings
 */
function upsertSystemSetting(PDO $pdo, string $key, array $value): void {
    $jsonStr = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    $stmt = $pdo->prepare('
        INSERT INTO system_settings (setting_key, setting_value)
        VALUES (:k, :val)
        ON DUPLICATE KEY UPDATE setting_value = :val2
    ');
    $stmt->execute([
        ':k'    => $key,
        ':val'  => $jsonStr,
        ':val2' => $jsonStr,
    ]);
}

/**
 * Helper: Normalize a website domain name (PHP 7.4 compatible)
 */
function normalizeDomainName(?string $raw): string {
    $d = strtolower(trim((string)$raw));
    if ($d === '') {
        return 'sterlingwealthbroker.com';
    }
    $d = preg_replace('#^https?://#i', '', $d);
    $d = preg_replace('#^mailto:#i', '', $d);
    $d = ltrim($d, '@');
    $d = preg_replace('#[/?\#].*$#', '', $d);
    $d = preg_replace('#:\d+$#', '', $d);
    $d = preg_replace('#^www\.#i', '', $d);
    $d = rtrim($d, '.');
    $d = trim((string)$d);
    return $d !== '' ? $d : 'sterlingwealthbroker.com';
}

/**
 * Helper: Replace an email's domain if it matches the previous/default site domains
 */
function replaceEmailDomain(string $email, string $newDomain, array $replaceDomains): string {
    $trimmed = trim($email);
    if ($trimmed === '' || strpos($trimmed, '@') === false) {
        return $trimmed;
    }
    $pos = strrpos($trimmed, '@');
    $local = trim(substr($trimmed, 0, $pos));
    $curDomain = strtolower(trim(substr($trimmed, $pos + 1)));
    if ($local === '' || $curDomain === '') {
        return $trimmed;
    }
    foreach ($replaceDomains as $candidate) {
        if ($curDomain === strtolower(normalizeDomainName($candidate))) {
            return $local . '@' . $newDomain;
        }
    }
    return $trimmed;
}

/**
 * Helper: Normalize regional desk & channel emails without overwriting custom admin-chosen domains
 */
function sanitizeSupportConfig(array $config, string $activeDomain = 'sterlingwealthbroker.com'): array {
    $domain = normalizeDomainName($activeDomain);
    if (!empty($config['regionalDesks']) && is_array($config['regionalDesks'])) {
        foreach ($config['regionalDesks'] as &$desk) {
            if (is_array($desk) && !empty($desk['email'])) {
                $email = trim((string)$desk['email']);
                if (strpos($email, '@') === false) {
                    $desk['email'] = $email . '@' . $domain;
                } else {
                    $desk['email'] = $email;
                }
            }
        }
        unset($desk);
    }
    if (!empty($config['directChannels']) && is_array($config['directChannels'])) {
        foreach (['intakeEmail', 'underwritingDirectEmail'] as $k) {
            if (!empty($config['directChannels'][$k])) {
                $email = trim((string)$config['directChannels'][$k]);
                if (strpos($email, '@') === false) {
                    $config['directChannels'][$k] = $email . '@' . $domain;
                } else {
                    $config['directChannels'][$k] = $email;
                }
            }
        }
    }
    return $config;
}

/**
 * Helper: Format DB tier row into frontend MembershipTier camelCase shape
 */
function formatTierRow(array $r): array {
    return [
        'id'                   => (string)$r['id'],
        'name'                 => (string)$r['name'],
        'badge'                => (string)$r['badge'],
        'price'                => (float)$r['price'],
        'period'               => (string)$r['period'],
        'maxLoanLimit'         => (float)$r['max_loan_limit'],
        'aprDiscount'          => (float)$r['apr_discount'],
        'processingSLA'        => (string)$r['processing_sla'],
        'dedicatedBroker'      => (bool)$r['dedicated_broker'],
        'priorityUnderwriting' => (bool)$r['priority_underwriting'],
        'features'             => json_decode($r['features_json'] ?? '[]', true) ?: [],
        'allowedInstruments'   => json_decode($r['allowed_instruments_json'] ?? '[]', true) ?: [],
        'isPopular'            => (bool)$r['is_popular'],
        'colorScheme'          => json_decode($r['color_scheme_json'] ?? '{}', true) ?: [
            'accent' => '#f59e0b',
            'border' => 'border-amber-500/50',
            'bgGlow' => 'from-amber-500/10',
            'text'   => 'text-amber-400',
        ],
    ];
}

switch ($action) {
    /**
     * Public hydration endpoint so laptops, phones, and any visitor device receive live MySQL CMS,
     * branding, support coordinates, tiers, and financial instruments.
     */
    case 'get_site_state':
        requireMethod(['GET']);
        $rawSupport = loadSystemSetting($pdo, 'support_config');
        $supportConfig = $rawSupport;
        $homepageCMS = loadSystemSetting($pdo, 'homepage_cms');
        $siteBranding = loadSystemSetting($pdo, 'site_branding');

        // Backward compatibility if legacy save_config wrapped { supportConfig, homepageCMS, siteBranding }
        if (is_array($rawSupport) && isset($rawSupport['supportConfig']) && is_array($rawSupport['supportConfig'])) {
            $supportConfig = $rawSupport['supportConfig'];
            if ($homepageCMS === null && isset($rawSupport['homepageCMS']) && is_array($rawSupport['homepageCMS'])) {
                $homepageCMS = $rawSupport['homepageCMS'];
            }
            if ($siteBranding === null && isset($rawSupport['siteBranding']) && is_array($rawSupport['siteBranding'])) {
                $siteBranding = $rawSupport['siteBranding'];
            }
        }

        $tierRows = $pdo->query('SELECT * FROM membership_tiers ORDER BY price ASC')->fetchAll();
        $tiers = array_map('formatTierRow', $tierRows);

        $instRows = $pdo->query('SELECT * FROM financial_instruments ORDER BY min_amount ASC')->fetchAll();
        $instruments = array_map(static function (array $r): array {
            return [
                'id'                => (string)$r['id'],
                'title'             => (string)$r['title'],
                'category'          => (string)$r['category'],
                'minAmount'         => (float)$r['min_amount'],
                'maxAmount'         => (float)$r['max_amount'],
                'aprRange'          => (string)$r['apr_range'],
                'termOptions'       => (string)$r['term_options'],
                'minTierRequired'   => (string)$r['min_tier_required'],
                'turnaround'        => (string)$r['turnaround'],
                'description'       => (string)$r['description'],
                'eligibility'       => json_decode($r['eligibility_json'] ?? '[]', true) ?: [],
                'documentsRequired' => json_decode($r['documents_required_json'] ?? '[]', true) ?: [],
                'partnerLenders'    => json_decode($r['partner_lenders_json'] ?? '[]', true) ?: [],
            ];
        }, $instRows);

        sendJson([
            'supportConfig' => $supportConfig,
            'homepageCMS'   => $homepageCMS,
            'siteBranding'  => $siteBranding,
            'tiers'         => $tiers,
            'instruments'   => $instruments,
            'timestamp'     => date('c'),
        ]);
        break;

    /**
     * Authenticated Admin Panel hydration endpoint: syncs subscribers, registrations,
     * loan applications, KYC vault documents, transactions, and stats across devices.
     */
    case 'get_admin_state':
        requireMethod(['GET']);
        $admin = requireAdminAuth($pdo);

        $subRows = $pdo->query('
            SELECT s.*, u.renewal_date AS user_renewal_date, u.member_since AS user_member_since
            FROM membership_subscribers s
            LEFT JOIN users u ON u.id = s.user_id
            ORDER BY s.created_at DESC
        ')->fetchAll();

        $subscribers = array_map(static function (array $s): array {
            $wireProof = !empty($s['wire_proof_json']) ? json_decode((string)$s['wire_proof_json'], true) : null;
            return [
                'id'                  => (string)$s['id'],
                'userId'              => (string)$s['user_id'],
                'name'                => (string)$s['name'],
                'email'               => (string)$s['email'],
                'phone'               => $s['phone'] ?: '',
                'company'             => $s['company'] ?: '',
                'requestId'           => $s['request_id'] ?: null,
                'membershipTierId'    => $s['membership_tier_id'] ?: null,
                'membershipTierName'  => (string)($s['membership_tier_name'] ?: 'No Active Tier'),
                'requestedTierId'     => $s['requested_tier_id'] ?: null,
                'requestedTierName'   => $s['requested_tier_name'] ?: null,
                'paymentStatus'       => (string)$s['payment_status'],
                'approvalStatus'      => $s['approval_status'] ?: 'AWAITING_PAYMENT_VERIFICATION',
                'proofStatus'         => $s['proof_status'] ?: 'AWAITING_PROOF',
                'proofAttachmentName' => $s['proof_attachment_name'] ?: null,
                'dateJoined'          => (string)$s['date_joined'],
                'lastRenewalDate'     => $s['last_renewal_date'] ?: ($s['user_member_since'] ?? $s['date_joined']),
                'nextBillingDate'     => $s['next_billing_date'] ?: ($s['user_renewal_date'] ?? ''),
                'amountPaid'          => (float)$s['amount_paid'],
                'currency'            => (string)($s['currency'] ?: 'USD'),
                'paymentMethod'       => (string)$s['payment_method'],
                'transactionId'       => (string)$s['transaction_id'],
                'billingAddress'      => json_decode($s['billing_address_json'] ?? 'null', true),
                'cardLast4'           => $s['card_last4'] ?: null,
                'assignedBroker'      => (string)($s['assigned_broker'] ?: 'Marcus Vance'),
                'assignedCareAgent'   => (string)($s['assigned_care_agent'] ?: 'Jeffery Dean'),
                'assignedCareEmail'   => (string)($s['assigned_care_email'] ?: 'jeffery@accountant.com'),
                'receiptVerified'     => (bool)$s['receipt_verified'],
                'verifiedByAgent'     => $s['verified_by_agent'] ?: null,
                'verifiedAt'          => $s['verified_at'] ?: null,
                'paymentReceiptNote'  => $s['payment_receipt_note'] ?: null,
                'rejectionReason'     => $s['rejection_reason'] ?: null,
                'wireProof'           => is_array($wireProof) ? $wireProof : null,
            ];
        }, $subRows);

        $regRows = $pdo->query('SELECT * FROM registration_applications ORDER BY created_at DESC')->fetchAll();
        $registrations = array_map(static function (array $r): array {
            $dossier = !empty($r['dossier_json']) ? json_decode((string)$r['dossier_json'], true) : [];
            if (!is_array($dossier)) {
                $dossier = [];
            }
            return array_merge($dossier, [
                'id'             => (string)$r['id'],
                'userId'         => $r['user_id'] ?: ($dossier['userId'] ?? null),
                'fullName'       => (string)$r['full_name'],
                'email'          => (string)$r['email'],
                'phone'          => (string)$r['phone'],
                'company'        => (string)($r['company'] ?: ''),
                'selectedTier'   => $r['selected_tier'] ?: null,
                'desiredAmount'  => (float)$r['desired_amount'],
                'loanPurpose'    => (string)$r['loan_purpose'],
                'creditScore'    => (string)$r['credit_score'],
                'submissionDate' => (string)$r['submission_date'],
                'status'         => (string)$r['status'],
                'notes'          => $r['notes'] ?: ($dossier['notes'] ?? ''),
                'reviewedBy'     => $r['reviewed_by'] ?: ($dossier['reviewedBy'] ?? null),
                'reviewedAt'     => $r['reviewed_at'] ?: ($dossier['reviewedAt'] ?? null),
                'emailVerified'  => isset($r['email_verified']) ? (bool)$r['email_verified'] : true,
                'otpCode'        => $r['otp_code'] ?: ($dossier['otpCode'] ?? null),
            ]);
        }, $regRows);

        $appRows = $pdo->query('SELECT * FROM loan_applications ORDER BY created_at DESC')->fetchAll();
        $applications = array_map(static function (array $a): array {
            return [
                'id'                        => (string)$a['id'],
                'applicationNumber'         => (string)$a['application_number'],
                'userId'                    => (string)$a['user_id'],
                'applicantName'             => (string)$a['applicant_name'],
                'applicantEmail'            => (string)$a['applicant_email'],
                'applicantPhone'            => (string)($a['applicant_phone'] ?: ''),
                'instrumentId'              => (string)$a['instrument_id'],
                'instrumentTitle'           => (string)$a['instrument_title'],
                'requestedAmount'           => (float)$a['requested_amount'],
                'termMonths'                => (int)$a['term_months'],
                'purpose'                   => (string)$a['purpose'],
                'annualIncome'              => (float)$a['annual_income'],
                'creditScore'               => (string)$a['credit_score'],
                'status'                    => (string)$a['status'],
                'partnerBank'               => $a['partner_bank'] ?: null,
                'partnerSubmissionDate'     => $a['partner_submission_date'] ?: null,
                'underwriterNotes'          => json_decode($a['underwriter_notes_json'] ?? '[]', true) ?: [],
                'assignedBroker'            => (string)($a['assigned_broker'] ?: 'Marcus Vance'),
                'submittedAt'               => (string)$a['submitted_at'],
                'lastUpdated'               => (string)$a['last_updated'],
                'tierAtSubmission'          => (string)$a['tier_at_submission'],
                'estimatedApprovalDate'     => $a['estimated_approval_date'] ?: null,
                'estimatedDisbursementDate' => $a['estimated_disbursement_date'] ?: null,
                'firstPaymentDate'          => $a['first_payment_date'] ?: null,
                'maturityDate'              => $a['maturity_date'] ?: null,
                'effectiveApr'              => isset($a['effective_apr']) && $a['effective_apr'] !== null ? (float)$a['effective_apr'] : null,
            ];
        }, $appRows);

        $docRows = $pdo->query('SELECT * FROM vault_documents ORDER BY created_at DESC')->fetchAll();
        $documents = array_map(static function (array $d): array {
            return [
                'id'                => (string)$d['id'],
                'userId'            => (string)$d['user_id'],
                'type'              => (string)$d['type'],
                'title'             => (string)$d['title'],
                'fileName'          => (string)$d['file_name'],
                'fileSize'          => (string)$d['file_size'],
                'uploadDate'        => (string)$d['upload_date'],
                'status'            => (string)$d['status'],
                'verificationNotes' => $d['verification_notes'] ?: null,
                'encryptionHash'    => (string)$d['encryption_hash'],
                'verifiedBy'        => $d['verified_by'] ?: null,
            ];
        }, $docRows);

        $txRows = $pdo->query('SELECT * FROM transactions ORDER BY created_at DESC')->fetchAll();
        $transactions = array_map(static function (array $t): array {
            return [
                'id'             => (string)$t['id'],
                'invoiceNumber'  => (string)$t['invoice_number'],
                'userId'         => (string)$t['user_id'],
                'userName'       => (string)$t['user_name'],
                'tierId'         => (string)$t['tier_id'],
                'tierName'       => (string)$t['tier_name'],
                'amount'         => (float)$t['amount'],
                'currency'       => (string)($t['currency'] ?: 'USD'),
                'paymentMethod'  => (string)$t['payment_method'],
                'status'         => (string)$t['status'],
                'date'           => (string)$t['date'],
                'receiptUrl'     => $t['receipt_url'] ?: null,
                'txHash'         => $t['tx_hash'] ?: null,
                'cryptoDetails'  => json_decode($t['crypto_details_json'] ?? 'null', true),
                'billingAddress' => json_decode($t['billing_address_json'] ?? 'null', true),
                'cardLast4'      => $t['card_last4'] ?: null,
            ];
        }, $txRows);

        $tierRows = $pdo->query('SELECT * FROM membership_tiers ORDER BY price ASC')->fetchAll();
        $tiers = array_map('formatTierRow', $tierRows);

        sendJson([
            'subscribers'   => $subscribers,
            'registrations' => $registrations,
            'applications'  => $applications,
            'documents'     => $documents,
            'transactions'  => $transactions,
            'tiers'         => $tiers,
            'admin'         => $admin,
            'timestamp'     => date('c'),
        ]);
        break;

    case 'get_config':
        requireMethod(['GET']);
        $config = loadSystemSetting($pdo, 'support_config');
        sendJson(['config' => $config]);
        break;

    case 'save_homepage_cms':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);
        $cms = $input['homepageCMS'] ?? ($input['cms'] ?? null);
        if (!is_array($cms) || empty($cms)) {
            sendError('Invalid homepage CMS payload.', 400);
        }
        upsertSystemSetting($pdo, 'homepage_cms', $cms);
        sendJson([
            'syncedToDb'  => true,
            'message'     => 'Homepage CMS content saved permanently to cPanel MySQL.',
            'homepageCMS' => $cms,
            'updatedBy'   => $admin['email'] ?? $admin['name'] ?? 'admin',
            'timestamp'   => date('c'),
        ]);
        break;

    case 'save_site_branding':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);
        $branding = $input['siteBranding'] ?? ($input['branding'] ?? null);
        if (!is_array($branding) || empty($branding['siteName'])) {
            sendError('Valid siteBranding object with siteName is required.', 400);
        }

        $prevBranding = loadSystemSetting($pdo, 'site_branding');
        $prevDomain = normalizeDomainName($prevBranding['domainName'] ?? 'sterlingwealthbroker.com');
        $hasIncomingDomain = isset($branding['domainName']) && is_string($branding['domainName']) && trim($branding['domainName']) !== '';
        $nextDomain = $hasIncomingDomain ? normalizeDomainName($branding['domainName']) : $prevDomain;

        if (!preg_match('/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i', $nextDomain)) {
            sendError('Invalid domain name format. Example: mycompany.com', 400);
        }

        $cleanBranding = [
            'siteName'    => trim((string)$branding['siteName']),
            'siteTagline' => trim((string)($branding['siteTagline'] ?? 'INSTITUTIONAL DESK')),
            'domainName'  => $nextDomain,
            'logoUrl'     => isset($branding['logoUrl']) && is_string($branding['logoUrl']) && trim($branding['logoUrl']) !== ''
                ? trim($branding['logoUrl'])
                : null,
        ];
        upsertSystemSetting($pdo, 'site_branding', $cleanBranding);

        // If the site domain changed, swap matching domains in stored support_config emails automatically
        if ($nextDomain !== $prevDomain) {
            $storedSupport = loadSystemSetting($pdo, 'support_config');
            if (is_array($storedSupport)) {
                $targetObj = isset($storedSupport['supportConfig']) && is_array($storedSupport['supportConfig'])
                    ? $storedSupport['supportConfig']
                    : $storedSupport;
                $replaceDomains = [$prevDomain, 'sterlingwealthbroker.com', 'sterlingwealth.broker'];
                if (!empty($targetObj['agentEmail'])) {
                    $targetObj['agentEmail'] = replaceEmailDomain((string)$targetObj['agentEmail'], $nextDomain, $replaceDomains);
                }
                if (!empty($targetObj['agentSecondaryEmail'])) {
                    $targetObj['agentSecondaryEmail'] = replaceEmailDomain((string)$targetObj['agentSecondaryEmail'], $nextDomain, $replaceDomains);
                }
                if (!empty($targetObj['regionalDesks']) && is_array($targetObj['regionalDesks'])) {
                    foreach ($targetObj['regionalDesks'] as &$desk) {
                        if (is_array($desk) && !empty($desk['email'])) {
                            $desk['email'] = replaceEmailDomain((string)$desk['email'], $nextDomain, $replaceDomains);
                        }
                    }
                    unset($desk);
                }
                if (!empty($targetObj['directChannels']) && is_array($targetObj['directChannels'])) {
                    foreach (['intakeEmail', 'underwritingDirectEmail'] as $k) {
                        if (!empty($targetObj['directChannels'][$k])) {
                            $targetObj['directChannels'][$k] = replaceEmailDomain((string)$targetObj['directChannels'][$k], $nextDomain, $replaceDomains);
                        }
                    }
                }
                upsertSystemSetting($pdo, 'support_config', $targetObj);
            }
        }

        sendJson([
            'syncedToDb'   => true,
            'message'      => 'Website branding, logo, and domain settings saved permanently to cPanel MySQL.',
            'siteBranding' => $cleanBranding,
            'updatedBy'    => $admin['email'] ?? $admin['name'] ?? 'admin',
            'timestamp'    => date('c'),
        ]);
        break;

    case 'save_support_config':
    case 'save_config':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);
        $rawConfig = $input['config'] ?? ($input['supportConfig'] ?? ($_POST['config'] ?? null));
        if (!$rawConfig || !is_array($rawConfig)) {
            sendError('Invalid configuration object', 400);
        }

        $activeBranding = loadSystemSetting($pdo, 'site_branding');
        $activeDomain = normalizeDomainName($activeBranding['domainName'] ?? 'sterlingwealthbroker.com');

        // Preserve separation even if a client sends bundled { supportConfig, homepageCMS, siteBranding }
        if (isset($rawConfig['supportConfig']) && is_array($rawConfig['supportConfig'])) {
            if (isset($rawConfig['siteBranding']) && is_array($rawConfig['siteBranding'])) {
                $bundledBranding = $rawConfig['siteBranding'];
                $bundledBranding['domainName'] = normalizeDomainName($bundledBranding['domainName'] ?? $activeDomain);
                $activeDomain = $bundledBranding['domainName'];
                upsertSystemSetting($pdo, 'site_branding', $bundledBranding);
            }
            $cleanSupport = sanitizeSupportConfig($rawConfig['supportConfig'], $activeDomain);
            upsertSystemSetting($pdo, 'support_config', $cleanSupport);
            if (isset($rawConfig['homepageCMS']) && is_array($rawConfig['homepageCMS'])) {
                upsertSystemSetting($pdo, 'homepage_cms', $rawConfig['homepageCMS']);
            }
            sendJson([
                'syncedToDb' => true,
                'message'    => 'Institutional configuration saved permanently to cPanel MySQL.',
                'config'     => $cleanSupport,
                'updatedBy'  => $admin['email'] ?? $admin['name'] ?? 'admin',
                'timestamp'  => date('c'),
            ]);
        }

        $cleanSupport = sanitizeSupportConfig($rawConfig, $activeDomain);
        upsertSystemSetting($pdo, 'support_config', $cleanSupport);

        sendJson([
            'syncedToDb' => true,
            'message'    => 'Institutional support configuration, bank coordinates, and regional desks saved permanently to cPanel MySQL.',
            'config'     => $cleanSupport,
            'updatedBy'  => $admin['email'] ?? $admin['name'] ?? 'admin',
            'timestamp'  => date('c'),
        ]);
        break;

    case 'save_tier':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);
        $tierInput = $input['tier'] ?? $input;
        if (!is_array($tierInput)) {
            sendError('Invalid membership tier payload.', 400);
        }

        $rawId = strtolower(trim((string)($tierInput['id'] ?? '')));
        $tierId = preg_replace('/[^a-z0-9_-]/', '', $rawId);
        $name = trim((string)($tierInput['name'] ?? ''));
        $badge = trim((string)($tierInput['badge'] ?? 'Custom Tier'));
        $price = floatval($tierInput['price'] ?? 0);
        $period = trim((string)($tierInput['period'] ?? 'year'));
        $maxLoanLimit = floatval($tierInput['maxLoanLimit'] ?? 0);
        $aprDiscount = floatval($tierInput['aprDiscount'] ?? 0);
        $processingSLA = trim((string)($tierInput['processingSLA'] ?? '24 Hours'));
        $dedicatedBroker = !empty($tierInput['dedicatedBroker']) ? 1 : 0;
        $priorityUnderwriting = !empty($tierInput['priorityUnderwriting']) ? 1 : 0;
        $isPopular = !empty($tierInput['isPopular']) ? 1 : 0;

        if ($tierId === '' || $name === '' || $price < 0 || $maxLoanLimit <= 0) {
            sendError('Valid tier id, name, non-negative price, and positive maxLoanLimit are required.', 400);
        }

        $features = is_array($tierInput['features'] ?? null) ? array_values($tierInput['features']) : [];
        $allowedInstruments = is_array($tierInput['allowedInstruments'] ?? null) ? array_values($tierInput['allowedInstruments']) : [];
        $colorScheme = is_array($tierInput['colorScheme'] ?? null) ? $tierInput['colorScheme'] : [
            'accent' => '#f59e0b',
            'border' => 'border-amber-500/50',
            'bgGlow' => 'from-amber-500/10',
            'text'   => 'text-amber-400',
        ];

        $stmt = $pdo->prepare('
            INSERT INTO membership_tiers (
                id, name, badge, price, period, max_loan_limit, apr_discount,
                processing_sla, dedicated_broker, priority_underwriting,
                features_json, allowed_instruments_json, is_popular, color_scheme_json
            ) VALUES (
                :id, :name, :badge, :price, :period, :max_limit, :apr,
                :sla, :broker, :priority,
                :features, :instruments, :popular, :color
            )
            ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                badge = VALUES(badge),
                price = VALUES(price),
                period = VALUES(period),
                max_loan_limit = VALUES(max_loan_limit),
                apr_discount = VALUES(apr_discount),
                processing_sla = VALUES(processing_sla),
                dedicated_broker = VALUES(dedicated_broker),
                priority_underwriting = VALUES(priority_underwriting),
                features_json = VALUES(features_json),
                allowed_instruments_json = VALUES(allowed_instruments_json),
                is_popular = VALUES(is_popular),
                color_scheme_json = VALUES(color_scheme_json)
        ');

        $stmt->execute([
            ':id'          => $tierId,
            ':name'        => $name,
            ':badge'       => $badge,
            ':price'       => $price,
            ':period'      => $period,
            ':max_limit'   => $maxLoanLimit,
            ':apr'         => $aprDiscount,
            ':sla'         => $processingSLA,
            ':broker'      => $dedicatedBroker,
            ':priority'    => $priorityUnderwriting,
            ':features'    => json_encode($features, JSON_UNESCAPED_UNICODE),
            ':instruments' => json_encode($allowedInstruments, JSON_UNESCAPED_UNICODE),
            ':popular'     => $isPopular,
            ':color'       => json_encode($colorScheme, JSON_UNESCAPED_UNICODE),
        ]);

        $stmtFetch = $pdo->prepare('SELECT * FROM membership_tiers WHERE id = :id LIMIT 1');
        $stmtFetch->execute([':id' => $tierId]);
        $savedRow = $stmtFetch->fetch();

        sendJson([
            'syncedToDb' => true,
            'message'    => "Membership package '{$name}' saved permanently to cPanel MySQL.",
            'tier'       => $savedRow ? formatTierRow($savedRow) : $tierInput,
            'updatedBy'  => $admin['email'] ?? $admin['name'] ?? 'admin',
        ]);
        break;

    case 'delete_tier':
        requireMethod(['POST', 'DELETE']);
        $admin = requireAdminAuth($pdo);
        $tierId = trim((string)($input['tierId'] ?? ($_GET['tierId'] ?? ($_POST['tierId'] ?? ''))));
        if ($tierId === '') {
            sendError('tierId is required.', 400);
        }

        $totalTiers = (int)$pdo->query('SELECT COUNT(*) FROM membership_tiers')->fetchColumn();
        if ($totalTiers <= 1) {
            sendError('Cannot delete the final membership package. At least one tier must remain active.', 400);
        }

        $stmt = $pdo->prepare('DELETE FROM membership_tiers WHERE id = :id');
        $stmt->execute([':id' => $tierId]);

        sendJson([
            'syncedToDb'    => true,
            'deletedTierId' => $tierId,
            'deletedRows'   => $stmt->rowCount(),
            'message'       => 'Membership tier permanently deleted from cPanel MySQL.',
            'deletedBy'     => $admin['email'] ?? $admin['name'] ?? 'admin',
        ]);
        break;

    case 'approve_registration':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);
        $regId = trim((string)($input['registrationId'] ?? ($_POST['registrationId'] ?? '')));
        $notes = isset($input['notes']) ? trim((string)$input['notes']) : null;
        $reviewedBy = trim((string)($input['reviewedBy'] ?? ($admin['name'] ?? 'Chief Underwriter')));

        if ($regId === '') {
            sendError('registrationId is required.', 400);
        }

        $reviewedAt = date('Y-m-d H:i');

        $result = Database::transaction(static function (PDO $txPdo) use ($regId, $notes, $reviewedBy, $reviewedAt) {
            $stmtFetch = $txPdo->prepare('SELECT * FROM registration_applications WHERE id = :id LIMIT 1');
            $stmtFetch->execute([':id' => $regId]);
            $row = $stmtFetch->fetch();
            if (!$row) {
                return null;
            }

            $finalNotes = ($notes !== null && $notes !== '')
                ? $notes
                : 'KYC Dossier approved. Applicant granted full dashboard privileges.';

            $dossier = !empty($row['dossier_json']) ? json_decode((string)$row['dossier_json'], true) : [];
            if (is_array($dossier)) {
                $dossier['status'] = 'APPROVED';
                $dossier['notes'] = $finalNotes;
                $dossier['reviewedBy'] = $reviewedBy;
                $dossier['reviewedAt'] = $reviewedAt;
            }
            $dossierJson = json_encode($dossier, JSON_UNESCAPED_UNICODE);

            $stmtUpd = $txPdo->prepare('
                UPDATE registration_applications
                SET status = "APPROVED",
                    notes = :notes,
                    reviewed_by = :rby,
                    reviewed_at = :rat,
                    dossier_json = :djson
                WHERE id = :id
            ');
            $stmtUpd->execute([
                ':notes' => $finalNotes,
                ':rby'   => $reviewedBy,
                ':rat'   => $reviewedAt,
                ':djson' => $dossierJson,
                ':id'    => $regId,
            ]);

            if (!empty($row['user_id'])) {
                $txPdo->prepare('UPDATE users SET kyc_status = "VERIFIED" WHERE id = :uid')
                    ->execute([':uid' => $row['user_id']]);
            } elseif (!empty($row['email'])) {
                $txPdo->prepare('UPDATE users SET kyc_status = "VERIFIED" WHERE LOWER(email) = LOWER(:email)')
                    ->execute([':email' => $row['email']]);
            }

            return $row;
        });

        if ($result === null) {
            sendError('Registration dossier not found.', 404);
        }

        sendJson([
            'syncedToDb'     => true,
            'registrationId' => $regId,
            'status'         => 'APPROVED',
            'reviewedBy'     => $reviewedBy,
            'reviewedAt'     => $reviewedAt,
            'message'        => 'Registration KYC approved and saved to cPanel MySQL.',
        ]);
        break;

    case 'reject_registration':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);
        $regId = trim((string)($input['registrationId'] ?? ($_POST['registrationId'] ?? '')));
        $reason = trim((string)($input['notes'] ?? ($input['reason'] ?? '')));
        $reviewedBy = trim((string)($input['reviewedBy'] ?? ($admin['name'] ?? 'Compliance Desk')));

        if ($regId === '') {
            sendError('registrationId is required.', 400);
        }
        if ($reason === '') {
            $reason = 'Compliance verification incomplete. Additional documentation required.';
        }

        $reviewedAt = date('Y-m-d H:i');

        $result = Database::transaction(static function (PDO $txPdo) use ($regId, $reason, $reviewedBy, $reviewedAt) {
            $stmtFetch = $txPdo->prepare('SELECT * FROM registration_applications WHERE id = :id LIMIT 1');
            $stmtFetch->execute([':id' => $regId]);
            $row = $stmtFetch->fetch();
            if (!$row) {
                return null;
            }

            $dossier = !empty($row['dossier_json']) ? json_decode((string)$row['dossier_json'], true) : [];
            if (is_array($dossier)) {
                $dossier['status'] = 'REJECTED';
                $dossier['notes'] = $reason;
                $dossier['reviewedBy'] = $reviewedBy;
                $dossier['reviewedAt'] = $reviewedAt;
            }
            $dossierJson = json_encode($dossier, JSON_UNESCAPED_UNICODE);

            $stmtUpd = $txPdo->prepare('
                UPDATE registration_applications
                SET status = "REJECTED",
                    notes = :notes,
                    reviewed_by = :rby,
                    reviewed_at = :rat,
                    dossier_json = :djson
                WHERE id = :id
            ');
            $stmtUpd->execute([
                ':notes' => $reason,
                ':rby'   => $reviewedBy,
                ':rat'   => $reviewedAt,
                ':djson' => $dossierJson,
                ':id'    => $regId,
            ]);

            if (!empty($row['user_id'])) {
                $txPdo->prepare('UPDATE users SET kyc_status = "ACTION_REQUIRED" WHERE id = :uid')
                    ->execute([':uid' => $row['user_id']]);
            } elseif (!empty($row['email'])) {
                $txPdo->prepare('UPDATE users SET kyc_status = "ACTION_REQUIRED" WHERE LOWER(email) = LOWER(:email)')
                    ->execute([':email' => $row['email']]);
            }

            return $row;
        });

        if ($result === null) {
            sendError('Registration dossier not found.', 404);
        }

        sendJson([
            'syncedToDb'     => true,
            'registrationId' => $regId,
            'status'         => 'REJECTED',
            'reviewedBy'     => $reviewedBy,
            'reviewedAt'     => $reviewedAt,
            'message'        => 'Registration dossier marked rejected in cPanel MySQL.',
        ]);
        break;

    case 'stats':
        requireMethod(['GET']);
        $stats = [
            'totalUsers'        => (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn(),
            'totalLoans'        => (int)$pdo->query('SELECT COUNT(*) FROM loan_applications')->fetchColumn(),
            'pendingLoans'      => (int)$pdo->query('SELECT COUNT(*) FROM loan_applications WHERE status = "PENDING"')->fetchColumn(),
            'pendingKYC'        => (int)$pdo->query('SELECT COUNT(*) FROM vault_documents WHERE status = "PENDING_REVIEW"')->fetchColumn(),
            'totalCapital'      => (float)$pdo->query('SELECT COALESCE(SUM(total_active_capital), 0) FROM users')->fetchColumn(),
            'pendingUpgrades'   => (int)$pdo->query('SELECT COUNT(*) FROM membership_subscribers WHERE payment_status = "PENDING"')->fetchColumn(),
            'totalTransactions' => (int)$pdo->query('SELECT COUNT(*) FROM transactions')->fetchColumn(),
        ];
        sendJson(['stats' => $stats]);
        break;

    case 'delete_user_profile':
        requireMethod(['POST', 'DELETE']);
        $admin = requireAdminAuth($pdo);

        $registrationId = trim((string)($input['registrationId'] ?? ($_POST['registrationId'] ?? '')));
        $subscriberId   = trim((string)($input['subscriberId'] ?? ($_POST['subscriberId'] ?? '')));
        $userId         = trim((string)($input['userId'] ?? ($_POST['userId'] ?? '')));
        $email          = trim(strtolower((string)($input['email'] ?? ($_POST['email'] ?? ''))));

        if ($registrationId === '' && $subscriberId === '' && $userId === '' && $email === '') {
            sendError('At least one identifier (registrationId, subscriberId, userId, or email) is required.', 400);
        }

        // Resolve linked userId and email from existing tables if only partial identifier provided
        if ($registrationId !== '') {
            $stmtReg = $pdo->prepare('SELECT user_id, email FROM registration_applications WHERE id = :id LIMIT 1');
            $stmtReg->execute([':id' => $registrationId]);
            $regRow = $stmtReg->fetch();
            if ($regRow) {
                if ($userId === '' && !empty($regRow['user_id'])) {
                    $userId = (string)$regRow['user_id'];
                }
                if ($email === '' && !empty($regRow['email'])) {
                    $email = strtolower((string)$regRow['email']);
                }
            }
        }

        if ($subscriberId !== '') {
            $stmtSub = $pdo->prepare('SELECT user_id, email FROM membership_subscribers WHERE id = :id LIMIT 1');
            $stmtSub->execute([':id' => $subscriberId]);
            $subRow = $stmtSub->fetch();
            if ($subRow) {
                if ($userId === '' && !empty($subRow['user_id'])) {
                    $userId = (string)$subRow['user_id'];
                }
                if ($email === '' && !empty($subRow['email'])) {
                    $email = strtolower((string)$subRow['email']);
                }
            }
        }

        if ($userId === '' && $email !== '') {
            $stmtFindUser = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = :email LIMIT 1');
            $stmtFindUser->execute([':email' => $email]);
            $userRow = $stmtFindUser->fetch();
            if ($userRow && !empty($userRow['id'])) {
                $userId = (string)$userRow['id'];
            }
        }

        if ($email === '' && $userId !== '') {
            $stmtFindEmail = $pdo->prepare('SELECT email FROM users WHERE id = :uid LIMIT 1');
            $stmtFindEmail->execute([':uid' => $userId]);
            $userRow = $stmtFindEmail->fetch();
            if ($userRow && !empty($userRow['email'])) {
                $email = strtolower((string)$userRow['email']);
            }
        }

        $uploadsBase = realpath(__DIR__ . '/../uploads');
        $filesToUnlink = [];

        if ($userId !== '') {
            $stmtDocFiles = $pdo->prepare('SELECT file_path FROM vault_documents WHERE user_id = :uid AND file_path IS NOT NULL');
            $stmtDocFiles->execute([':uid' => $userId]);
            foreach ($stmtDocFiles->fetchAll() as $row) {
                if (!empty($row['file_path'])) {
                    $filesToUnlink[] = (string)$row['file_path'];
                }
            }

            $stmtWireFiles = $pdo->prepare('SELECT receipt_file_path FROM wire_proofs WHERE user_id = :uid AND receipt_file_path IS NOT NULL');
            $stmtWireFiles->execute([':uid' => $userId]);
            foreach ($stmtWireFiles->fetchAll() as $row) {
                if (!empty($row['receipt_file_path'])) {
                    $filesToUnlink[] = (string)$row['receipt_file_path'];
                }
            }
        }

        $pdo->beginTransaction();
        try {
            if ($registrationId !== '') {
                $pdo->prepare('DELETE FROM registration_applications WHERE id = :id')->execute([':id' => $registrationId]);
            }
            if ($email !== '') {
                $pdo->prepare('DELETE FROM registration_applications WHERE LOWER(email) = :email')->execute([':email' => $email]);
            }
            if ($userId !== '') {
                $pdo->prepare('DELETE FROM registration_applications WHERE user_id = :uid')->execute([':uid' => $userId]);
            }

            if ($subscriberId !== '') {
                $pdo->prepare('DELETE FROM membership_subscribers WHERE id = :id')->execute([':id' => $subscriberId]);
            }
            if ($userId !== '') {
                $pdo->prepare('DELETE FROM membership_subscribers WHERE user_id = :uid')->execute([':uid' => $userId]);
            }
            if ($email !== '') {
                $pdo->prepare('DELETE FROM membership_subscribers WHERE LOWER(email) = :email')->execute([':email' => $email]);
            }

            if ($userId !== '') {
                $pdo->prepare('DELETE FROM vault_documents WHERE user_id = :uid')->execute([':uid' => $userId]);
                $pdo->prepare('DELETE FROM wire_proofs WHERE user_id = :uid')->execute([':uid' => $userId]);
                $pdo->prepare('DELETE FROM loan_applications WHERE user_id = :uid')->execute([':uid' => $userId]);
                $pdo->prepare('DELETE FROM transactions WHERE user_id = :uid')->execute([':uid' => $userId]);
                $pdo->prepare('DELETE FROM broker_messages WHERE user_id = :uid')->execute([':uid' => $userId]);
            }
            if ($email !== '') {
                $pdo->prepare('DELETE FROM loan_applications WHERE LOWER(applicant_email) = :email')->execute([':email' => $email]);
            }

            $deletedUserRows = 0;
            if ($userId !== '') {
                $stmtDelUser = $pdo->prepare('DELETE FROM users WHERE id = :uid');
                $stmtDelUser->execute([':uid' => $userId]);
                $deletedUserRows += $stmtDelUser->rowCount();
            }
            if ($email !== '') {
                $stmtDelUserEmail = $pdo->prepare('DELETE FROM users WHERE LOWER(email) = :email');
                $stmtDelUserEmail->execute([':email' => $email]);
                $deletedUserRows += $stmtDelUserEmail->rowCount();
            }

            $pdo->commit();

            if ($uploadsBase !== false) {
                foreach ($filesToUnlink as $relPath) {
                    $candidate = realpath(__DIR__ . '/../' . ltrim($relPath, '/'));
                    if ($candidate !== false && strpos($candidate, $uploadsBase . DIRECTORY_SEPARATOR) === 0 && is_file($candidate)) {
                        @unlink($candidate);
                    }
                }
            }

            sendJson([
                'syncedToDb'      => true,
                'message'         => 'User profile, registration, and KYC records permanently deleted from cPanel MySQL.',
                'deleted'         => true,
                'deletedUserId'   => $userId !== '' ? $userId : null,
                'deletedEmail'    => $email !== '' ? $email : null,
                'deletedUsersRow' => $deletedUserRows,
                'deletedByAdmin'  => $admin['email'] ?? $admin['name'] ?? 'admin',
            ]);
        } catch (Exception $e) {
            $pdo->rollBack();
            error_log('delete_user_profile error: ' . $e->getMessage());
            sendError('Failed to delete user profile from server.', 500);
        }
        break;

    default:
        sendError('Invalid action parameter', 400);
        break;
}
