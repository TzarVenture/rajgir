-- CreateEnum
CREATE TYPE "Role" AS ENUM ('RUNNER', 'VOLUNTEER', 'INFLUENCER', 'TEAM_CAPTAIN', 'CORPORATE_MANAGER', 'SCHOOL_COORDINATOR', 'SPONSOR', 'VENDOR', 'TOURISM_PARTNER', 'ORGANIZER', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_ONBOARDING', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "RegistrationSource" AS ENUM ('SELF_REGISTERED', 'SCHOOL_REGISTERED', 'CORPORATE_REGISTERED', 'TEAM_REGISTERED');

-- CreateEnum
CREATE TYPE "QuotaAppealStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "first_name" VARCHAR(64) NOT NULL,
    "last_name" VARCHAR(64) NOT NULL,
    "email" VARCHAR(128),
    "phone" VARCHAR(20),
    "role" "Role",
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING_ONBOARDING',
    "supabase_auth_id" VARCHAR(64),
    "initial_temp_password" VARCHAR(128),
    "password_changed_at" TIMESTAMPTZ(6),
    "registration_source" "RegistrationSource" NOT NULL DEFAULT 'SELF_REGISTERED',
    "registered_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "runner_registrations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "registration_number" VARCHAR(32) NOT NULL,
    "distance" VARCHAR(16) NOT NULL,
    "race_title" VARCHAR(64) NOT NULL,
    "base_fee" INTEGER NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "age_on_race_day" INTEGER NOT NULL,
    "gender" VARCHAR(16) NOT NULL,
    "bib_name" VARCHAR(20) NOT NULL,
    "blood_group" VARCHAR(8) NOT NULL,
    "tshirt_size" VARCHAR(8) NOT NULL,
    "emergency_name" VARCHAR(64) NOT NULL,
    "emergency_relation" VARCHAR(32) NOT NULL,
    "emergency_phone" VARCHAR(15) NOT NULL,
    "medical_notes" TEXT,
    "city" VARCHAR(64) NOT NULL,
    "state" VARCHAR(64) NOT NULL,
    "pincode" VARCHAR(10) NOT NULL,
    "country" VARCHAR(32) DEFAULT 'India',
    "running_club" VARCHAR(64),
    "selected_addons" JSONB DEFAULT '[]',
    "gross_amount" INTEGER NOT NULL,
    "discount_amount" INTEGER DEFAULT 0,
    "net_amount" INTEGER NOT NULL,
    "coupon_code" VARCHAR(32),
    "payment_status" VARCHAR(24) DEFAULT 'PENDING',
    "paid_at" TIMESTAMPTZ(6),
    "qr_code_token" UUID DEFAULT gen_random_uuid(),
    "waiver_agreed" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estimated_finish_time" VARCHAR(8),
    "bib_number" VARCHAR(12),
    "kit_collected_at" TIMESTAMPTZ(6),
    "kit_collected_by" VARCHAR(64),
    "medical_updated_at" TIMESTAMPTZ(6),

    CONSTRAINT "runner_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "volunteers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "tshirt_size" VARCHAR(10) NOT NULL,
    "emergency_contact_name" VARCHAR(128) NOT NULL,
    "emergency_contact_phone" VARCHAR(20) NOT NULL,
    "availability" JSONB DEFAULT '[]',
    "role_preference" VARCHAR(64) NOT NULL,
    "languages_spoken" VARCHAR(128),
    "dietary_restrictions" VARCHAR(128),
    "medical_certification" BOOLEAN DEFAULT false,
    "waiver_agreed" BOOLEAN NOT NULL DEFAULT true,
    "status" VARCHAR(24) DEFAULT 'pending',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_role" VARCHAR(64),
    "assigned_station" VARCHAR(64),
    "assigned_sector" VARCHAR(32),
    "supervisor_name" VARCHAR(128),
    "supervisor_phone" VARCHAR(20),
    "shift_start" TIMESTAMPTZ(6),
    "shift_end" TIMESTAMPTZ(6),
    "duty_status" VARCHAR(16) NOT NULL DEFAULT 'OFF_DUTY',
    "duty_status_at" TIMESTAMPTZ(6),
    "checklist" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "volunteers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "volunteer_attendance" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "volunteer_id" UUID NOT NULL,
    "check_in_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "check_out_at" TIMESTAMPTZ(6),
    "station" VARCHAR(64),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,

    CONSTRAINT "volunteer_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reporter_id" UUID NOT NULL,
    "volunteer_id" UUID,
    "type" VARCHAR(24) NOT NULL,
    "severity" VARCHAR(12) NOT NULL,
    "is_sos" BOOLEAN NOT NULL DEFAULT false,
    "location" VARCHAR(128) NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "runner_bib" VARCHAR(16),
    "description" TEXT NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    "acknowledged_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "resolution_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "race_results" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "registration_id" UUID NOT NULL,
    "status" VARCHAR(12) NOT NULL,
    "gun_time_seconds" INTEGER,
    "net_time_seconds" INTEGER,
    "overall_rank" INTEGER,
    "gender_rank" INTEGER,
    "category_rank" INTEGER,
    "age_category" VARCHAR(24),
    "splits" JSONB NOT NULL DEFAULT '[]',
    "published_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "race_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "influencers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "stage_name" VARCHAR(128),
    "city" VARCHAR(64),
    "country" VARCHAR(64) DEFAULT 'India',
    "primary_platform" VARCHAR(32) NOT NULL,
    "profile_url" VARCHAR(255) NOT NULL,
    "follower_count" VARCHAR(32) NOT NULL,
    "engagement_rate" VARCHAR(32),
    "target_niche" VARCHAR(64) NOT NULL,
    "collaboration_deliverables" TEXT NOT NULL,
    "status" VARCHAR(24) DEFAULT 'pending',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "influencers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "team_name" VARCHAR(128) NOT NULL,
    "club_affiliation" VARCHAR(128),
    "city" VARCHAR(64) NOT NULL,
    "team_join_code" VARCHAR(16) NOT NULL,
    "estimated_members" INTEGER NOT NULL DEFAULT 5,
    "max_runner_quota" INTEGER NOT NULL DEFAULT 50,
    "appeal_requested_quota" INTEGER,
    "appeal_reason" TEXT,
    "appeal_status" "QuotaAppealStatus" NOT NULL DEFAULT 'NONE',
    "appeal_submitted_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "company_name" VARCHAR(128) NOT NULL,
    "gstin" VARCHAR(32),
    "official_email_domain" VARCHAR(64) NOT NULL,
    "designation" VARCHAR(64) NOT NULL,
    "estimated_passes" INTEGER NOT NULL,
    "max_runner_quota" INTEGER NOT NULL DEFAULT 50,
    "appeal_requested_quota" INTEGER,
    "appeal_reason" TEXT,
    "appeal_status" "QuotaAppealStatus" NOT NULL DEFAULT 'NONE',
    "appeal_submitted_at" TIMESTAMPTZ(6),
    "csr_focus" VARCHAR(128),
    "billing_address" TEXT,
    "status" VARCHAR(24) NOT NULL DEFAULT 'pending',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corporate_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "school_name" VARCHAR(128) NOT NULL,
    "board_affiliation" VARCHAR(64) NOT NULL,
    "city" VARCHAR(64) NOT NULL,
    "teacher_in_charge" VARCHAR(128) NOT NULL,
    "teacher_designation" VARCHAR(64) NOT NULL,
    "estimated_students" INTEGER NOT NULL,
    "max_runner_quota" INTEGER NOT NULL DEFAULT 50,
    "appeal_requested_quota" INTEGER,
    "appeal_reason" TEXT,
    "appeal_status" "QuotaAppealStatus" NOT NULL DEFAULT 'NONE',
    "appeal_submitted_at" TIMESTAMPTZ(6),
    "parental_consent_agreed" BOOLEAN NOT NULL DEFAULT true,
    "status" VARCHAR(24) NOT NULL DEFAULT 'pending',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sponsor_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "brand_name" VARCHAR(128) NOT NULL,
    "industry" VARCHAR(64) NOT NULL,
    "tier_interest" VARCHAR(64) NOT NULL,
    "budget_band" VARCHAR(32) NOT NULL,
    "brand_website" VARCHAR(255),
    "proposal_deliverables" TEXT,
    "status" VARCHAR(24) NOT NULL DEFAULT 'pending',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sponsor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "business_name" VARCHAR(128) NOT NULL,
    "stall_category" VARCHAR(64) NOT NULL,
    "stall_size" VARCHAR(32) NOT NULL,
    "fssai_number" VARCHAR(32),
    "electric_power_required" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(24) NOT NULL DEFAULT 'pending',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tourism_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "business_name" VARCHAR(128) NOT NULL,
    "service_type" VARCHAR(64) NOT NULL,
    "location" VARCHAR(128) NOT NULL,
    "distance_from_start_line" VARCHAR(32),
    "inventory_capacity" VARCHAR(64) NOT NULL,
    "discount_offering" VARCHAR(128),
    "status" VARCHAR(24) NOT NULL DEFAULT 'pending',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "super_admins" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "designation" VARCHAR(120) NOT NULL DEFAULT 'Event Director',
    "is_root" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "super_admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admins" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "designation" VARCHAR(120) NOT NULL DEFAULT 'Operations Admin',
    "department" VARCHAR(80),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "can_manage_runners" BOOLEAN NOT NULL DEFAULT true,
    "can_allot_bibs" BOOLEAN NOT NULL DEFAULT true,
    "can_manage_volunteers" BOOLEAN NOT NULL DEFAULT true,
    "can_manage_influencers" BOOLEAN NOT NULL DEFAULT true,
    "can_manage_groups" BOOLEAN NOT NULL DEFAULT true,
    "can_manage_partners" BOOLEAN NOT NULL DEFAULT true,
    "can_manage_incidents" BOOLEAN NOT NULL DEFAULT true,
    "assigned_by_user_id" UUID,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_categories" (
    "id" UUID NOT NULL,
    "distance" VARCHAR(32) NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "fee" INTEGER NOT NULL,
    "min_age" INTEGER NOT NULL DEFAULT 12,
    "start_time" VARCHAR(16) NOT NULL DEFAULT '05:30',
    "cutoff_minutes" INTEGER NOT NULL DEFAULT 180,
    "capacity" INTEGER NOT NULL DEFAULT 2000,
    "is_timed" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "event_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL,
    "registration_number" VARCHAR(64),
    "payer_name" VARCHAR(120) NOT NULL,
    "payer_email" VARCHAR(160) NOT NULL,
    "distance" VARCHAR(32),
    "amount" INTEGER NOT NULL,
    "gst_amount" INTEGER NOT NULL DEFAULT 0,
    "method" VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
    "reference_code" VARCHAR(80),
    "status" VARCHAR(24) NOT NULL DEFAULT 'CAPTURED',
    "notes" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "category" VARCHAR(32) NOT NULL DEFAULT 'PRESS_RELEASE',
    "url" VARCHAR(500) NOT NULL,
    "caption" VARCHAR(400),
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cms_blocks" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "section" VARCHAR(48) NOT NULL DEFAULT 'HOMEPAGE',
    "content" TEXT NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_email" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cms_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_campaigns" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "channel" VARCHAR(24) NOT NULL DEFAULT 'EMAIL',
    "audience" VARCHAR(48) NOT NULL DEFAULT 'ALL_RUNNERS',
    "message" TEXT NOT NULL,
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
    "created_by_email" VARCHAR(160),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "ticket_number" VARCHAR(32) NOT NULL,
    "requester_name" VARCHAR(120) NOT NULL,
    "requester_email" VARCHAR(160) NOT NULL,
    "category" VARCHAR(48) NOT NULL DEFAULT 'GENERAL',
    "subject" VARCHAR(200) NOT NULL,
    "message" TEXT NOT NULL,
    "priority" VARCHAR(24) NOT NULL DEFAULT 'NORMAL',
    "status" VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    "assigned_to" VARCHAR(120),
    "resolution_note" VARCHAR(500),
    "user_id" UUID,
    "requester_role" VARCHAR(32),
    "registration_number" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_email" VARCHAR(160) NOT NULL,
    "actor_role" VARCHAR(32) NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "target_type" VARCHAR(48) NOT NULL,
    "target_id" VARCHAR(120),
    "summary" VARCHAR(400) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_settings" (
    "key" VARCHAR(80) NOT NULL,
    "value" VARCHAR(500) NOT NULL,
    "category" VARCHAR(48) NOT NULL DEFAULT 'GENERAL',
    "description" VARCHAR(240),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "payment_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "registration_id" UUID NOT NULL,
    "provider" VARCHAR(16) NOT NULL DEFAULT 'RAZORPAY',
    "provider_order_id" VARCHAR(64) NOT NULL,
    "receipt" VARCHAR(64) NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" VARCHAR(16) NOT NULL DEFAULT 'CREATED',
    "provider_payment_id" VARCHAR(64),
    "method" VARCHAR(32),
    "failure_reason" VARCHAR(300),
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "provider_event_id" VARCHAR(80) NOT NULL,
    "type" VARCHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_supabase_auth_id_key" ON "users"("supabase_auth_id");

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_phone_idx" ON "users"("phone");

-- CreateIndex
CREATE INDEX "users_registered_by_user_id_idx" ON "users"("registered_by_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "runner_registrations_user_id_key" ON "runner_registrations"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "runner_registrations_registration_number_key" ON "runner_registrations"("registration_number");

-- CreateIndex
CREATE UNIQUE INDEX "runner_registrations_bib_number_key" ON "runner_registrations"("bib_number");

-- CreateIndex
CREATE INDEX "runner_registrations_registration_number_idx" ON "runner_registrations"("registration_number");

-- CreateIndex
CREATE INDEX "runner_registrations_distance_idx" ON "runner_registrations"("distance");

-- CreateIndex
CREATE UNIQUE INDEX "volunteers_user_id_key" ON "volunteers"("user_id");

-- CreateIndex
CREATE INDEX "volunteers_assigned_station_idx" ON "volunteers"("assigned_station");

-- CreateIndex
CREATE INDEX "volunteer_attendance_volunteer_id_idx" ON "volunteer_attendance"("volunteer_id");

-- CreateIndex
CREATE INDEX "incidents_status_idx" ON "incidents"("status");

-- CreateIndex
CREATE INDEX "incidents_created_at_idx" ON "incidents"("created_at");

-- CreateIndex
CREATE INDEX "incidents_volunteer_id_idx" ON "incidents"("volunteer_id");

-- CreateIndex
CREATE UNIQUE INDEX "race_results_registration_id_key" ON "race_results"("registration_id");

-- CreateIndex
CREATE UNIQUE INDEX "influencers_user_id_key" ON "influencers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_profiles_user_id_key" ON "team_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_profiles_team_join_code_key" ON "team_profiles"("team_join_code");

-- CreateIndex
CREATE UNIQUE INDEX "corporate_profiles_user_id_key" ON "corporate_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "school_profiles_user_id_key" ON "school_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "sponsor_profiles_user_id_key" ON "sponsor_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_profiles_user_id_key" ON "vendor_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tourism_profiles_user_id_key" ON "tourism_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "super_admins_user_id_key" ON "super_admins"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "admins_user_id_key" ON "admins"("user_id");

-- CreateIndex
CREATE INDEX "admins_assigned_by_user_id_idx" ON "admins"("assigned_by_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_categories_distance_key" ON "event_categories"("distance");

-- CreateIndex
CREATE INDEX "payment_transactions_status_idx" ON "payment_transactions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "cms_blocks_slug_key" ON "cms_blocks"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_ticket_number_key" ON "support_tickets"("ticket_number");

-- CreateIndex
CREATE INDEX "support_tickets_status_idx" ON "support_tickets"("status");

-- CreateIndex
CREATE INDEX "support_tickets_user_id_idx" ON "support_tickets"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_orders_provider_order_id_key" ON "payment_orders"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_orders_receipt_key" ON "payment_orders"("receipt");

-- CreateIndex
CREATE UNIQUE INDEX "payment_orders_provider_payment_id_key" ON "payment_orders"("provider_payment_id");

-- CreateIndex
CREATE INDEX "payment_orders_registration_id_idx" ON "payment_orders"("registration_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_provider_event_id_key" ON "payment_events"("provider_event_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_registered_by_user_id_fkey" FOREIGN KEY ("registered_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_registrations" ADD CONSTRAINT "runner_registrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "volunteers" ADD CONSTRAINT "volunteers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "volunteer_attendance" ADD CONSTRAINT "volunteer_attendance_volunteer_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_volunteer_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "race_results" ADD CONSTRAINT "race_results_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "runner_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "influencers" ADD CONSTRAINT "influencers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_profiles" ADD CONSTRAINT "team_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_profiles" ADD CONSTRAINT "corporate_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_profiles" ADD CONSTRAINT "school_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sponsor_profiles" ADD CONSTRAINT "sponsor_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_profiles" ADD CONSTRAINT "vendor_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tourism_profiles" ADD CONSTRAINT "tourism_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "super_admins" ADD CONSTRAINT "super_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admins" ADD CONSTRAINT "admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admins" ADD CONSTRAINT "admins_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "runner_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

