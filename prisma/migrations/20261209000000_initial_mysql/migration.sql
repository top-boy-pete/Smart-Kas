-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `account_type` VARCHAR(20) NOT NULL,
    `full_name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(40) NOT NULL DEFAULT '',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `users_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `auth_sessions` (
    `id` CHAR(36) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `auth_sessions_token_hash_key`(`token_hash`),
    INDEX `auth_sessions_user_id_expires_at_idx`(`user_id`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_profiles` (
    `user_id` CHAR(36) NOT NULL,
    `store_name` VARCHAR(120) NOT NULL,
    `market_name` VARCHAR(120) NOT NULL,
    `stall_number` VARCHAR(40) NOT NULL,
    `landmark` VARCHAR(240) NOT NULL,
    `verification_status` VARCHAR(24) NOT NULL DEFAULT 'pending',
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewed_at` DATETIME(3) NULL,
    `reviewer_user_id` CHAR(36) NULL,
    `review_feedback` TEXT NULL,
    `identity_document_type` VARCHAR(32) NULL,
    `identity_document_path` VARCHAR(512) NULL,
    `identity_document_asset_id` VARCHAR(128) NULL,
    `business_evidence_type` VARCHAR(40) NULL,
    `business_document_path` VARCHAR(512) NULL,
    `business_document_asset_id` VARCHAR(128) NULL,
    `accepted_policy_version` VARCHAR(120) NULL,
    `accepted_policy_at` DATETIME(3) NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_addresses` (
    `id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `label` VARCHAR(80) NOT NULL,
    `recipient_name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(40) NOT NULL,
    `address_line` VARCHAR(500) NOT NULL,
    `area` VARCHAR(120) NOT NULL,
    `landmark` VARCHAR(240) NULL,
    `latitude` DOUBLE NULL,
    `longitude` DOUBLE NULL,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_addresses_customer_id_is_default_idx`(`customer_id`, `is_default`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` CHAR(36) NOT NULL,
    `parent_id` CHAR(36) NULL,
    `slug` VARCHAR(80) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `categories_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` CHAR(36) NOT NULL,
    `category_id` CHAR(36) NULL,
    `name` VARCHAR(180) NOT NULL,
    `description` TEXT NOT NULL,
    `attributes` JSON NOT NULL,
    `variant_attributes` JSON NOT NULL,
    `condition` VARCHAR(24) NOT NULL DEFAULT 'new',
    `status` VARCHAR(24) NOT NULL DEFAULT 'draft',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `products_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_offers` (
    `id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `merchant_user_id` CHAR(36) NOT NULL,
    `merchant_sku` VARCHAR(120) NULL,
    `price_minor_units` BIGINT NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'NGN',
    `available_quantity` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT false,
    `authenticity_notes` TEXT NULL,
    `return_terms` TEXT NULL,
    `delivery_estimate_minutes` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `merchant_offers_product_id_is_active_available_quantity_idx`(`product_id`, `is_active`, `available_quantity`),
    INDEX `merchant_offers_merchant_user_id_is_active_idx`(`merchant_user_id`, `is_active`),
    UNIQUE INDEX `merchant_offers_merchant_user_id_merchant_sku_key`(`merchant_user_id`, `merchant_sku`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `master_orders` (
    `id` CHAR(36) NOT NULL,
    `public_reference` VARCHAR(32) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `idempotency_key` VARCHAR(200) NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'pending_payment',
    `delivery_address_snapshot` JSON NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'NGN',
    `subtotal_minor_units` BIGINT NOT NULL,
    `delivery_fee_minor_units` BIGINT NOT NULL DEFAULT 0,
    `service_fee_minor_units` BIGINT NOT NULL DEFAULT 0,
    `discount_minor_units` BIGINT NOT NULL DEFAULT 0,
    `allow_partial_fulfillment` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `master_orders_public_reference_key`(`public_reference`),
    INDEX `master_orders_customer_id_created_at_idx`(`customer_id`, `created_at`),
    UNIQUE INDEX `master_orders_customer_id_idempotency_key_key`(`customer_id`, `idempotency_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_suborders` (
    `id` CHAR(36) NOT NULL,
    `master_order_id` CHAR(36) NOT NULL,
    `merchant_user_id` CHAR(36) NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'awaiting_merchant',
    `subtotal_minor_units` BIGINT NOT NULL,
    `delivery_fee_minor_units` BIGINT NOT NULL DEFAULT 0,
    `accepted_at` DATETIME(3) NULL,
    `acceptance_deadline` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `merchant_suborders_merchant_user_id_status_created_at_idx`(`merchant_user_id`, `status`, `created_at`),
    UNIQUE INDEX `merchant_suborders_master_order_id_merchant_user_id_key`(`master_order_id`, `merchant_user_id`),
    UNIQUE INDEX `merchant_suborders_id_master_order_id_key`(`id`, `master_order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_lines` (
    `id` CHAR(36) NOT NULL,
    `master_order_id` CHAR(36) NOT NULL,
    `merchant_suborder_id` CHAR(36) NOT NULL,
    `offer_id` CHAR(36) NULL,
    `product_snapshot` JSON NOT NULL,
    `offer_snapshot` JSON NOT NULL,
    `quantity_requested` INTEGER NOT NULL,
    `quantity_accepted` INTEGER NOT NULL DEFAULT 0,
    `quantity_shipped` INTEGER NOT NULL DEFAULT 0,
    `quantity_cancelled` INTEGER NOT NULL DEFAULT 0,
    `unit_price_minor_units` BIGINT NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'NGN',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `order_lines_master_order_id_idx`(`master_order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` CHAR(36) NOT NULL,
    `master_order_id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `provider` VARCHAR(24) NOT NULL,
    `provider_reference` VARCHAR(200) NULL,
    `idempotency_key` VARCHAR(200) NOT NULL,
    `amount_minor_units` BIGINT NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'NGN',
    `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
    `verified_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payments_idempotency_key_key`(`idempotency_key`),
    INDEX `payments_master_order_id_status_idx`(`master_order_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_webhook_events` (
    `id` CHAR(36) NOT NULL,
    `provider` VARCHAR(24) NOT NULL,
    `provider_event_id` VARCHAR(255) NOT NULL,
    `payload_digest` CHAR(64) NOT NULL,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processed_at` DATETIME(3) NULL,
    `processing_error` TEXT NULL,

    UNIQUE INDEX `payment_webhook_events_provider_provider_event_id_key`(`provider`, `provider_event_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shipments` (
    `id` CHAR(36) NOT NULL,
    `merchant_suborder_id` CHAR(36) NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'awaiting_collection',
    `carrier` VARCHAR(120) NULL,
    `tracking_reference` VARCHAR(200) NULL,
    `merchant_handoff_note` VARCHAR(500) NULL,
    `dispatched_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `shipments_merchant_suborder_id_status_idx`(`merchant_suborder_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refunds` (
    `id` CHAR(36) NOT NULL,
    `payment_id` CHAR(36) NOT NULL,
    `master_order_id` CHAR(36) NOT NULL,
    `merchant_suborder_id` CHAR(36) NULL,
    `amount_minor_units` BIGINT NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'NGN',
    `reason` TEXT NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'requested',
    `provider_reference` VARCHAR(200) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_events` (
    `id` CHAR(36) NOT NULL,
    `master_order_id` CHAR(36) NOT NULL,
    `merchant_suborder_id` CHAR(36) NULL,
    `actor_user_id` CHAR(36) NULL,
    `event_type` VARCHAR(100) NOT NULL,
    `event_data` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `order_events_master_order_id_created_at_idx`(`master_order_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `staff_roles` (
    `user_id` CHAR(36) NOT NULL,
    `role` VARCHAR(32) NOT NULL,
    `granted_by` CHAR(36) NULL,
    `granted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `role`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_events` (
    `id` CHAR(36) NOT NULL,
    `area` VARCHAR(32) NOT NULL,
    `actor_user_id` CHAR(36) NULL,
    `actor_role` VARCHAR(40) NOT NULL,
    `action` VARCHAR(120) NOT NULL,
    `entity_type` VARCHAR(80) NOT NULL,
    `entity_id` VARCHAR(120) NOT NULL,
    `details` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_events_actor_user_id_created_at_idx`(`actor_user_id`, `created_at`),
    INDEX `audit_events_area_created_at_idx`(`area`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_review_checks` (
    `application_user_id` CHAR(36) NOT NULL,
    `check_key` VARCHAR(24) NOT NULL,
    `is_complete` BOOLEAN NOT NULL DEFAULT false,
    `notes` VARCHAR(1000) NOT NULL DEFAULT '',
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`application_user_id`, `check_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `complaint_cases` (
    `id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `master_order_id` CHAR(36) NULL,
    `subject` VARCHAR(160) NOT NULL,
    `description` TEXT NOT NULL,
    `priority` VARCHAR(16) NOT NULL DEFAULT 'normal',
    `status` VARCHAR(32) NOT NULL DEFAULT 'open',
    `assigned_to` CHAR(36) NULL,
    `resolution` VARCHAR(2000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `complaint_cases_status_priority_created_at_idx`(`status`, `priority`, `created_at`),
    INDEX `complaint_cases_customer_id_created_at_idx`(`customer_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `complaint_events` (
    `id` CHAR(36) NOT NULL,
    `complaint_id` CHAR(36) NOT NULL,
    `actor_user_id` CHAR(36) NULL,
    `event_type` VARCHAR(80) NOT NULL,
    `event_note` VARCHAR(2000) NOT NULL DEFAULT '',
    `internal_only` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `complaint_events_complaint_id_created_at_idx`(`complaint_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `financial_approval_requests` (
    `id` CHAR(36) NOT NULL,
    `action_type` VARCHAR(32) NOT NULL,
    `target_reference` VARCHAR(200) NOT NULL,
    `amount_minor_units` BIGINT NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'NGN',
    `request_reason` VARCHAR(2000) NOT NULL,
    `requested_by` CHAR(36) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'pending',
    `reviewed_by` CHAR(36) NULL,
    `review_reason` VARCHAR(2000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewed_at` DATETIME(3) NULL,

    INDEX `financial_approval_requests_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_cart_items` (
    `customer_id` CHAR(36) NOT NULL,
    `offer_id` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `customer_cart_items_customer_id_updated_at_idx`(`customer_id`, `updated_at`),
    PRIMARY KEY (`customer_id`, `offer_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_payouts` (
    `id` CHAR(36) NOT NULL,
    `merchant_user_id` CHAR(36) NOT NULL,
    `amount_minor_units` BIGINT NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'NGN',
    `status` VARCHAR(16) NOT NULL,
    `payout_reference` VARCHAR(200) NULL,
    `period_start` DATE NULL,
    `period_end` DATE NULL,
    `failure_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `paid_at` DATETIME(3) NULL,

    INDEX `merchant_payouts_merchant_user_id_created_at_idx`(`merchant_user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_questions` (
    `id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `merchant_user_id` CHAR(36) NOT NULL,
    `offer_id` CHAR(36) NOT NULL,
    `question` VARCHAR(1000) NOT NULL,
    `answer` VARCHAR(1000) NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'open',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `answered_at` DATETIME(3) NULL,

    INDEX `merchant_questions_merchant_user_id_status_created_at_idx`(`merchant_user_id`, `status`, `created_at`),
    INDEX `merchant_questions_customer_id_created_at_idx`(`customer_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_expenses` (
    `id` CHAR(36) NOT NULL,
    `merchant_user_id` CHAR(36) NOT NULL,
    `category` VARCHAR(80) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `amount_minor_units` BIGINT NOT NULL,
    `expense_date` DATE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `merchant_expenses_merchant_user_id_expense_date_idx`(`merchant_user_id`, `expense_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `merchant_business_activities` (
    `id` CHAR(36) NOT NULL,
    `merchant_user_id` CHAR(36) NOT NULL,
    `activity_type` VARCHAR(24) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `amount_minor_units` BIGINT NOT NULL,
    `activity_date` DATE NOT NULL,
    `counterparty` VARCHAR(200) NULL,
    `payment_reference` VARCHAR(120) NOT NULL DEFAULT '',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `merchant_business_activities_merchant_user_id_activity_date_idx`(`merchant_user_id`, `activity_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_profiles` ADD CONSTRAINT `merchant_profiles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_profiles` ADD CONSTRAINT `merchant_profiles_reviewer_user_id_fkey` FOREIGN KEY (`reviewer_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_addresses` ADD CONSTRAINT `customer_addresses_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_offers` ADD CONSTRAINT `merchant_offers_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_offers` ADD CONSTRAINT `merchant_offers_merchant_user_id_fkey` FOREIGN KEY (`merchant_user_id`) REFERENCES `merchant_profiles`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `master_orders` ADD CONSTRAINT `master_orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_suborders` ADD CONSTRAINT `merchant_suborders_master_order_id_fkey` FOREIGN KEY (`master_order_id`) REFERENCES `master_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_suborders` ADD CONSTRAINT `merchant_suborders_merchant_user_id_fkey` FOREIGN KEY (`merchant_user_id`) REFERENCES `merchant_profiles`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_lines` ADD CONSTRAINT `order_lines_master_order_id_fkey` FOREIGN KEY (`master_order_id`) REFERENCES `master_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_lines` ADD CONSTRAINT `order_lines_merchant_suborder_id_master_order_id_fkey` FOREIGN KEY (`merchant_suborder_id`, `master_order_id`) REFERENCES `merchant_suborders`(`id`, `master_order_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_lines` ADD CONSTRAINT `order_lines_offer_id_fkey` FOREIGN KEY (`offer_id`) REFERENCES `merchant_offers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_master_order_id_fkey` FOREIGN KEY (`master_order_id`) REFERENCES `master_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shipments` ADD CONSTRAINT `shipments_merchant_suborder_id_fkey` FOREIGN KEY (`merchant_suborder_id`) REFERENCES `merchant_suborders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_master_order_id_fkey` FOREIGN KEY (`master_order_id`) REFERENCES `master_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_merchant_suborder_id_fkey` FOREIGN KEY (`merchant_suborder_id`) REFERENCES `merchant_suborders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_events` ADD CONSTRAINT `order_events_master_order_id_fkey` FOREIGN KEY (`master_order_id`) REFERENCES `master_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_events` ADD CONSTRAINT `order_events_merchant_suborder_id_fkey` FOREIGN KEY (`merchant_suborder_id`) REFERENCES `merchant_suborders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_roles` ADD CONSTRAINT `staff_roles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_roles` ADD CONSTRAINT `staff_roles_granted_by_fkey` FOREIGN KEY (`granted_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_events` ADD CONSTRAINT `audit_events_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_review_checks` ADD CONSTRAINT `merchant_review_checks_application_user_id_fkey` FOREIGN KEY (`application_user_id`) REFERENCES `merchant_profiles`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_review_checks` ADD CONSTRAINT `merchant_review_checks_updated_by_fkey` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_cases` ADD CONSTRAINT `complaint_cases_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_cases` ADD CONSTRAINT `complaint_cases_assigned_to_fkey` FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_events` ADD CONSTRAINT `complaint_events_complaint_id_fkey` FOREIGN KEY (`complaint_id`) REFERENCES `complaint_cases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_events` ADD CONSTRAINT `complaint_events_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `financial_approval_requests` ADD CONSTRAINT `financial_approval_requests_requested_by_fkey` FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `financial_approval_requests` ADD CONSTRAINT `financial_approval_requests_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_cart_items` ADD CONSTRAINT `customer_cart_items_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_cart_items` ADD CONSTRAINT `customer_cart_items_offer_id_fkey` FOREIGN KEY (`offer_id`) REFERENCES `merchant_offers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_payouts` ADD CONSTRAINT `merchant_payouts_merchant_user_id_fkey` FOREIGN KEY (`merchant_user_id`) REFERENCES `merchant_profiles`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_questions` ADD CONSTRAINT `merchant_questions_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_questions` ADD CONSTRAINT `merchant_questions_merchant_user_id_fkey` FOREIGN KEY (`merchant_user_id`) REFERENCES `merchant_profiles`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_questions` ADD CONSTRAINT `merchant_questions_offer_id_fkey` FOREIGN KEY (`offer_id`) REFERENCES `merchant_offers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_expenses` ADD CONSTRAINT `merchant_expenses_merchant_user_id_fkey` FOREIGN KEY (`merchant_user_id`) REFERENCES `merchant_profiles`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `merchant_business_activities` ADD CONSTRAINT `merchant_business_activities_merchant_user_id_fkey` FOREIGN KEY (`merchant_user_id`) REFERENCES `merchant_profiles`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
