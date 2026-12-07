-- CreateEnum
CREATE TYPE "InvoiceMode" AS ENUM ('per_session', 'fixed_day', 'last_business_day');

-- CreateEnum
CREATE TYPE "RevenueSource" AS ENUM ('reported', 'patients');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('nfse', 'nfse_receipt');

-- CreateEnum
CREATE TYPE "PatientStatus" AS ENUM ('active', 'paused', 'archived');

-- CreateEnum
CREATE TYPE "ObligationType" AS ENUM ('pro_labore', 'invoices', 'das', 'darf_inss_irrf', 'dctfweb', 'dmed', 'defis');

-- CreateEnum
CREATE TYPE "TaxTableKind" AS ENUM ('simples', 'payroll');

-- CreateEnum
CREATE TYPE "ReminderMoment" AS ENUM ('day_before', 'same_day');

-- CreateEnum
CREATE TYPE "ReminderChannel" AS ENUM ('email');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "totp_secret_encrypted" TEXT,
    "totp_enabled_at" TIMESTAMP(3),
    "recovery_code_hashes" TEXT[],
    "terms_version" TEXT,
    "terms_accepted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "mfa_pending" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "magic_link_tokens" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "magic_link_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "trade_name" TEXT NOT NULL,
    "activity_start" DATE NOT NULL,
    "factor_r_target" DECIMAL(4,3) NOT NULL DEFAULT 0.28,
    "include_cpp_in_payroll" BOOLEAN NOT NULL DEFAULT false,
    "pro_labore_day" INTEGER NOT NULL DEFAULT 5,
    "invoice_mode" "InvoiceMode" NOT NULL DEFAULT 'last_business_day',
    "invoice_day" INTEGER,
    "irrf_dependents" INTEGER NOT NULL DEFAULT 0,
    "email_reminders" BOOLEAN NOT NULL DEFAULT true,
    "calendar_token_hash" TEXT,
    "calendar_token_encrypted" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_records" (
    "company_id" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "revenue_cents" INTEGER,
    "revenue_source" "RevenueSource" NOT NULL DEFAULT 'reported',
    "pro_labore_cents" INTEGER,
    "pro_labore_paid_at" TIMESTAMP(3),
    "other_payroll_cents" INTEGER NOT NULL DEFAULT 0,
    "actual_das_cents" INTEGER,
    "closed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_records_pkey" PRIMARY KEY ("company_id","month")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "nickname_encrypted" TEXT NOT NULL,
    "session_fee_cents" INTEGER NOT NULL,
    "default_sessions_per_month" INTEGER NOT NULL,
    "document_type" "DocumentType" NOT NULL DEFAULT 'nfse',
    "status" "PatientStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_months" (
    "patient_id" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "sessions" INTEGER NOT NULL,
    "session_fee_cents" INTEGER NOT NULL,
    "invoice_issued_at" TIMESTAMP(3),
    "receipt_issued_at" TIMESTAMP(3),

    CONSTRAINT "patient_months_pkey" PRIMARY KEY ("patient_id","month")
);

-- CreateTable
CREATE TABLE "obligation_statuses" (
    "company_id" UUID NOT NULL,
    "type" "ObligationType" NOT NULL,
    "reference" TEXT NOT NULL,
    "due_date" DATE NOT NULL,
    "done_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "obligation_statuses_pkey" PRIMARY KEY ("company_id","type","reference")
);

-- CreateTable
CREATE TABLE "tax_tables" (
    "id" TEXT NOT NULL,
    "kind" "TaxTableKind" NOT NULL,
    "valid_from" CHAR(7) NOT NULL,
    "valid_to" CHAR(7),
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audited_calculations" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "inputs" JSONB NOT NULL,
    "tax_table_ids" TEXT[],
    "result" JSONB NOT NULL,
    "engine_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audited_calculations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sent_reminders" (
    "company_id" UUID NOT NULL,
    "type" "ObligationType" NOT NULL,
    "reference" TEXT NOT NULL,
    "moment" "ReminderMoment" NOT NULL,
    "channel" "ReminderChannel" NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sent_reminders_pkey" PRIMARY KEY ("company_id","type","reference","moment","channel")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "magic_link_tokens_token_hash_key" ON "magic_link_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "magic_link_tokens_email_idx" ON "magic_link_tokens"("email");

-- CreateIndex
CREATE UNIQUE INDEX "companies_user_id_key" ON "companies"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "companies_calendar_token_hash_key" ON "companies"("calendar_token_hash");

-- CreateIndex
CREATE INDEX "patients_company_id_idx" ON "patients"("company_id");

-- CreateIndex
CREATE INDEX "audited_calculations_company_id_month_idx" ON "audited_calculations"("company_id", "month");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_records" ADD CONSTRAINT "monthly_records_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_months" ADD CONSTRAINT "patient_months_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligation_statuses" ADD CONSTRAINT "obligation_statuses_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audited_calculations" ADD CONSTRAINT "audited_calculations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sent_reminders" ADD CONSTRAINT "sent_reminders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
