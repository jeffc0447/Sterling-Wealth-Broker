<?php
/**
 * Sterling Wealth Brokerage - Checkout & Settlement API Endpoint
 * Handles Multi-Rail Checkout (Card, Wire Transfer, Crypto) and Logs to MySQL
 */

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/mailer.php';

$pdo = Database::getConnection();
Database::ensureRuntimeSchema($pdo);
$action = $_GET['action'] ?? ($_POST['action'] ?? 'process');
$input = getJsonInput();

switch ($action) {
    case 'process':
        $userId = $input['userId'] ?? ($_POST['userId'] ?? null);
        $userName = $input['userName'] ?? ($_POST['userName'] ?? 'Valued Client');
        $tierId = $input['tierId'] ?? ($_POST['tierId'] ?? 'gold');
        $tierName = $input['tierName'] ?? ($_POST['tierName'] ?? 'Gold Executive');
        $amount = floatval($input['amount'] ?? ($_POST['amount'] ?? 12500.00));
        $paymentMethod = $input['paymentMethod'] ?? ($_POST['paymentMethod'] ?? 'BANK_WIRE');
        $billingAddress = $input['billingAddress'] ?? ($_POST['billingAddress'] ?? []);
        $cardLast4 = $input['cardLast4'] ?? ($_POST['cardLast4'] ?? null);
        $cryptoDetails = $input['cryptoDetails'] ?? ($_POST['cryptoDetails'] ?? null);
        $wireProof = $input['wireProof'] ?? ($_POST['wireProof'] ?? null);
        $rawProofAttachment = $input['proofAttachmentName'] ?? ($_POST['proofAttachmentName'] ?? null);
        $resolvedProofFile = (is_array($wireProof) && !empty($wireProof['receiptFileName']))
            ? trim((string)$wireProof['receiptFileName'])
            : (is_string($rawProofAttachment) && trim($rawProofAttachment) !== '' ? trim($rawProofAttachment) : null);

        if (!$userId || $amount <= 0) {
            sendError('Invalid checkout request payload', 400);
        }

        $txId = 'tx-' . bin2hex(random_bytes(6));
        $invoiceNumber = 'INV-SWB-' . date('Y') . '-' . rand(1000, 9999);
        $dateNow = date('Y-m-d H:i:s');
        $txHash = $input['txHash'] ?? ('SWB-SETTLE-' . bin2hex(random_bytes(4)));

        // Transactions are staged as PROCESSING / PENDING for manual admin verification per broker protocol
        $txStatus = 'PROCESSING';

        $stmtTx = $pdo->prepare('
            INSERT INTO transactions (
                id, invoice_number, user_id, user_name, tier_id, tier_name,
                amount, currency, payment_method, status, date, tx_hash,
                crypto_details_json, billing_address_json, card_last4
            ) VALUES (
                :id, :invoice, :uid, :uname, :tid, :tname,
                :amount, "USD", :method, :status, :date, :txhash,
                :crypto, :billing, :card
            )
        ');

        $stmtTx->execute([
            ':id'      => $txId,
            ':invoice' => $invoiceNumber,
            ':uid'     => $userId,
            ':uname'   => $userName,
            ':tid'     => $tierId,
            ':tname'   => $tierName,
            ':amount'  => $amount,
            ':method'  => $paymentMethod,
            ':status'  => $txStatus,
            ':date'    => $dateNow,
            ':txhash'  => $txHash,
            ':crypto'  => $cryptoDetails ? json_encode($cryptoDetails) : null,
            ':billing' => json_encode($billingAddress),
            ':card'    => $cardLast4
        ]);

        // If Bank Wire Proof is attached, save to wire_proofs table
        $wireId = null;
        if ($wireProof && is_array($wireProof)) {
            $wireId = 'wire-' . bin2hex(random_bytes(4));
            $stmtWire = $pdo->prepare('
                INSERT INTO wire_proofs (
                    id, transaction_id, user_id, wire_reference_number, remitter_name,
                    remitter_bank, receipt_file_name, receipt_file_size, submission_date,
                    customer_care_notified, notified_agent_email, status
                ) VALUES (
                    :id, :tx_id, :uid, :ref, :remitter,
                    :bank, :file_name, :file_size, :sub_date,
                    1, "jeffery@accountant.com", "PENDING"
                )
            ');

            $stmtWire->execute([
                ':id'        => $wireId,
                ':tx_id'     => $txId,
                ':uid'       => $userId,
                ':ref'       => $wireProof['wireReferenceNumber'] ?? ('REF-' . rand(10000, 99999)),
                ':remitter'  => $wireProof['remitterName'] ?? $userName,
                ':bank'      => $wireProof['remitterBank'] ?? 'Bank of America',
                ':file_name' => $wireProof['receiptFileName'] ?? 'Wire_Remittance_Advice.pdf',
                ':file_size' => $wireProof['receiptFileSize'] ?? '1.2 MB',
                ':sub_date'  => date('Y-m-d H:i:s')
            ]);
        }

        // Create or update Membership Subscriber entry staged for manual Admin approval
        $subId = 'sub-' . bin2hex(random_bytes(4));
        $reqId = 'REQ-' . rand(1000, 9999) . '-MEMB';

        $stmtSub = $pdo->prepare('
            INSERT INTO membership_subscribers (
                id, user_id, name, email, request_id, membership_tier_id,
                membership_tier_name, requested_tier_id, requested_tier_name,
                payment_status, approval_status, proof_status, proof_attachment_name, date_joined,
                amount_paid, currency, payment_method, transaction_id,
                billing_address_json, card_last4, assigned_care_agent, assigned_care_email, payment_receipt_note, wire_proof_json
            ) VALUES (
                :id, :uid, :name, :email, :req_id, :current_tier,
                :current_tname, :req_tier, :req_tname,
                "PENDING", "AWAITING_PAYMENT_VERIFICATION", :proof_status, :proof_file, :joined,
                :amt, "USD", :method, :tx_id,
                :billing, :card, "Jeffery Dean", "jeffery@accountant.com", :receipt_note, :wire_json
            )
        ');

        $activeDomain = 'sterlingwealthbroker.com';
        $careAgentName = 'Jeffery Dean';
        $careAgentEmail = 'jeffery@accountant.com';
        $careAgentSecondaryEmail = '';
        try {
            $stmtSettings = $pdo->query("SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('site_branding', 'support_config')");
            foreach ($stmtSettings->fetchAll() as $sRow) {
                $decoded = json_decode((string)$sRow['setting_value'], true);
                if (!is_array($decoded)) continue;
                if ($sRow['setting_key'] === 'site_branding' && !empty($decoded['domainName'])) {
                    $activeDomain = trim((string)$decoded['domainName']);
                }
                if ($sRow['setting_key'] === 'support_config') {
                    $sc = (isset($decoded['supportConfig']) && is_array($decoded['supportConfig'])) ? $decoded['supportConfig'] : $decoded;
                    if (!empty($sc['agentName'])) $careAgentName = trim((string)$sc['agentName']);
                    if (!empty($sc['agentEmail'])) $careAgentEmail = trim((string)$sc['agentEmail']);
                    if (!empty($sc['agentSecondaryEmail'])) $careAgentSecondaryEmail = trim((string)$sc['agentSecondaryEmail']);
                }
            }
        } catch (Throwable $ignore) {}
        if ($careAgentSecondaryEmail === '') {
            $careAgentSecondaryEmail = 'jeffery@' . $activeDomain;
        }

        $stmtUser = $pdo->prepare('SELECT email, membership_tier_id FROM users WHERE id = :uid LIMIT 1');
        $stmtUser->execute([':uid' => $userId]);
        $userRow = $stmtUser->fetch();
        $userEmail = $userRow['email'] ?? ('client@' . $activeDomain);
        $currentTierId = !empty($userRow['membership_tier_id']) ? $userRow['membership_tier_id'] : null;

        if ($currentTierId === null) {
            $stmtMarkPending = $pdo->prepare('UPDATE users SET membership_status = "PENDING_REVIEW" WHERE id = :uid AND membership_tier_id IS NULL');
            $stmtMarkPending->execute([':uid' => $userId]);
        }

        $receiptNote = $resolvedProofFile
            ? "Payment copy ({$resolvedProofFile}) acknowledged. Your membership tier package is Pending & Under Review awaiting payment clearance from the Account Department."
            : "Payment request initiated for {$tierName}. Please attach a copy of your payment slip for Account Department clearance review.";

        $stmtSub->execute([
            ':id'            => $subId,
            ':uid'           => $userId,
            ':name'          => $userName,
            ':email'         => $userEmail,
            ':req_id'        => $reqId,
            ':current_tier'  => $currentTierId,
            ':current_tname' => $currentTierId ? ucfirst($currentTierId) : 'No Active Tier',
            ':req_tier'      => $tierId,
            ':req_tname'     => $tierName,
            ':proof_status'  => $resolvedProofFile ? 'RECEIPT_ATTACHED' : 'AWAITING_PROOF',
            ':proof_file'    => $resolvedProofFile,
            ':joined'        => date('Y-m-d'),
            ':amt'           => $amount,
            ':method'        => $paymentMethod,
            ':tx_id'         => $txId,
            ':billing'       => json_encode($billingAddress),
            ':card'          => $cardLast4,
            ':receipt_note'  => $receiptNote,
            ':wire_json'     => $wireProof ? json_encode($wireProof, JSON_UNESCAPED_UNICODE) : null,
        ]);

        // Automated Payment Pending Email to Client & Customer Care Agent
        EmailNotifier::dispatchEvent(
            $pdo,
            'TIER_PAYMENT_SUBMITTED',
            $userEmail,
            $userName,
            [
                'requestId'          => $reqId,
                'tierName'           => $tierName,
                'amount'             => '$' . number_format($amount, 2),
                'paymentMethod'      => $paymentMethod,
                'careAgent'          => $careAgentName,
                'careEmail'          => $careAgentEmail,
                'careSecondaryEmail' => $careAgentSecondaryEmail,
            ],
            $reqId
        );

        sendJson([
            'message'        => 'Payment request recorded and staged for manual underwriting review',
            'transactionId'  => $txId,
            'invoiceNumber'  => $invoiceNumber,
            'requestId'      => $reqId,
            'wireProofId'    => $wireId,
            'status'         => 'PENDING_VERIFICATION'
        ], 201);
        break;

    case 'transactions':
        $userId = $_GET['user_id'] ?? null;
        if ($userId) {
            $stmt = $pdo->prepare('SELECT * FROM transactions WHERE user_id = :uid ORDER BY created_at DESC');
            $stmt->execute([':uid' => $userId]);
        } else {
            $stmt = $pdo->query('SELECT * FROM transactions ORDER BY created_at DESC');
        }
        $transactions = $stmt->fetchAll();
        sendJson(['transactions' => $transactions]);
        break;

    case 'refund_transaction':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);

        $transactionId = trim((string)($input['transactionId'] ?? ($_POST['transactionId'] ?? '')));
        if ($transactionId === '') {
            sendError('transactionId is required.', 400);
        }

        $stmt = $pdo->prepare('UPDATE transactions SET status = "REFUNDED" WHERE id = :id OR invoice_number = :inv');
        $stmt->execute([':id' => $transactionId, ':inv' => $transactionId]);

        if ($stmt->rowCount() === 0) {
            $stmtCheck = $pdo->prepare('SELECT id FROM transactions WHERE id = :id OR invoice_number = :inv LIMIT 1');
            $stmtCheck->execute([':id' => $transactionId, ':inv' => $transactionId]);
            if (!$stmtCheck->fetch()) {
                sendError('Transaction not found.', 404);
            }
        }

        sendJson([
            'syncedToDb'    => true,
            'transactionId' => $transactionId,
            'status'        => 'REFUNDED',
            'updatedBy'     => $admin['email'] ?? $admin['name'] ?? 'admin',
            'message'       => 'Transaction marked REFUNDED in cPanel MySQL.',
        ]);
        break;

    case 'delete_transaction':
        requireMethod(['POST', 'DELETE']);
        $admin = requireAdminAuth($pdo);

        $transactionId = trim((string)($input['transactionId'] ?? ($_GET['transactionId'] ?? ($_POST['transactionId'] ?? ''))));
        if ($transactionId === '') {
            sendError('transactionId is required.', 400);
        }

        $stmt = $pdo->prepare('DELETE FROM transactions WHERE id = :id OR invoice_number = :inv');
        $stmt->execute([':id' => $transactionId, ':inv' => $transactionId]);

        sendJson([
            'syncedToDb'    => true,
            'transactionId' => $transactionId,
            'deletedRows'   => $stmt->rowCount(),
            'deletedBy'     => $admin['email'] ?? $admin['name'] ?? 'admin',
            'message'       => 'Transaction permanently deleted from cPanel MySQL.',
        ]);
        break;

    default:
        sendError('Invalid action parameter', 400);
        break;
}
