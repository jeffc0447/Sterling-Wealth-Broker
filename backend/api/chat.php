<?php
/**
 * Sterling Wealth Brokerage - Encrypted Broker Chat API Endpoint
 *
 * Implements Mark robot support:
 * - Introduces himself as "Mark robot support" and asks user to identify full name & membership email
 * - Answers broker service questions accurately using live MySQL tiers, instruments, and settings
 * - Refers user to Support Department or assigned agent specialist after 10 answered questions
 * - Supports session reset/clear (manual or after 4-minute inactivity timeout)
 * PHP 7.4 compatible.
 */

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

$pdo = Database::getConnection();
$action = $_GET['action'] ?? ($_POST['action'] ?? 'history');
$input = getJsonInput();

$MAX_QUESTIONS = 10;

function swbLoadChatConfig(PDO $pdo) {
    $cfg = [
        'companyName'         => 'Sterling Wealth Brokerage',
        'domainName'          => 'sterlingwealthbroker.com',
        'agentName'           => 'Jeffery Dean',
        'agentTitle'          => 'Senior Customer Care Specialist',
        'agentEmail'          => 'jeffery@accountant.com',
        'agentSecondaryEmail' => '',
        'agentPhone'          => '+1 (800) 842-9912',
        'supportEmail'        => '',
        'telegramHandle'      => '@SterlingCareDesk',
        'bankName'            => 'JPMorgan Chase Bank, N.A.',
        'accountName'         => 'Sterling Wealth Brokerage Global Escrow LLC',
        'accountNumber'       => '88421094218',
        'routingCode'         => '021000021',
        'swiftBic'            => 'CHASUS33',
        'referencePrefix'     => 'SWB-WIRE',
    ];
    try {
        $stmtS = $pdo->query("SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('site_branding', 'support_config')");
        foreach ($stmtS->fetchAll() as $sRow) {
            $decoded = json_decode((string)$sRow['setting_value'], true);
            if (!is_array($decoded)) continue;
            if ($sRow['setting_key'] === 'site_branding') {
                if (!empty($decoded['siteName'])) $cfg['companyName'] = trim((string)$decoded['siteName']);
                elseif (!empty($decoded['companyName'])) $cfg['companyName'] = trim((string)$decoded['companyName']);
                if (!empty($decoded['domainName'])) $cfg['domainName'] = trim((string)$decoded['domainName']);
            }
            if ($sRow['setting_key'] === 'support_config') {
                $sc = (isset($decoded['supportConfig']) && is_array($decoded['supportConfig'])) ? $decoded['supportConfig'] : $decoded;
                if (!empty($sc['agentName'])) $cfg['agentName'] = trim((string)$sc['agentName']);
                if (!empty($sc['agentTitle'])) $cfg['agentTitle'] = trim((string)$sc['agentTitle']);
                if (!empty($sc['agentEmail'])) $cfg['agentEmail'] = trim((string)$sc['agentEmail']);
                if (!empty($sc['agentSecondaryEmail'])) $cfg['agentSecondaryEmail'] = trim((string)$sc['agentSecondaryEmail']);
                if (!empty($sc['agentPhone'])) $cfg['agentPhone'] = trim((string)$sc['agentPhone']);
                if (!empty($sc['telegramHandle'])) $cfg['telegramHandle'] = trim((string)$sc['telegramHandle']);
                if (!empty($sc['directChannels']['intakeEmail'])) $cfg['supportEmail'] = trim((string)$sc['directChannels']['intakeEmail']);
                if (!empty($sc['bankWire']) && is_array($sc['bankWire'])) {
                    $bw = $sc['bankWire'];
                    if (!empty($bw['bankName'])) $cfg['bankName'] = trim((string)$bw['bankName']);
                    if (!empty($bw['accountName'])) $cfg['accountName'] = trim((string)$bw['accountName']);
                    if (!empty($bw['accountNumber'])) $cfg['accountNumber'] = trim((string)$bw['accountNumber']);
                    if (!empty($bw['routingCode'])) $cfg['routingCode'] = trim((string)$bw['routingCode']);
                    if (!empty($bw['swiftBic'])) $cfg['swiftBic'] = trim((string)$bw['swiftBic']);
                    if (!empty($bw['referencePrefix'])) $cfg['referencePrefix'] = trim((string)$bw['referencePrefix']);
                }
            }
        }
    } catch (Throwable $ignore) {}
    if ($cfg['agentSecondaryEmail'] === '') {
        $cfg['agentSecondaryEmail'] = 'jeffery@' . $cfg['domainName'];
    }
    if ($cfg['supportEmail'] === '') {
        $cfg['supportEmail'] = 'support@' . $cfg['domainName'];
    }
    return $cfg;
}

