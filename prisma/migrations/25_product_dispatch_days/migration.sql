-- Working days a seller needs to ship a product after an order (null = standard 2 days),
-- and the value as it was when each item was ordered.
ALTER TABLE "Product" ADD COLUMN "dispatchDays" INTEGER;
ALTER TABLE "OrderItem" ADD COLUMN "dispatchDaysSnapshot" INTEGER;
