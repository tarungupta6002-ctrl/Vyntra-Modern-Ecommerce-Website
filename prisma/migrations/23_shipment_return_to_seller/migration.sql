-- Packages the courier brought back to the seller (RTO): when and why. Additive: two nullable columns.

-- AlterTable
ALTER TABLE "VendorShipment" ADD COLUMN     "returnReason" TEXT,
ADD COLUMN     "returnedToSellerAt" TIMESTAMP(3);