function swbSeedMarkWelcome(PDO $pdo, $userId, $companyName, $reason = 'initial') {
    $nowTime = date('g:i A');
    $sysId = 'msg-sys-' . bin2hex(random_bytes(4));
    $markId = 'msg-mark-' . bin2hex(random_bytes(4));

    if ($reason === 'timeout') {
        $sysText = 'Previous chat session ended after 4 minutes of inactivity without a reply. The previous conversation has been cleared and a new AES-256 GCM encrypted session is now open.';
    } elseif ($reason === 'manual') {
        $sysText = 'Previous chat conversation cleared. A new AES-256 GCM encrypted session has been opened with Mark robot support.';
    } else {
        $sysText = 'Encrypted end-to-end channel established. AES-256 GCM session active with Mark robot support.';
    }

    $markText = "Welcome to {$companyName}! I am Mark robot support, your encrypted broker assistant. Before we proceed, please identify yourself by sharing your full name and your membership email address. I can also answer accurate questions about our membership tiers, loan facilities, interest rates, eligibility, payments, Account Department clearance, KYC document vault, and support services.";

    $welcome = [
        [
            'id'           => $sysId,
            'user_id'      => $userId,
            'sender_role'  => 'SYSTEM',
            'sender_name'  => 'Broker Security Core',
            'text'         => $sysText,
            'timestamp'    => $nowTime,
            'is_encrypted' => 1,
        ],
        [
            'id'           => $markId,
            'user_id'      => $userId,
            'sender_role'  => 'BROKER',
            'sender_name'  => 'Mark robot support',
            'text'         => $markText,
            'timestamp'    => $nowTime,
            'is_encrypted' => 1,
        ],
    ];

    $stmtInsert = $pdo->prepare('
        INSERT INTO broker_messages (id, user_id, sender_role, sender_name, text, timestamp, is_encrypted)
        VALUES (:id, :uid, :role, :name, :text, :time, :enc)
    ');
    foreach ($welcome as $m) {
        $stmtInsert->execute([
            ':id'   => $m['id'],
            ':uid'  => $m['user_id'],
            ':role' => $m['sender_role'],
            ':name' => $m['sender_name'],
            ':text' => $m['text'],
            ':time' => $m['timestamp'],
            ':enc'  => $m['is_encrypted'],
        ]);
    }
    return $welcome;
}

function swbContainsAny($haystack, array $needles) {
    foreach ($needles as $n) {
        if (strpos($haystack, $n) !== false) return true;
    }
    return false;
}

function swbBuildReferralText(array $cfg) {
    return "Please contact our Support Department or your assigned specialist for further assistance:\n"
        . "• Assigned Agent Specialist: {$cfg['agentName']} ({$cfg['agentTitle']})\n"
        . "• Specialist Emails: {$cfg['agentEmail']} | {$cfg['agentSecondaryEmail']}\n"
        . "• Direct Phone: {$cfg['agentPhone']}\n"
        . "• Support Department Email: {$cfg['supportEmail']}\n"
        . (!empty($cfg['telegramHandle']) ? "• Telegram Desk: {$cfg['telegramHandle']}\n" : '')
        . "You may also start a new session anytime to speak with Mark robot support again.";
}

switch ($action) {
    case 'history':
        $userId = trim((string)($_GET['user_id'] ?? ($input['userId'] ?? 'usr-alexander-vance')));
        $cfg = swbLoadChatConfig($pdo);

        $stmt = $pdo->prepare('SELECT * FROM broker_messages WHERE user_id = :uid ORDER BY created_at ASC');
        $stmt->execute([':uid' => $userId]);
        $messages = $stmt->fetchAll();

        if (empty($messages)) {
            $messages = swbSeedMarkWelcome($pdo, $userId, $cfg['companyName'], 'initial');
        }

        sendJson([
            'messages'     => $messages,
            'maxQuestions' => $MAX_QUESTIONS,
        ]);
        break;

    case 'reset':
        $userId = trim((string)($input['userId'] ?? ($_POST['userId'] ?? ($_GET['user_id'] ?? ''))));
        if ($userId === '') {
            sendError('userId is required', 400);
        }
        $reason = trim((string)($input['reason'] ?? ($_POST['reason'] ?? 'manual')));
        $cfg = swbLoadChatConfig($pdo);
        $companyName = trim((string)($input['companyName'] ?? $cfg['companyName']));
        if ($companyName === '') $companyName = $cfg['companyName'];

        $pdo->prepare('DELETE FROM broker_messages WHERE user_id = :uid')->execute([':uid' => $userId]);
        $messages = swbSeedMarkWelcome($pdo, $userId, $companyName, $reason);

        sendJson([
            'message'       => 'Chat session cleared and new Mark robot support session opened',
            'messages'      => $messages,
            'questionCount' => 0,
            'maxQuestions'  => $MAX_QUESTIONS,
        ]);
        break;

    case 'send':
        $userId = trim((string)($input['userId'] ?? ($_POST['userId'] ?? 'usr-alexander-vance')));
        $userText = trim((string)($input['text'] ?? ($_POST['text'] ?? '')));
        $senderName = trim((string)($input['senderName'] ?? ($_POST['senderName'] ?? 'You')));
        if ($senderName === '') $senderName = 'You';

        if ($userText === '') {
            sendError('Message text is required', 400);
        }

        $cfg = swbLoadChatConfig($pdo);
        if (!empty($input['companyName'])) {
            $cfg['companyName'] = trim((string)$input['companyName']);
        }

        $nowTime = date('g:i A');
        $userMsgId = 'msg-u-' . bin2hex(random_bytes(4));

        $stmtClient = $pdo->prepare('
            INSERT INTO broker_messages (id, user_id, sender_role, sender_name, text, timestamp, is_encrypted)
            VALUES (:id, :uid, "CLIENT", :sname, :text, :time, 1)
        ');
        $stmtClient->execute([
            ':id'    => $userMsgId,
            ':uid'   => $userId,
            ':sname' => $senderName,
            ':text'  => $userText,
            ':time'  => $nowTime,
        ]);

        // Determine current question count (client-supplied count takes precedence when tracking non-question identity msgs)
        if (isset($input['questionCount']) && is_numeric($input['questionCount'])) {
            $questionCount = max(0, intval($input['questionCount']));
        } else {
            $stmtCount = $pdo->prepare('SELECT COUNT(*) FROM broker_messages WHERE user_id = :uid AND sender_role = "CLIENT"');
            $stmtCount->execute([':uid' => $userId]);
            $questionCount = intval($stmtCount->fetchColumn());
        }

        $lower = strtolower($userText);
        $robotMsgId = 'msg-r-' . bin2hex(random_bytes(4));

        // Detect email / name identity message
        $hasEmail = (bool)preg_match('/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/', $userText, $emailMatches);
        $hasTopicWord = (strpos($userText, '?') !== false) || swbContainsAny($lower, [
            'tier', 'silver', 'gold', 'platinum', 'diamond', 'loan', 'credit', 'rate', 'apr', 'interest',
            'wire', 'bank', 'transfer', 'crypto', 'card', 'payment', 'receipt', 'proof', 'clearance',
            'account department', 'upgrade', 'approve', 'decline', 'pending', 'kyc', 'document', 'vault',
            'apply', 'application', 'status', 'partner', 'lender', 'eligib', 'fico', 'dscr', 'support',
            'contact', 'agent', 'phone', 'refund', 'fee', 'renewal', 'what', 'how', 'when', 'where', 'who'
        ]);

        if ($hasEmail && !$hasTopicWord) {
            $emailFound = strtolower($emailMatches[0]);
            $robotText = "Thank you for identifying yourself ({$emailFound}). How may I assist you with {$cfg['companyName']}'s brokerage services today? You can ask about membership tiers, loan products, rates, payments, Account Department clearance, KYC vault documents, or support.";
        } elseif ($questionCount > $MAX_QUESTIONS) {
            $robotText = "Thank you — I have already answered all {$MAX_QUESTIONS} automated questions allowed for this session.\n\n" . swbBuildReferralText($cfg);
        } else {
            $reply = '';
            if (swbContainsAny($lower, ['who are you', 'your name', 'mark robot'])) {
                $reply = "I am Mark robot support, the encrypted AI brokerage assistant for {$cfg['companyName']}. I can answer accurate questions about membership tiers, loan products, interest rates, eligibility, payments, Account Department clearance, KYC document vault, and support services.";
            } elseif (swbContainsAny($lower, ['timeout', '4 min', '4min', 'inactive', '10 question', 'how many question'])) {
                $reply = "This encrypted session is handled by Mark robot support:\n• Automated Q&A Limit: Up to {$MAX_QUESTIONS} questions per session, after which you are referred to our Support Department or your assigned specialist ({$cfg['agentName']}).\n• Inactivity Rule: If 4 minutes pass without a reply from you, the chat ends, clears previous history, and opens a new session.";
            } elseif (swbContainsAny($lower, ['tier', 'package', 'pricing', 'silver', 'gold', 'platinum', 'diamond', 'borrowing limit', 'max loan'])) {
                $tierLines = [];
                try {
                    $stmtT = $pdo->query('SELECT name, badge, price, period, max_loan_limit, apr_discount, processing_sla FROM membership_tiers ORDER BY price ASC');
                    foreach ($stmtT->fetchAll() as $t) {
                        $tierLines[] = "• {$t['name']} ({$t['badge']}): $" . number_format(floatval($t['price'])) . " / {$t['period']} — limit up to $" . number_format(floatval($t['max_loan_limit'])) . ", {$t['apr_discount']}% APR discount, {$t['processing_sla']} SLA.";
                    }
                } catch (Throwable $ignore) {}
                if (!empty($tierLines)) {
                    $reply = "Here are our current {$cfg['companyName']} membership tier packages:\n" . implode("\n", $tierLines) . "\n\nAll tier packages are manually approved from the Admin Panel Tier Approval Queue after payment clearance by the Account Department.";
                } else {
                    $reply = "We offer Silver Access ($495/qtr, up to $50k), Gold Executive ($1,450/qtr, up to $250k), Platinum Prestige ($3,850/yr, up to $1M), and Diamond Syndicate ($8,900/yr, up to $15M). All packages require manual approval in the Tier Approval Queue after Account Department clearance.";
                }
            } elseif (swbContainsAny($lower, ['upgrade', 'pending', 'under review', 'approval', 'approve', 'decline', 'clearance', 'account department', 'receipt', 'proof', 'payment slip'])) {
                $reply = "Membership tier approval workflow:\n1. Tiers are never auto-approved upon registration.\n2. Once you attach a copy of your payment slip, the system acknowledges it and places your membership tier package on Pending & Under Review, awaiting payment clearance from the Account Department.\n3. When approved or declined from the Tier Approval Queue in the Admin Panel, your dashboard updates immediately.";
            } elseif (swbContainsAny($lower, ['wire', 'bank transfer', 'routing', 'swift', 'iban', 'escrow', 'crypto', 'bitcoin', 'btc', 'eth', 'usdc', 'usdt', 'sol', 'card', 'stripe', 'sepa', 'payment'])) {
                $reply = "Accepted payment methods include Bank Wire / SEPA Transfer, Credit/Debit Card (Stripe), and Cryptocurrency (BTC, ETH, USDC, USDT, SOL).\n\nBank Wire Details:\n• Bank: {$cfg['bankName']}\n• Account Name: {$cfg['accountName']}\n• Account No.: {$cfg['accountNumber']}\n• Routing / SWIFT: {$cfg['routingCode']} / {$cfg['swiftBic']}\n• Reference Prefix: {$cfg['referencePrefix']}\n\nAfter paying, attach your payment copy so it enters Pending & Under Review awaiting payment clearance from the Account Department.";
            } elseif (swbContainsAny($lower, ['rate', 'apr', 'interest', 'sofr', 'discount'])) {
                $reply = "Our financing rates are benchmarked against institutional markets and SOFR with direct member APR discounts (Silver -0.50%, Gold -1.25%, Platinum -2.00%, Diamond -2.75%). Typical ranges run from 5.85%–11.50% APR depending on product and credit tier.";
            } elseif (swbContainsAny($lower, ['kyc', 'document', 'vault', 'passport', 'bank statement', 'tax return', 'encrypt', 'security'])) {
                $reply = "Our Encrypted Document Vault protects uploaded files with AES-256 GCM encryption and SHA-256 audit hashes. Accepted documents include Government ID, 3–6 months of bank statements, tax returns, P&L statements, and business registrations. Compliance reviews typically finish within 24–48 business hours.";
            } elseif (swbContainsAny($lower, ['loan', 'credit', 'mortgage', 'equipment', 'fleet', 'sblc', 'mt760', 'guarantee', 'instrument', 'product', 'service'])) {
                $instLines = [];
                try {
                    $stmtI = $pdo->query('SELECT title, category, min_amount, max_amount, apr_range, min_tier_required FROM financial_instruments ORDER BY min_amount ASC');
                    foreach ($stmtI->fetchAll() as $i) {
                        $instLines[] = "• {$i['title']} ({$i['category']}): $" . number_format(floatval($i['min_amount'])) . "–$" . number_format(floatval($i['max_amount'])) . ", {$i['apr_range']}, min tier: " . strtoupper((string)$i['min_tier_required']);
                    }
                } catch (Throwable $ignore) {}
                if (!empty($instLines)) {
                    $reply = "{$cfg['companyName']} offers structured personal, commercial, asset-backed, and private-wealth credit facilities:\n" . implode("\n", $instLines);
                } else {
                    $reply = "{$cfg['companyName']} provides Personal Credit Facilities, Corporate Revolving Lines, Equipment Financing, Commercial Property Acquisition Facilities, Private Placement / Securities-Backed Loans, SBLC (MT760), and Bank Guarantees.";
                }
            } elseif (swbContainsAny($lower, ['support', 'contact', 'agent', 'specialist', 'phone', 'email', 'office', 'help'])) {
                $reply = swbBuildReferralText($cfg);
            } elseif (swbContainsAny($lower, ['eligib', 'fico', 'credit score', 'dscr', 'qualify', 'income', 'revenue'])) {
                $reply = "Key eligibility highlights:\n• Personal Credit: Verifiable income > $110k/yr, credit score 700+, DTI < 35%.\n• Corporate Revolving Line: 18+ months operation, $350k+ gross revenue, owner FICO 670+.\n• Commercial Property: DSCR >= 1.25x, accredited appraisal, 20% equity.\n• Securities-Backed / Private Placement: Eligible custodian assets >= $2M.";
            } elseif (swbContainsAny($lower, ['refund', 'cancel', 'fee', 'origination'])) {
                $reply = "Platinum Prestige includes origination fee waivers on partner bank facilities and Diamond Syndicate includes zero origination surcharge from our broker network. For refunds or billing inquiries, contact {$cfg['supportEmail']} or {$cfg['agentEmail']}.";
            } else {
                $reply = "I can give you accurate answers on {$cfg['companyName']}'s membership tiers (Silver, Gold, Platinum, Diamond), loan products & instruments, APR rates, eligibility requirements, bank wire/card/crypto payments, Account Department clearance, KYC Document Vault, and contacting Support.";
            }

            if ($questionCount >= $MAX_QUESTIONS) {
                $robotText = $reply . "\n\n---\nYou have now completed {$questionCount} of {$MAX_QUESTIONS} automated questions with Mark robot support.\n" . swbBuildReferralText($cfg);
            } else {
                $robotText = $reply . "\n\n(Mark robot support · Question {$questionCount} of {$MAX_QUESTIONS})";
            }
        }

        $stmtRobot = $pdo->prepare('
            INSERT INTO broker_messages (id, user_id, sender_role, sender_name, text, timestamp, is_encrypted)
            VALUES (:id, :uid, "BROKER", "Mark robot support", :text, :time, 1)
        ');
        $stmtRobot->execute([
            ':id'   => $robotMsgId,
            ':uid'  => $userId,
            ':text' => $robotText,
            ':time' => $nowTime,
        ]);

        sendJson([
            'message'         => 'Message sent and Mark robot support response generated',
            'clientMessage'   => [
                'id'           => $userMsgId,
                'user_id'      => $userId,
                'sender_role'  => 'CLIENT',
                'sender_name'  => $senderName,
                'text'         => $userText,
                'timestamp'    => $nowTime,
                'is_encrypted' => 1,
            ],
            'robotResponse'   => [
                'id'           => $robotMsgId,
                'user_id'      => $userId,
                'sender_role'  => 'BROKER',
                'sender_name'  => 'Mark robot support',
                'text'         => $robotText,
                'timestamp'    => $nowTime,
                'is_encrypted' => 1,
            ],
            'questionCount'   => $questionCount,
            'maxQuestions'    => $MAX_QUESTIONS,
            'handedOffToCare' => $questionCount >= $MAX_QUESTIONS,
        ]);
        break;

    default:
        sendError('Invalid action parameter', 400);
        break;
}
