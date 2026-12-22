-- CreateEnum
CREATE TYPE "PatientFrequency" AS ENUM ('weekly', 'biweekly', 'monthly', 'occasional');

-- AlterTable
ALTER TABLE "patient_months" ADD COLUMN     "invoice_number" TEXT;

-- AlterTable
ALTER TABLE "patients" ADD COLUMN     "cpf_encrypted" TEXT,
ADD COLUMN     "erased_at" TIMESTAMP(3),
ADD COLUMN     "frequency" "PatientFrequency",
ADD COLUMN     "payer_encrypted" TEXT,
ADD COLUMN     "start_date" DATE;

