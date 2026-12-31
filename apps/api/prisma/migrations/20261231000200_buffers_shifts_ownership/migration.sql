-- Buffers, split shifts, honest delivery status, and one owner for every linked row.
-- Additive: no row is deleted. If any existing link crossed two businesses, the whole migration
-- would stop here without changing anything.

-- 1. The only delivery channel so far was the simulated one, so nothing was ever sent.
UPDATE "Delivery" SET "status" = 'CAPTURED', "sentAt" = NULL WHERE "status" = 'SENT';

-- 2. Time to clean up or prepare. Zero keeps every existing booking exactly as it was.
ALTER TABLE "Service" ADD COLUMN "bufferMin" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "service_buffer" CHECK ("bufferMin" BETWEEN 0 AND 240);
ALTER TABLE "Appointment" ADD COLUMN "bufferMin" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "appointment_buffer" CHECK ("bufferMin" >= 0);
ALTER TABLE "Opening" ADD COLUMN "bufferMin" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "opening_buffer" CHECK ("bufferMin" >= 0);

ALTER TABLE "Reservation" ADD COLUMN "busyUntil" TIMESTAMPTZ(3);
UPDATE "Reservation" SET "busyUntil" = "endsAt";
ALTER TABLE "Reservation" ALTER COLUMN "busyUntil" SET NOT NULL,
  ADD CONSTRAINT "reservation_buffer_after_end" CHECK ("busyUntil" >= "endsAt"),
  -- The provider is busy until the buffer ends; the customer only until the visit ends.
  DROP CONSTRAINT "reservation_no_staff_overlap",
  ADD CONSTRAINT "reservation_no_staff_overlap" EXCLUDE USING gist (
    "businessId" WITH =, "staffId" WITH =, tstzrange("startsAt", "busyUntil", '[)') WITH &&
  );

-- 3. Several working periods a day, never overlapping.
DROP INDEX "StaffHours_staffId_weekday_key";
CREATE UNIQUE INDEX "StaffHours_staffId_weekday_startMin_key" ON "StaffHours"("staffId", "weekday", "startMin");
ALTER TABLE "StaffHours" ADD CONSTRAINT "staff_hours_no_overlap" EXCLUDE USING gist (
  "staffId" WITH =, "weekday" WITH =, int4range("startMin", "endMin", '[)') WITH &&
);

-- 4. Every link carries the business, so PostgreSQL itself refuses a link between two businesses.
ALTER TABLE "CandidateDecision" ADD COLUMN "businessId" UUID;
UPDATE "CandidateDecision" d SET "businessId" = o."businessId" FROM "Opening" o WHERE o."id" = d."openingId";
ALTER TABLE "CandidateDecision" ALTER COLUMN "businessId" SET NOT NULL;

ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_openingId_fkey";
ALTER TABLE "AuditEvent" DROP CONSTRAINT "AuditEvent_openingId_fkey";
ALTER TABLE "CandidateDecision" DROP CONSTRAINT "CandidateDecision_entryId_fkey";
ALTER TABLE "CandidateDecision" DROP CONSTRAINT "CandidateDecision_openingId_fkey";
ALTER TABLE "Delivery" DROP CONSTRAINT "Delivery_offerId_fkey";
ALTER TABLE "Delivery" DROP CONSTRAINT "Delivery_openingId_fkey";
ALTER TABLE "Hold" DROP CONSTRAINT "Hold_offerId_fkey";
ALTER TABLE "Hold" DROP CONSTRAINT "Hold_openingId_fkey";
ALTER TABLE "Offer" DROP CONSTRAINT "Offer_entryId_fkey";
ALTER TABLE "Offer" DROP CONSTRAINT "Offer_openingId_fkey";
ALTER TABLE "Opening" DROP CONSTRAINT "Opening_originalAppointmentId_fkey";
ALTER TABLE "Reservation" DROP CONSTRAINT "Reservation_appointmentId_fkey";
ALTER TABLE "Reservation" DROP CONSTRAINT "Reservation_holdId_fkey";

CREATE UNIQUE INDEX "Delivery_businessId_offerId_key" ON "Delivery"("businessId", "offerId");
CREATE UNIQUE INDEX "Hold_businessId_id_key" ON "Hold"("businessId", "id");
CREATE UNIQUE INDEX "Hold_businessId_offerId_key" ON "Hold"("businessId", "offerId");
CREATE UNIQUE INDEX "Offer_businessId_id_key" ON "Offer"("businessId", "id");
CREATE UNIQUE INDEX "Opening_businessId_id_key" ON "Opening"("businessId", "id");
CREATE UNIQUE INDEX "Opening_businessId_originalAppointmentId_key" ON "Opening"("businessId", "originalAppointmentId");
CREATE UNIQUE INDEX "Reservation_businessId_appointmentId_key" ON "Reservation"("businessId", "appointmentId");
CREATE UNIQUE INDEX "Reservation_businessId_holdId_key" ON "Reservation"("businessId", "holdId");
CREATE UNIQUE INDEX "WaitlistEntry_businessId_id_key" ON "WaitlistEntry"("businessId", "id");

ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_businessId_openingId_fkey" FOREIGN KEY ("businessId", "openingId") REFERENCES "Opening"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_businessId_appointmentId_fkey" FOREIGN KEY ("businessId", "appointmentId") REFERENCES "Appointment"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_businessId_holdId_fkey" FOREIGN KEY ("businessId", "holdId") REFERENCES "Hold"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Opening" ADD CONSTRAINT "Opening_businessId_originalAppointmentId_fkey" FOREIGN KEY ("businessId", "originalAppointmentId") REFERENCES "Appointment"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Opening" ADD CONSTRAINT "Opening_businessId_rootOpeningId_fkey" FOREIGN KEY ("businessId", "rootOpeningId") REFERENCES "Opening"("businessId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "CandidateDecision" ADD CONSTRAINT "CandidateDecision_businessId_openingId_fkey" FOREIGN KEY ("businessId", "openingId") REFERENCES "Opening"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CandidateDecision" ADD CONSTRAINT "CandidateDecision_businessId_entryId_fkey" FOREIGN KEY ("businessId", "entryId") REFERENCES "WaitlistEntry"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_businessId_openingId_fkey" FOREIGN KEY ("businessId", "openingId") REFERENCES "Opening"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_businessId_entryId_fkey" FOREIGN KEY ("businessId", "entryId") REFERENCES "WaitlistEntry"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Hold" ADD CONSTRAINT "Hold_businessId_openingId_fkey" FOREIGN KEY ("businessId", "openingId") REFERENCES "Opening"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Hold" ADD CONSTRAINT "Hold_businessId_offerId_fkey" FOREIGN KEY ("businessId", "offerId") REFERENCES "Offer"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_businessId_openingId_fkey" FOREIGN KEY ("businessId", "openingId") REFERENCES "Opening"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_businessId_offerId_fkey" FOREIGN KEY ("businessId", "offerId") REFERENCES "Offer"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_businessId_openingId_fkey" FOREIGN KEY ("businessId", "openingId") REFERENCES "Opening"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_businessId_appointmentId_fkey" FOREIGN KEY ("businessId", "appointmentId") REFERENCES "Appointment"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
