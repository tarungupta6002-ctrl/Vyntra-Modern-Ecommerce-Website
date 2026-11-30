-- Seller payout bank accounts: sellers add or change them, an admin approves before use.
-- Additive only: one enum and one new table, no changes to existing data.

-- CreateEnum
CREATE TYPE "BankAccountRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "VendorBankAccountRequest" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "accountHolderName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "ifsc" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "status" "BankAccountRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VendorBankAccountRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VendorBankAccountRequest_vendorId_status_idx" ON "VendorBankAccountRequest"("vendorId", "status");

-- CreateIndex
CREATE INDEX "VendorBankAccountRequest_status_idx" ON "VendorBankAccountRequest"("status");

-- AddForeignKey
ALTER TABLE "VendorBankAccountRequest" ADD CONSTRAINT "VendorBankAccountRequest_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
