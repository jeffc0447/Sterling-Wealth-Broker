<?php
/**
 * Sterling Wealth Brokerage - cPanel MySQL/MariaDB PDO Database Connection
 *
 * Reads credentials from `.env` (via env.php), with safe cPanel fallback defaults.
 * Enforces strict prepared statements, UTF-8 (utf8mb4), exceptions, and safe schema alignment.
 */

require_once __DIR__ . '/env.php';

defined('APP_DEBUG') || define('APP_DEBUG', envBool('APP_DEBUG', false));
defined('DB_HOST') || define('DB_HOST', (string)envValue('DB_HOST', 'localhost'));
defined('DB_PORT') || define('DB_PORT', (string)envValue('DB_PORT', '3306'));
defined('DB_NAME') || define('DB_NAME', (string)envValue('DB_NAME', 'investpro_sterlingdb'));
defined('DB_USER') || define('DB_USER', (string)envValue('DB_USER', 'investpro_sterlinguser'));
defined('DB_PASS') || define('DB_PASS', (string)envValue('DB_PASS', ''));
defined('DB_CHARSET') || define('DB_CHARSET', (string)envValue('DB_CHARSET', 'utf8mb4'));
defined('DB_SOCKET') || define('DB_SOCKET', (string)envValue('DB_SOCKET', ''));

class Database {
    private static ?PDO $instance = null;
    private static bool $schemaChecked = false;

