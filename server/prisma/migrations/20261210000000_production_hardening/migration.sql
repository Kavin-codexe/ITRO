ALTER TABLE "Institution"
ADD COLUMN "isApproved" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Payment"
ADD COLUMN "gatewayOrderId" TEXT,
ADD COLUMN "gatewayPaymentId" TEXT,
ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN "rawStatus" TEXT;

CREATE UNIQUE INDEX "Payment_gatewayPaymentId_key"
ON "Payment"("gatewayPaymentId");

ALTER TABLE "PlatformSetting"
ADD COLUMN "razorpayWebhookSecret" TEXT;
