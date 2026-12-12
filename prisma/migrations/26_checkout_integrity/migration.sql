BEGIN;

ALTER TABLE "Order" ADD COLUMN "checkoutKey" TEXT;
CREATE UNIQUE INDEX "Order_userId_checkoutKey_key" ON "Order"("userId", "checkoutKey");
ALTER TABLE "Address" ADD COLUMN "isOrderSnapshot" BOOLEAN NOT NULL DEFAULT false;

-- Preserve the currently stored delivery details of legacy orders before addresses can be edited.
-- Details overwritten before this migration cannot be reconstructed from the current database.
LOCK TABLE "Address", "Order" IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO "Address" (
  "id", "userId", "fullName", "phone", "streetAddress", "locality", "landmark",
  "city", "state", "postalCode", "country", "addressType", "isDefault", "isOrderSnapshot", "createdAt", "updatedAt"
)
SELECT 'order-snapshot-' || a."id", a."userId", a."fullName", a."phone", a."streetAddress", a."locality", a."landmark",
  a."city", a."state", a."postalCode", a."country", a."addressType", false, true, a."createdAt", CURRENT_TIMESTAMP
FROM "Address" a
WHERE EXISTS (SELECT 1 FROM "Order" o WHERE o."shippingAddressId" = a."id");

UPDATE "Order" SET "shippingAddressId" = 'order-snapshot-' || "shippingAddressId"
WHERE "shippingAddressId" IS NOT NULL;

COMMIT;