    /**
     * Build PDO DSN string for cPanel MySQL/MariaDB (TCP or Unix socket).
     */
    public static function buildDsn(): string {
        if (DB_SOCKET !== '') {
            return sprintf(
                'mysql:unix_socket=%s;dbname=%s;charset=%s',
                DB_SOCKET,
                DB_NAME,
                DB_CHARSET
            );
        }

        return sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=%s',
            DB_HOST,
            DB_PORT,
            DB_NAME,
            DB_CHARSET
        );
    }

    /**
     * Get singleton PDO connection instance configured for secure parameterized queries.
     */
    public static function getConnection(): PDO {
        if (self::$instance === null) {
            $dsn = self::buildDsn();

            $options = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
                PDO::MYSQL_ATTR_INIT_COMMAND => 'SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci',
            ];

            try {
                self::$instance = new PDO($dsn, DB_USER, DB_PASS, $options);
                $offset = date('P');
                if (preg_match('/^[+-]\d{2}:\d{2}$/', $offset)) {
                    self::$instance->exec("SET time_zone = '{$offset}'");
                }
            } catch (PDOException $e) {
                http_response_code(500);
                header('Content-Type: application/json; charset=UTF-8');
                $payload = [
                    'success' => false,
                    'error'   => 'Database Connection Failure',
                    'message' => 'Could not connect to MySQL database on cPanel host. Verify backend/.env or backend/config/db.php credentials.',
                ];
                if (APP_DEBUG) {
                    $payload['details'] = $e->getMessage();
                }
                echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                exit;
            }
        }

        return self::$instance;
    }

    /**
     * Execute a callback inside a database transaction with automatic rollback on failure.
     *
     * @param callable $callback Receives PDO instance and returns result
     * @return mixed
     */
    public static function transaction(callable $callback) {
        $pdo = self::getConnection();
        $started = !$pdo->inTransaction();
        if ($started) {
            $pdo->beginTransaction();
        }
        try {
            $result = $callback($pdo);
            if ($started && $pdo->inTransaction()) {
                $pdo->commit();
            }
            return $result;
        } catch (Throwable $e) {
            if ($started && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Ensure newer runtime columns & flexible tier IDs exist on pre-existing cPanel databases.
     * Safe and idempotent; catches permission/DDL warnings cleanly without halting API responses.
     */
    public static function ensureRuntimeSchema(PDO $pdo): void {
        if (self::$schemaChecked) {
            return;
        }
        self::$schemaChecked = true;

        $addColumnIfMissing = static function (string $table, string $column, string $definition) use ($pdo): void {
            try {
                $stmt = $pdo->prepare(
                    "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tbl AND COLUMN_NAME = :col"
                );
                $stmt->execute([':tbl' => $table, ':col' => $column]);
                if ((int)$stmt->fetchColumn() === 0) {
                    $pdo->exec("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$definition}");
                }
            } catch (Throwable $ignored) {
                // Ignore if restricted MySQL user or table not yet created
            }
        };

        // 1. Allow custom admin-created membership tier slugs on users
        try {
            $stmtCol = $pdo->prepare(
                "SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'membership_tier_id'"
            );
            $stmtCol->execute();
            $dataType = strtolower((string)$stmtCol->fetchColumn());
            if ($dataType === 'enum') {
                $pdo->exec("ALTER TABLE `users` MODIFY COLUMN `membership_tier_id` VARCHAR(64) DEFAULT NULL");
            }
        } catch (Throwable $ignored) {}

        // 2. Extend registration_applications for full cross-device KYC & review audit sync
        try {
            $stmtRegCol = $pdo->prepare(
                "SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'registration_applications' AND COLUMN_NAME = 'status'"
            );
            $stmtRegCol->execute();
            $colType = (string)$stmtRegCol->fetchColumn();
            if ($colType !== '' && stripos($colType, 'APPROVED_READY_FOR_PAYMENT') !== false && stripos($colType, "'APPROVED'") === false) {
                $pdo->exec(
                    "ALTER TABLE `registration_applications` MODIFY COLUMN `status` VARCHAR(64) NOT NULL DEFAULT 'PENDING_REVIEW'"
                );
            }
        } catch (Throwable $ignored) {}

        $addColumnIfMissing('registration_applications', 'user_id', 'VARCHAR(64) DEFAULT NULL AFTER `id`');
        $addColumnIfMissing('registration_applications', 'reviewed_by', 'VARCHAR(150) DEFAULT NULL AFTER `notes`');
        $addColumnIfMissing('registration_applications', 'reviewed_at', 'VARCHAR(50) DEFAULT NULL AFTER `reviewed_by`');
        $addColumnIfMissing('registration_applications', 'email_verified', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `reviewed_at`');
        $addColumnIfMissing('registration_applications', 'otp_code', 'VARCHAR(16) DEFAULT NULL AFTER `email_verified`');
        $addColumnIfMissing('registration_applications', 'dossier_json', 'LONGTEXT DEFAULT NULL AFTER `otp_code`');

        // 3. Extend membership_subscribers for billing dates, wire proofs, and flexible approval_status
        $addColumnIfMissing('membership_subscribers', 'last_renewal_date', 'VARCHAR(50) DEFAULT NULL AFTER `date_joined`');
        $addColumnIfMissing('membership_subscribers', 'next_billing_date', 'VARCHAR(50) DEFAULT NULL AFTER `last_renewal_date`');
        $addColumnIfMissing('membership_subscribers', 'wire_proof_json', 'TEXT DEFAULT NULL AFTER `rejection_reason`');

        try {
            $stmtAppStatus = $pdo->prepare(
                "SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'membership_subscribers' AND COLUMN_NAME = 'approval_status'"
            );
            $stmtAppStatus->execute();
            $appColType = (string)$stmtAppStatus->fetchColumn();
            if ($appColType !== '' && stripos($appColType, 'enum') === 0 && stripos($appColType, "'PENDING'") === false) {
                $pdo->exec(
                    "ALTER TABLE `membership_subscribers` MODIFY COLUMN `approval_status` VARCHAR(64) DEFAULT 'AWAITING_PAYMENT_VERIFICATION'"
                );
            }
        } catch (Throwable $ignored) {}

        // 4. Extend loan_applications with payment schedule & effective APR fields
        $addColumnIfMissing('loan_applications', 'estimated_approval_date', 'VARCHAR(50) DEFAULT NULL AFTER `last_updated`');
        $addColumnIfMissing('loan_applications', 'estimated_disbursement_date', 'VARCHAR(50) DEFAULT NULL AFTER `estimated_approval_date`');
        $addColumnIfMissing('loan_applications', 'first_payment_date', 'VARCHAR(50) DEFAULT NULL AFTER `estimated_disbursement_date`');
        $addColumnIfMissing('loan_applications', 'maturity_date', 'VARCHAR(50) DEFAULT NULL AFTER `first_payment_date`');
        $addColumnIfMissing('loan_applications', 'effective_apr', 'DECIMAL(6, 2) DEFAULT NULL AFTER `maturity_date`');

        // 5. Ensure admins table & root administrator (admin@admin.com) exist and use London12@
        try {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS `admins` (
                  `id` VARCHAR(64) NOT NULL,
                  `name` VARCHAR(150) NOT NULL,
                  `email` VARCHAR(191) NOT NULL UNIQUE,
                  `password_hash` VARCHAR(255) NOT NULL,
                  `role` VARCHAR(64) NOT NULL DEFAULT 'SUPER_ADMIN',
                  `title` VARCHAR(150) DEFAULT 'Executive Officer',
                  `avatar` VARCHAR(255) DEFAULT NULL,
                  `permissions_json` TEXT DEFAULT NULL,
                  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                  PRIMARY KEY (`id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");

            $addColumnIfMissing('admins', 'password_hash', 'VARCHAR(255) NOT NULL DEFAULT "" AFTER `email`');
            $addColumnIfMissing('admins', 'title', 'VARCHAR(150) DEFAULT "Executive Officer" AFTER `role`');
            $addColumnIfMissing('admins', 'avatar', 'VARCHAR(255) DEFAULT NULL AFTER `title`');
            $addColumnIfMissing('admins', 'permissions_json', 'TEXT DEFAULT NULL AFTER `avatar`');

            $stmtAdmin = $pdo->prepare("SELECT id, password_hash FROM admins WHERE LOWER(TRIM(email)) = 'admin@admin.com' LIMIT 1");
            $stmtAdmin->execute();
            $rootAdmin = $stmtAdmin->fetch();

            if (!$rootAdmin) {
                $newHash = password_hash('London12@', PASSWORD_BCRYPT);
                $insAdmin = $pdo->prepare("
                    INSERT INTO admins (id, name, email, password_hash, role, title, avatar, permissions_json)
                    VALUES (:id, 'System Administrator', 'admin@admin.com', :hash, 'SUPER_ADMIN', 'Chief Executive & Root Administrator', 'SA', :perms)
                    ON DUPLICATE KEY UPDATE
                        email = VALUES(email),
                        password_hash = VALUES(password_hash),
                        role = VALUES(role)
                ");
                // Check if adm-root-1 id already exists with a different email to avoid overwriting another admin
                $chkId = $pdo->prepare("SELECT id FROM admins WHERE id = 'adm-root-1' LIMIT 1");
                $chkId->execute();
                $adminId = $chkId->fetch() ? 'adm-root-admin' : 'adm-root-1';

                $insAdmin->execute([
                    ':id'    => $adminId,
                    ':hash'  => $newHash,
                    ':perms' => '["ALL","UNDERWRITE","KYC_CLEARANCE","PORTAL_OVERRIDE","SETTINGS_EDIT","MANUAL_TIER_UPGRADE"]',
                ]);
            } elseif (
                empty($rootAdmin['password_hash']) ||
                !password_verify('London12@', (string)$rootAdmin['password_hash'])
            ) {
                $newHash = password_hash('London12@', PASSWORD_BCRYPT);
                $updAdmin = $pdo->prepare('UPDATE admins SET password_hash = :hash WHERE id = :id');
                $updAdmin->execute([
                    ':hash' => $newHash,
                    ':id'   => $rootAdmin['id'],
                ]);
            }
        } catch (Throwable $ignored) {}
    }

    /**
     * Non-exiting connection test helper for diagnostics (setup_check.php).
     */
    public static function testConnection(): array {
        $dsn = self::buildDsn();
        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ];

        $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
        $version = $pdo->getAttribute(PDO::ATTR_SERVER_VERSION);

        return [
            'pdo'            => $pdo,
            'server_version' => $version,
        ];
    }
}
