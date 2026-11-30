-- New seller listings are checked by an admin before they go live.
-- Additive: one enum, five columns and an index. Products that are live today are marked APPROVED
-- so nothing disappears from the store; everything else starts as NOT_SUBMITTED.

-- CreateEnum
CREATE TYPE "ProductReviewStatus" AS ENUM ('NOT_SUBMITTED', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewStatus" "ProductReviewStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
ADD COLUMN     "reviewSubmittedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

-- Keep today's live products live
UPDATE "Product" SET "reviewStatus" = 'APPROVED', "reviewedAt" = CURRENT_TIMESTAMP WHERE "isPublished" = true;

-- CreateIndex
CREATE INDEX "Product_reviewStatus_idx" ON "Product"("reviewStatus");
