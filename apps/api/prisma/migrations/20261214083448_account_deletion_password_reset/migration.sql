-- AlterTable
ALTER TABLE "users" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3),
ALTER COLUMN "phone" DROP NOT NULL;

-- CreateTable
CREATE TABLE "password_reset_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),

    CONSTRAINT "password_reset_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "password_reset_codes_user_id_created_at_idx" ON "password_reset_codes"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "password_reset_codes" ADD CONSTRAINT "password_reset_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- An active account always has a phone number; a deleted one keeps no login.
ALTER TABLE "users" ADD CONSTRAINT "users_phone_unless_deleted_check"
    CHECK (("deleted_at" IS NULL) = ("phone" IS NOT NULL));
ALTER TABLE "users" ADD CONSTRAINT "users_deleted_without_password_check"
    CHECK ("deleted_at" IS NULL OR "password_hash" IS NULL);
ALTER TABLE "password_reset_codes" ADD CONSTRAINT "password_reset_codes_attempts_check"
    CHECK ("attempts" >= 0);
