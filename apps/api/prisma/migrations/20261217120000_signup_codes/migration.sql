-- CreateTable
CREATE TABLE "signup_codes" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),

    CONSTRAINT "signup_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "signup_codes_email_created_at_idx" ON "signup_codes"("email", "created_at");

ALTER TABLE "signup_codes" ADD CONSTRAINT "signup_codes_attempts_check" CHECK ("attempts" >= 0);
