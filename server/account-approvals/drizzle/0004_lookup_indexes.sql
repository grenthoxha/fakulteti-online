CREATE INDEX `approval_nonces_expiry` ON `approval_nonces` (`expires_at`);
--> statement-breakpoint
CREATE INDEX `approval_requests_email_created` ON `approval_requests` (`email`, `created_at`);
--> statement-breakpoint
CREATE INDEX `cloud_accounts_approval` ON `cloud_accounts` (`approval_id`);
--> statement-breakpoint
CREATE INDEX `account_audit_actor_time` ON `account_audit` (`actor`, `created_at`);
--> statement-breakpoint
CREATE INDEX `approval_requests_page` ON `approval_requests` (`created_at`, `id`);
