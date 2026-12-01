-- Changes a seller made to an approved listing (photos, description, specs...), for an admin to check.
-- Additive only: two columns and an index; existing products start with nothing to check.

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "changedAfterReviewAt" TIMESTAMP(3),
ADD COLUMN     "changedFields" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "Product_changedAfterReviewAt_idx" ON "Product"("changedAfterReviewAt");
