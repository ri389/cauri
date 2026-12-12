-- ============================================================================
-- Application role privileges (hand-written).
-- The API connects as "cauri_app": it can read and write business tables but
-- can never alter the schema. Privileges apply to every table created below.
-- Skipped when the role does not exist (e.g. a throwaway shadow database).
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cauri_app') THEN
    GRANT USAGE ON SCHEMA public TO cauri_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cauri_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO cauri_app;
  END IF;
END $$;

-- CreateEnum
CREATE TYPE "client_type" AS ENUM ('WEB', 'MOBILE');

-- CreateEnum
CREATE TYPE "frequency" AS ENUM ('WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "payout_order_mode" AS ENUM ('MANUAL', 'RANDOM_DRAW');

-- CreateEnum
CREATE TYPE "tontine_status" AS ENUM ('DRAFT', 'MEMBERS_LOCKED', 'ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "membership_role" AS ENUM ('ORGANIZER', 'MEMBER');

-- CreateEnum
CREATE TYPE "membership_status" AS ENUM ('ACTIVE', 'LEFT', 'REMOVED');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('CASH', 'MTN_MOMO', 'MOOV_MONEY');

-- CreateEnum
CREATE TYPE "contribution_status" AS ENUM ('PENDING', 'DECLARED', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "declaration_status" AS ENUM ('SUBMITTED', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "audit_action" AS ENUM ('TONTINE_CREATED', 'TONTINE_UPDATED', 'TONTINE_CANCELLED', 'INVITATION_CREATED', 'INVITATION_REVOKED', 'MEMBER_JOINED', 'MEMBER_LEFT', 'MEMBER_REMOVED', 'MEMBERS_LOCKED', 'MEMBERS_UNLOCKED', 'PAYOUT_ORDER_SET', 'DRAW_COMMITTED', 'DRAW_REVEALED', 'TONTINE_STARTED', 'CONTRIBUTION_DECLARED', 'DECLARATION_CONFIRMED', 'DECLARATION_REJECTED', 'PAYMENT_RECORDED', 'PAYOUT_RECORDED', 'TONTINE_COMPLETED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "phone_verified_at" TIMESTAMPTZ(3),
    "password_hash" TEXT,
    "display_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "client_type" "client_type" NOT NULL,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_reason" TEXT,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tontines" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contribution_amount" INTEGER NOT NULL,
    "frequency" "frequency" NOT NULL,
    "start_date" DATE NOT NULL,
    "payout_order_mode" "payout_order_mode" NOT NULL,
    "grace_period_days" INTEGER NOT NULL DEFAULT 0,
    "status" "tontine_status" NOT NULL DEFAULT 'DRAFT',
    "organizer_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "tontines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "tontine_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "membership_role" NOT NULL,
    "status" "membership_status" NOT NULL DEFAULT 'ACTIVE',
    "payout_position" INTEGER,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(3),

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "tontine_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_draws" (
    "id" UUID NOT NULL,
    "tontine_id" UUID NOT NULL,
    "algorithm" TEXT NOT NULL,
    "participants" JSONB NOT NULL,
    "participants_hash" TEXT NOT NULL,
    "seed_commitment" TEXT NOT NULL,
    "committed_at" TIMESTAMPTZ(3) NOT NULL,
    "seed" TEXT,
    "revealed_at" TIMESTAMPTZ(3),
    "result_order" JSONB,

    CONSTRAINT "payout_draws_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rounds" (
    "id" UUID NOT NULL,
    "tontine_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "beneficiary_id" UUID NOT NULL,
    "expected_pot" INTEGER NOT NULL,

    CONSTRAINT "rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contributions" (
    "id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "amount_due" INTEGER NOT NULL,
    "status" "contribution_status" NOT NULL DEFAULT 'PENDING',
    "confirmed_at" TIMESTAMPTZ(3),

    CONSTRAINT "contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_declarations" (
    "id" UUID NOT NULL,
    "contribution_id" UUID NOT NULL,
    "declared_by_id" UUID NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" TEXT,
    "amount" INTEGER NOT NULL,
    "status" "declaration_status" NOT NULL DEFAULT 'SUBMITTED',
    "declared_late" BOOLEAN NOT NULL DEFAULT false,
    "declared_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "rejection_reason" TEXT,

    CONSTRAINT "payment_declarations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payouts" (
    "id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" TEXT,
    "recorded_by_id" UUID NOT NULL,
    "paid_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" BIGSERIAL NOT NULL,
    "tontine_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "actor_id" UUID,
    "action" "audit_action" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "request_id" TEXT,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "prev_hash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_status" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_session_id_idx" ON "refresh_tokens"("session_id");

-- CreateIndex
CREATE INDEX "tontines_organizer_id_idx" ON "tontines"("organizer_id");

-- CreateIndex
CREATE INDEX "memberships_user_id_idx" ON "memberships"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_tontine_id_user_id_key" ON "memberships"("tontine_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_tontine_id_payout_position_key" ON "memberships"("tontine_id", "payout_position");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_code_key" ON "invitations"("code");

-- CreateIndex
CREATE INDEX "invitations_tontine_id_idx" ON "invitations"("tontine_id");

-- CreateIndex
CREATE UNIQUE INDEX "payout_draws_tontine_id_key" ON "payout_draws"("tontine_id");

-- CreateIndex
CREATE UNIQUE INDEX "rounds_tontine_id_number_key" ON "rounds"("tontine_id", "number");

-- CreateIndex
CREATE INDEX "contributions_membership_id_idx" ON "contributions"("membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "contributions_round_id_membership_id_key" ON "contributions"("round_id", "membership_id");

-- CreateIndex
CREATE INDEX "payment_declarations_contribution_id_idx" ON "payment_declarations"("contribution_id");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_round_id_key" ON "payouts"("round_id");

-- CreateIndex
CREATE UNIQUE INDEX "audit_events_tontine_id_seq_key" ON "audit_events"("tontine_id", "seq");

-- CreateIndex
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_user_id_key_key" ON "idempotency_records"("user_id", "key");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tontines" ADD CONSTRAINT "tontines_organizer_id_fkey" FOREIGN KEY ("organizer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_tontine_id_fkey" FOREIGN KEY ("tontine_id") REFERENCES "tontines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_tontine_id_fkey" FOREIGN KEY ("tontine_id") REFERENCES "tontines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_draws" ADD CONSTRAINT "payout_draws_tontine_id_fkey" FOREIGN KEY ("tontine_id") REFERENCES "tontines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_tontine_id_fkey" FOREIGN KEY ("tontine_id") REFERENCES "tontines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_declarations" ADD CONSTRAINT "payment_declarations_contribution_id_fkey" FOREIGN KEY ("contribution_id") REFERENCES "contributions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_declarations" ADD CONSTRAINT "payment_declarations_declared_by_id_fkey" FOREIGN KEY ("declared_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_declarations" ADD CONSTRAINT "payment_declarations_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_tontine_id_fkey" FOREIGN KEY ("tontine_id") REFERENCES "tontines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- Business invariants enforced by the database (hand-written).
-- They duplicate @cauri/domain on purpose: defence in depth for money.
-- ============================================================================

-- Money is whole FCFA, positive and bounded (see D-004).
ALTER TABLE "tontines"
  ADD CONSTRAINT "tontines_contribution_amount_check"
    CHECK ("contribution_amount" BETWEEN 500 AND 5000000),
  ADD CONSTRAINT "tontines_grace_period_days_check"
    CHECK ("grace_period_days" BETWEEN 0 AND 14),
  ADD CONSTRAINT "tontines_name_check"
    CHECK (char_length("name") BETWEEN 3 AND 80);
ALTER TABLE "memberships"
  ADD CONSTRAINT "memberships_payout_position_check"
    CHECK ("payout_position" IS NULL OR "payout_position" BETWEEN 1 AND 100);
ALTER TABLE "rounds"
  ADD CONSTRAINT "rounds_number_check" CHECK ("number" BETWEEN 1 AND 100),
  ADD CONSTRAINT "rounds_expected_pot_check" CHECK ("expected_pot" > 0);
ALTER TABLE "contributions"
  ADD CONSTRAINT "contributions_amount_due_check" CHECK ("amount_due" > 0),
  ADD CONSTRAINT "contributions_confirmed_at_check"
    CHECK (("status" = 'CONFIRMED') = ("confirmed_at" IS NOT NULL));
ALTER TABLE "payment_declarations"
  ADD CONSTRAINT "payment_declarations_amount_check" CHECK ("amount" > 0),
  ADD CONSTRAINT "payment_declarations_rejection_check"
    CHECK (("status" = 'REJECTED') = ("rejection_reason" IS NOT NULL));
ALTER TABLE "payouts"
  ADD CONSTRAINT "payouts_amount_check" CHECK ("amount" > 0);
ALTER TABLE "audit_events"
  ADD CONSTRAINT "audit_events_seq_check" CHECK ("seq" >= 1),
  ADD CONSTRAINT "audit_events_hash_check"
    CHECK ("hash" ~ '^[0-9a-f]{64}$' AND "prev_hash" ~ '^[0-9a-f]{64}$');

-- At most one active (SUBMITTED or CONFIRMED) declaration per contribution:
-- a payment can never be counted twice, even without an idempotency key.
CREATE UNIQUE INDEX "payment_declarations_one_active_per_contribution"
  ON "payment_declarations" ("contribution_id")
  WHERE "status" IN ('SUBMITTED', 'CONFIRMED');

-- The audit log is append-only (see D-007).
CREATE FUNCTION "audit_events_reject_mutation"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "audit_events_no_update_or_delete"
  BEFORE UPDATE OR DELETE ON "audit_events"
  FOR EACH ROW EXECUTE FUNCTION "audit_events_reject_mutation"();

CREATE TRIGGER "audit_events_no_truncate"
  BEFORE TRUNCATE ON "audit_events"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_events_reject_mutation"();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cauri_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "audit_events" FROM cauri_app;
  END IF;
END $$;
