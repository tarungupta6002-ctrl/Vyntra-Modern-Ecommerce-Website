-- A cart line is product + option + seller, so the same item bought from two sellers stays as two lines.
-- Existing lines keep their seller (offer id, or "" for the listing's own seller); no rows are removed.

-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "sellerKey" TEXT NOT NULL DEFAULT '';

-- Backfill from the stored seller offer
UPDATE "CartItem" SET "sellerKey" = COALESCE("sellerOfferId", '');

-- DropIndex
DROP INDEX "CartItem_cartId_productId_variantId_key";

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_productId_variantId_sellerKey_key" ON "CartItem"("cartId", "productId", "variantId", "sellerKey");
