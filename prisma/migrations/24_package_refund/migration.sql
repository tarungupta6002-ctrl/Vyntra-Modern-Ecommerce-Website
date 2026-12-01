-- Part refund for one seller's package that the courier brought back (RTO).
CREATE TABLE "PackageRefund" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'INITIATED',
    "initiatedBy" TEXT NOT NULL,
    "razorpayPaymentId" TEXT,
    "razorpayRefundId" TEXT,
    "failureReason" TEXT,
    "gatewayResponse" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PackageRefund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PackageRefund_shipmentId_key" ON "PackageRefund"("shipmentId");
CREATE UNIQUE INDEX "PackageRefund_razorpayRefundId_key" ON "PackageRefund"("razorpayRefundId");
CREATE INDEX "PackageRefund_orderId_idx" ON "PackageRefund"("orderId");
CREATE INDEX "PackageRefund_status_idx" ON "PackageRefund"("status");

ALTER TABLE "PackageRefund" ADD CONSTRAINT "PackageRefund_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "VendorShipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PackageRefund" ADD CONSTRAINT "PackageRefund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
