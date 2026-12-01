-- Legal (manufacturer, origin...), tax (HSN, GST rate) and package details on products,
-- and the HSN / GST rate an order item was sold with. Additive only: new nullable columns.

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "countryOfOrigin" TEXT,
ADD COLUMN     "genericName" TEXT,
ADD COLUMN     "gstRatePercent" DECIMAL(5,2),
ADD COLUMN     "hsnCode" TEXT,
ADD COLUMN     "importerDetails" TEXT,
ADD COLUMN     "manufacturerDetails" TEXT,
ADD COLUMN     "netQuantity" TEXT,
ADD COLUMN     "packageHeightCm" DECIMAL(7,1),
ADD COLUMN     "packageLengthCm" DECIMAL(7,1),
ADD COLUMN     "packageWeightGrams" INTEGER,
ADD COLUMN     "packageWidthCm" DECIMAL(7,1),
ADD COLUMN     "packerDetails" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "gstRateSnapshot" DECIMAL(5,2),
ADD COLUMN     "hsnCodeSnapshot" TEXT;
