<?php
/**
 * Sterling Wealth Brokerage - Membership Subscribers & Tier Upgrade Management
 * Enforces admin authentication & parameterized MySQL queries on all admin operations.
 */

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/mailer.php';

$pdo = Database::getConnection();
Database::ensureRuntimeSchema($pdo);
$action = $_GET['action'] ?? ($_POST['action'] ?? 'list');
$input = getJsonInput();

switch ($action) {
    case 'list':
        requireMethod(['GET']);
        requireAdminAuth($pdo);
        $filter = $_GET['filter'] ?? 'all';
        if ($filter === 'pending') {
            $stmt = $pdo->query('SELECT * FROM membership_subscribers WHERE payment_status = "PENDING" ORDER BY created_at DESC');
        } elseif ($filter === 'active') {
            $stmt = $pdo->query('SELECT * FROM membership_subscribers WHERE payment_status = "ACTIVE" ORDER BY created_at DESC');
        } else {
            $stmt = $pdo->query('SELECT * FROM membership_subscribers ORDER BY created_at DESC');
        }
        $subscribers = $stmt->fetchAll();
        sendJson(['subscribers' => $subscribers]);
        break;

    case 'request_tier':
        requireMethod(['POST']);
        $userId = trim((string)($input['userId'] ?? ($_POST['userId'] ?? '')));
        $rawTierId = strtolower(trim((string)($input['tierId'] ?? ($_POST['tierId'] ?? ''))));

        if (!$userId || !preg_match('/^[a-z0-9_-]{2,48}$/', $rawTierId)) {
            sendError('Valid userId and tierId are required', 400);
        }

        $stmtUser = $pdo->prepare('SELECT id, name, email, phone, company, membership_tier_id FROM users WHERE id = :uid LIMIT 1');
        $stmtUser->execute([':uid' => $userId]);
        $userRow = $stmtUser->fetch();
        if (!$userRow) {
            sendError('User account not found', 404);
        }

        $stmtTier = $pdo->prepare('SELECT id, name, price FROM membership_tiers WHERE id = :tid LIMIT 1');
        $stmtTier->execute([':tid' => $rawTierId]);
        $tierRow = $stmtTier->fetch();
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
        $reqTierName = $tierRow['name'] ?? ($tierNames[$rawTierId] ?? ucfirst($rawTierId));
        $reqAmount = isset($tierRow['price']) ? floatval($tierRow['price']) : ($tierPrices[$rawTierId] ?? 0.00);
        $currentTierId = !empty($userRow['membership_tier_id']) ? $userRow['membership_tier_id'] : null;

        $subId = 'sub-' . bin2hex(random_bytes(4));
        $reqId = 'REQ-' . rand(1000, 9999) . '-MEMB';
        $txRef = 'TIER-REQ-' . strtoupper(bin2hex(random_bytes(3)));

        $pdo->beginTransaction();
        try {
            if ($currentTierId === null) {
                $stmtStatus = $pdo->prepare('UPDATE users SET membership_status = "PENDING_REVIEW" WHERE id = :uid');
                $stmtStatus->execute([':uid' => $userId]);
            }

            $stmtInsertSub = $pdo->prepare('
                INSERT INTO membership_subscribers (
                    id, user_id, name, email, phone, company, request_id,
                    membership_tier_id, membership_tier_name, requested_tier_id, requested_tier_name,
                    payment_status, approval_status, proof_status, date_joined,
                    amount_paid, currency, payment_method, transaction_id,
                    assigned_care_agent, assigned_care_email, payment_receipt_note
                ) VALUES (
                    :id, :uid, :name, :email, :phone, :company, :req_id,
                    :cur_tier, :cur_tname, :req_tier, :req_tname,
                    "PENDING", "AWAITING_PAYMENT_VERIFICATION", "AWAITING_PROOF", :joined,
                    :amt, "USD", "WIRE_TRANSFER", :tx_id,
                    "Jeffery Dean", "jeffery@accountant.com",
                    "Membership tier package selected by client after sign-up. Pending manual Customer Care Support review in Admin Panel."
                )
            ');
            $stmtInsertSub->execute([
                ':id'        => $subId,
                ':uid'       => $userId,
                ':name'      => $userRow['name'],
                ':email'     => $userRow['email'],
                ':phone'     => $userRow['phone'] ?? '',
                ':company'   => $userRow['company'] ?? '',
                ':req_id'    => $reqId,
                ':cur_tier'  => $currentTierId,
                ':cur_tname' => $currentTierId ? ucfirst($currentTierId) : 'No Active Tier',
                ':req_tier'  => $rawTierId,
                ':req_tname' => $reqTierName,
                ':joined'    => date('Y-m-d'),
                ':amt'       => $reqAmount,
                ':tx_id'     => $txRef,
            ]);

            $pdo->commit();
            sendJson([
                'syncedToDb'   => true,
                'message'      => "Membership tier {$reqTierName} submitted for Customer Care Support review",
                'subscriberId' => $subId,
                'requestId'    => $reqId,
                'status'       => 'PENDING_REVIEW',
            ], 201);
        } catch (Exception $e) {
            $pdo->rollBack();
            sendError('Failed to submit tier selection: ' . $e->getMessage(), 500);
        }
        break;

    case 'approve_upgrade':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);

        $subscriberId = trim((string)($input['subscriberId'] ?? ($_POST['subscriberId'] ?? '')));
        $agentName = trim((string)($input['agentName'] ?? ($_POST['agentName'] ?? ($admin['name'] ?? 'Jeffery Dean (Customer Care Support)'))));
        $auditNote = trim((string)($input['auditNote'] ?? ($_POST['auditNote'] ?? 'Membership package reviewed and approved by Customer Care Support.')));

        if ($subscriberId === '') {
            sendError('subscriberId is required', 400);
        }

        $stmtSub = $pdo->prepare('SELECT * FROM membership_subscribers WHERE id = :id OR request_id = :req_id LIMIT 1');
        $stmtSub->execute([':id' => $subscriberId, ':req_id' => $subscriberId]);
        $sub = $stmtSub->fetch();

        if (!$sub) {
            sendError('Subscriber request not found', 404);
        }

        $targetId = $sub['id'];
        $userId = $sub['user_id'];
        $newTierId = $sub['requested_tier_id'] ?: $sub['membership_tier_id'];
        if (empty($newTierId)) {
            sendError('No requested membership tier found on this record to approve', 400);
        }
        $newTierName = $sub['requested_tier_name'] ?: ($sub['membership_tier_name'] ?: ucfirst($newTierId));
        $now = date('Y-m-d H:i:s');
        $today = date('Y-m-d');
        $nextBilling = date('Y-m-d', strtotime('+1 year'));

        $pdo->beginTransaction();

        try {
            $stmtUser = $pdo->prepare('
                UPDATE users
                SET membership_tier_id = :tier,
                    membership_status = "ACTIVE",
                    renewal_date = :renewal
                WHERE id = :uid
            ');
            $stmtUser->execute([
                ':tier'    => $newTierId,
                ':renewal' => $nextBilling,
                ':uid'     => $userId,
            ]);

            $stmtUpdateSub = $pdo->prepare('
                UPDATE membership_subscribers
                SET payment_status = "ACTIVE",
                    approval_status = "APPROVED",
                    membership_tier_id = :tier,
                    membership_tier_name = :tname,
                    requested_tier_id = NULL,
                    requested_tier_name = NULL,
                    last_renewal_date = :lrd,
                    next_billing_date = :nbd,
                    receipt_verified = 1,
                    verified_by_agent = :agent,
                    verified_at = :now,
                    payment_receipt_note = :note,
                    rejection_reason = NULL
                WHERE id = :id
            ');
            $stmtUpdateSub->execute([
                ':tier'  => $newTierId,
                ':tname' => $newTierName,
                ':lrd'   => $today,
                ':nbd'   => $nextBilling,
                ':agent' => $agentName,
                ':now'   => $now,
                ':note'  => $auditNote,
                ':id'    => $targetId,
            ]);

            if (!empty($sub['transaction_id'])) {
                $stmtTx = $pdo->prepare('UPDATE transactions SET status = "COMPLETED" WHERE id = :tx_id OR invoice_number = :inv_id');
                $stmtTx->execute([':tx_id' => $sub['transaction_id'], ':inv_id' => $sub['transaction_id']]);
            }

            $stmtWire = $pdo->prepare('UPDATE wire_proofs SET status = "VERIFIED", audit_note = :note WHERE user_id = :uid AND status = "PENDING"');
            $stmtWire->execute([':note' => $auditNote, ':uid' => $userId]);

            $pdo->commit();

            if (!empty($sub['email'])) {
                EmailNotifier::dispatchEvent(
                    $pdo,
                    'TIER_UPGRADE_APPROVED',
                    $sub['email'],
                    $sub['name'] ?? 'Valued Member',
                    [
                        'tierName'  => $newTierName,
                        'requestId' => $sub['request_id'] ?? $targetId,
                        'agentName' => $agentName,
                    ],
                    $targetId
                );
            }

            sendJson([
                'syncedToDb'   => true,
                'message'      => "Membership successfully approved for {$newTierName} and activated in cPanel MySQL.",
                'subscriberId' => $targetId,
                'newTierId'    => $newTierId,
                'newTierName'  => $newTierName,
                'status'       => 'ACTIVE',
                'verifiedAt'   => $now,
            ]);
        } catch (Exception $e) {
            $pdo->rollBack();
            sendError('Failed to process upgrade approval: ' . $e->getMessage(), 500);
        }
        break;

    case 'reject_upgrade':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);

        $subscriberId = trim((string)($input['subscriberId'] ?? ($_POST['subscriberId'] ?? '')));
        $agentName = trim((string)($input['agentName'] ?? ($_POST['agentName'] ?? ($admin['name'] ?? 'Jeffery Dean'))));
        $reason = trim((string)($input['reason'] ?? ($_POST['reason'] ?? 'Receipt document unreadable or bank wire confirmation did not match ledger.')));

        if ($subscriberId === '') {
            sendError('subscriberId is required', 400);
        }

        $now = date('Y-m-d H:i:s');

        $stmt = $pdo->prepare('
            UPDATE membership_subscribers
            SET approval_status = "REJECTED",
                payment_status = "PAST_DUE",
                receipt_verified = 0,
                verified_by_agent = :agent,
                verified_at = :now,
                rejection_reason = :reason
            WHERE id = :id OR request_id = :req_id
        ');

        $stmt->execute([
            ':agent'  => $agentName,
            ':now'    => $now,
            ':reason' => $reason,
            ':id'     => $subscriberId,
            ':req_id' => $subscriberId,
        ]);

        $stmtSubInfo = $pdo->prepare('SELECT id, user_id, email, name, request_id, requested_tier_name, membership_tier_name FROM membership_subscribers WHERE id = :id OR request_id = :req_id LIMIT 1');
        $stmtSubInfo->execute([':id' => $subscriberId, ':req_id' => $subscriberId]);
        $subInfo = $stmtSubInfo->fetch();
        if ($subInfo && !empty($subInfo['user_id'])) {
            $pdo->prepare('UPDATE users SET membership_status = "PENDING_REVIEW" WHERE id = :uid AND membership_tier_id IS NULL')
                ->execute([':uid' => $subInfo['user_id']]);
        }
        if ($subInfo && !empty($subInfo['email'])) {
            EmailNotifier::dispatchEvent(
                $pdo,
                'TIER_UPGRADE_REJECTED',
                $subInfo['email'],
                $subInfo['name'] ?? 'Valued Member',
                [
                    'tierName'  => $subInfo['requested_tier_name'] ?: $subInfo['membership_tier_name'],
                    'requestId' => $subInfo['request_id'] ?: $subInfo['id'],
                    'reason'    => $reason,
                ],
                $subInfo['id']
            );
        }

        sendJson([
            'syncedToDb'      => true,
            'message'         => 'Subscriber tier request marked as rejected in cPanel MySQL.',
            'subscriberId'    => $subInfo['id'] ?? $subscriberId,
            'approvalStatus'  => 'REJECTED',
            'paymentStatus'   => 'PAST_DUE',
            'rejectionReason' => $reason,
            'verifiedByAgent' => $agentName,
            'verifiedAt'      => $now,
        ]);
        break;

    case 'update_status':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);

        $subscriberId = trim((string)($input['subscriberId'] ?? ($_POST['subscriberId'] ?? '')));
        $paymentStatus = strtoupper(trim((string)($input['status'] ?? ($input['paymentStatus'] ?? ($_POST['status'] ?? '')))));
        $approvalStatus = isset($input['approvalStatus']) ? strtoupper(trim((string)$input['approvalStatus'])) : null;

        $allowedPaymentStatuses = ['ACTIVE', 'PENDING', 'PAST_DUE', 'CANCELLED'];
        $allowedApprovalStatuses = ['AWAITING_PAYMENT_VERIFICATION', 'PENDING', 'APPROVED', 'REJECTED'];

        if ($subscriberId === '' || !in_array($paymentStatus, $allowedPaymentStatuses, true)) {
            sendError('Valid subscriberId and paymentStatus (ACTIVE, PENDING, PAST_DUE, CANCELLED) are required.', 400);
        }
        if ($approvalStatus !== null && !in_array($approvalStatus, $allowedApprovalStatuses, true)) {
            sendError('Invalid approvalStatus value.', 400);
        }

        $pdo->beginTransaction();
        try {
            if ($approvalStatus !== null) {
                $stmt = $pdo->prepare('
                    UPDATE membership_subscribers
                    SET payment_status = :pstatus,
                        approval_status = :astatus,
                        rejection_reason = CASE WHEN :astatus2 IN ("PENDING", "AWAITING_PAYMENT_VERIFICATION") THEN NULL ELSE rejection_reason END
                    WHERE id = :id OR request_id = :req_id
                ');
                $stmt->execute([
                    ':pstatus'  => $paymentStatus,
                    ':astatus'  => $approvalStatus,
                    ':astatus2' => $approvalStatus,
                    ':id'       => $subscriberId,
                    ':req_id'   => $subscriberId,
                ]);
            } else {
                $stmt = $pdo->prepare('
                    UPDATE membership_subscribers
                    SET payment_status = :pstatus
                    WHERE id = :id OR request_id = :req_id
                ');
                $stmt->execute([
                    ':pstatus' => $paymentStatus,
                    ':id'      => $subscriberId,
                    ':req_id'  => $subscriberId,
                ]);
            }

            // Keep users.membership_status aligned with billing status when appropriate
            $stmtSub = $pdo->prepare('SELECT user_id, requested_tier_id FROM membership_subscribers WHERE id = :id OR request_id = :req_id LIMIT 1');
            $stmtSub->execute([':id' => $subscriberId, ':req_id' => $subscriberId]);
            $subRow = $stmtSub->fetch();
            if ($subRow && !empty($subRow['user_id'])) {
                $mappedUserStatus = null;
                if ($paymentStatus === 'ACTIVE') {
                    $mappedUserStatus = 'ACTIVE';
                } elseif ($paymentStatus === 'PAST_DUE') {
                    $mappedUserStatus = 'RENEWAL_DUE';
                } elseif ($paymentStatus === 'CANCELLED') {
                    $mappedUserStatus = 'EXPIRED';
                } elseif ($paymentStatus === 'PENDING') {
                    $mappedUserStatus = 'PENDING_REVIEW';
                }
                if ($mappedUserStatus !== null) {
                    $pdo->prepare('UPDATE users SET membership_status = :ustatus WHERE id = :uid')
                        ->execute([':ustatus' => $mappedUserStatus, ':uid' => $subRow['user_id']]);
                }
            }

            $pdo->commit();

            sendJson([
                'syncedToDb'     => true,
                'subscriberId'   => $subscriberId,
                'paymentStatus'  => $paymentStatus,
                'approvalStatus' => $approvalStatus,
                'updatedBy'      => $admin['email'] ?? $admin['name'] ?? 'admin',
                'message'        => "Subscriber status updated to {$paymentStatus} in cPanel MySQL.",
            ]);
        } catch (Exception $e) {
            $pdo->rollBack();
            sendError('Failed to update subscriber status: ' . $e->getMessage(), 500);
        }
        break;

    case 'assign_care_agent':
        requireMethod(['POST', 'PUT']);
        $admin = requireAdminAuth($pdo);

        $subscriberId = trim((string)($input['subscriberId'] ?? ($_POST['subscriberId'] ?? '')));
        $agentName = trim((string)($input['agentName'] ?? ($_POST['agentName'] ?? '')));
        $agentEmail = trim((string)($input['agentEmail'] ?? ($_POST['agentEmail'] ?? '')));

        if ($subscriberId === '' || $agentName === '' || $agentEmail === '') {
            sendError('subscriberId, agentName, and agentEmail are required.', 400);
        }

        $stmt = $pdo->prepare('
            UPDATE membership_subscribers
            SET assigned_care_agent = :aname,
                assigned_care_email = :aemail
            WHERE id = :id OR request_id = :req_id
        ');
        $stmt->execute([
            ':aname'  => $agentName,
            ':aemail' => $agentEmail,
            ':id'     => $subscriberId,
            ':req_id' => $subscriberId,
        ]);

        sendJson([
            'syncedToDb'   => true,
            'subscriberId' => $subscriberId,
            'agentName'    => $agentName,
            'agentEmail'   => $agentEmail,
            'updatedBy'    => $admin['email'] ?? $admin['name'] ?? 'admin',
            'message'      => "Assigned Care Agent {$agentName} saved to cPanel MySQL.",
        ]);
        break;

    case 'delete':
        requireMethod(['POST', 'DELETE']);
        $admin = requireAdminAuth($pdo);

        $subscriberId = trim((string)($input['subscriberId'] ?? ($_GET['subscriberId'] ?? ($_POST['subscriberId'] ?? ''))));
        if ($subscriberId === '') {
            sendError('subscriberId is required.', 400);
        }

        $stmt = $pdo->prepare('DELETE FROM membership_subscribers WHERE id = :id OR request_id = :req_id');
        $stmt->execute([':id' => $subscriberId, ':req_id' => $subscriberId]);

        sendJson([
            'syncedToDb'   => true,
            'subscriberId' => $subscriberId,
            'deletedRows'  => $stmt->rowCount(),
            'deletedBy'    => $admin['email'] ?? $admin['name'] ?? 'admin',
            'message'      => 'Subscriber upgrade request permanently deleted from cPanel MySQL.',
        ]);
        break;

    case 'resubmit_proof':
        requireMethod(['POST', 'PUT']);
        $subscriberId = trim((string)($input['subscriberId'] ?? ($_POST['subscriberId'] ?? '')));
        $userId = trim((string)($input['userId'] ?? ($_POST['userId'] ?? '')));
        $email = trim((string)($input['email'] ?? ($_POST['email'] ?? '')));
        $fileName = trim((string)($input['fileName'] ?? ($_POST['fileName'] ?? 'Updated_Wire_Receipt.pdf')));
        $defaultAckNote = "Payment copy ({$fileName}) acknowledged. Your membership tier package is Pending & Under Review awaiting payment clearance from the Account Department.";
        $rawNote = trim((string)($input['note'] ?? ($_POST['note'] ?? '')));
        $note = $rawNote !== '' ? $rawNote : $defaultAckNote;

        if ($subscriberId === '' && $userId === '' && $email === '') {
            sendError('subscriberId, userId, or email is required', 400);
        }

        $targetRow = null;
        if ($subscriberId !== '') {
            $stmtFind = $pdo->prepare('SELECT id, user_id FROM membership_subscribers WHERE id = :id OR request_id = :req_id LIMIT 1');
            $stmtFind->execute([':id' => $subscriberId, ':req_id' => $subscriberId]);
            $targetRow = $stmtFind->fetch() ?: null;
        }
        if (!$targetRow && ($userId !== '' || $email !== '')) {
            $stmtFindFallback = $pdo->prepare('
                SELECT id, user_id
                FROM membership_subscribers
                WHERE (:uid <> "" AND user_id = :uid2) OR (:email <> "" AND LOWER(email) = LOWER(:email2))
                ORDER BY created_at DESC
                LIMIT 1
            ');
            $stmtFindFallback->execute([
                ':uid'    => $userId,
                ':uid2'   => $userId,
                ':email'  => $email,
                ':email2' => $email,
            ]);
            $targetRow = $stmtFindFallback->fetch() ?: null;
        }

        if (!$targetRow) {
            sendError('Membership tier request not found for payment copy attachment.', 404);
        }

        $stmt = $pdo->prepare('
            UPDATE membership_subscribers
            SET approval_status = "AWAITING_PAYMENT_VERIFICATION",
                payment_status = "PENDING",
                proof_status = "RECEIPT_ATTACHED",
                proof_attachment_name = :fname,
                payment_receipt_note = :note,
                rejection_reason = NULL,
                receipt_verified = 0
            WHERE id = :id
        ');

        $stmt->execute([
            ':fname' => $fileName,
            ':note'  => $note,
            ':id'    => $targetRow['id'],
        ]);

        if (!empty($targetRow['user_id'])) {
            $pdo->prepare('UPDATE users SET membership_status = "PENDING_REVIEW" WHERE id = :uid AND membership_tier_id IS NULL')
                ->execute([':uid' => $targetRow['user_id']]);
        }

        sendJson([
            'syncedToDb'          => true,
            'subscriberId'        => $targetRow['id'],
            'proofAttachmentName' => $fileName,
            'status'              => 'PENDING_VERIFICATION',
            'proofStatus'         => 'RECEIPT_ATTACHED',
            'message'             => $defaultAckNote,
        ]);
        break;

    default:
        sendError('Invalid action parameter', 400);
        break;
}
