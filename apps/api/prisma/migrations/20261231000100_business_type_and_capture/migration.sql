-- Wording and icons per kind of business. Everything registered before this column existed was a salon.
CREATE TYPE "BusinessType" AS ENUM ('SALON', 'PHYSIOTHERAPY', 'TUTORING', 'VEHICLE_SERVICE', 'DENTAL', 'OTHER');
ALTER TABLE "Business" ADD COLUMN "type" "BusinessType" NOT NULL DEFAULT 'SALON';
ALTER TABLE "Business" ALTER COLUMN "type" SET DEFAULT 'OTHER';

-- In a migration of its own: PostgreSQL cannot use a new enum value in the transaction that adds it.
ALTER TYPE "DeliveryStatus" ADD VALUE 'CAPTURED' BEFORE 'SENT';
