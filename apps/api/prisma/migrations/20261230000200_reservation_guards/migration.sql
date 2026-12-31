-- Rules PostgreSQL enforces and Prisma cannot describe.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- The final guard against double booking. '[)' makes back-to-back visits legal.
ALTER TABLE "Reservation"
  ADD CONSTRAINT "reservation_valid_interval" CHECK ("endsAt" > "startsAt"),
  ADD CONSTRAINT "reservation_has_one_source" CHECK (
    ("kind" = 'APPOINTMENT' AND "appointmentId" IS NOT NULL) OR
    ("kind" = 'HOLD' AND "holdId" IS NOT NULL AND "appointmentId" IS NULL)
  ),
  ADD CONSTRAINT "reservation_no_staff_overlap" EXCLUDE USING gist (
    "businessId" WITH =, "staffId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&
  ),
  ADD CONSTRAINT "reservation_no_customer_overlap" EXCLUDE USING gist (
    "businessId" WITH =, "customerId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&
  );

ALTER TABLE "Appointment"
  ADD CONSTRAINT "appointment_valid_interval" CHECK ("endsAt" > "startsAt"),
  ADD CONSTRAINT "appointment_money" CHECK ("priceMinor" >= 0 AND ("paidMinor" IS NULL OR "paidMinor" >= 0)),
  -- Money can exist only on a visit that happened.
  ADD CONSTRAINT "appointment_paid_only_when_attended" CHECK ("paidMinor" IS NULL OR "status" = 'COMPLETED'),
  ADD CONSTRAINT "appointment_recovery_source" CHECK (("source" = 'RECOVERY') = ("openingId" IS NOT NULL));

ALTER TABLE "Opening" ADD CONSTRAINT "opening_valid_interval" CHECK ("endsAt" > "startsAt");
ALTER TABLE "DiaryBlock" ADD CONSTRAINT "diary_block_valid_interval" CHECK ("endsAt" > "startsAt");
ALTER TABLE "Offer" ADD CONSTRAINT "offer_valid_window" CHECK ("expiresAt" > "sentAt");
ALTER TABLE "Hold" ADD CONSTRAINT "hold_valid_window" CHECK ("expiresAt" > "createdAt");
ALTER TABLE "Service" ADD CONSTRAINT "service_values" CHECK ("durationMin" BETWEEN 5 AND 720 AND "priceMinor" >= 0);
ALTER TABLE "StaffHours" ADD CONSTRAINT "staff_hours_values" CHECK (
  "weekday" BETWEEN 1 AND 7 AND "startMin" >= 0 AND "endMin" <= 1440 AND "endMin" > "startMin");
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "waitlist_values" CHECK (
  "dateTo" >= "dateFrom" AND "timeFromMin" >= 0 AND "timeToMin" <= 1440 AND "timeToMin" > "timeFromMin"
  AND "durationMin" > 0 AND "minNoticeMinutes" >= 0);

-- One live offer per opening, one live offer per person, one live hold per opening.
CREATE UNIQUE INDEX "offer_one_open_per_opening" ON "Offer" ("openingId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "offer_one_open_per_customer" ON "Offer" ("businessId", "customerId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "hold_one_active_per_opening" ON "Hold" ("openingId") WHERE "status" = 'ACTIVE';

-- One live replacement per opening.
CREATE UNIQUE INDEX "appointment_one_live_replacement" ON "Appointment" ("openingId")
  WHERE "openingId" IS NOT NULL AND "status" <> 'CANCELLED';

-- One queue place per customer and service.
CREATE UNIQUE INDEX "waitlist_one_place" ON "WaitlistEntry" ("businessId", "customerId", "serviceId")
  WHERE "status" IN ('ACTIVE', 'PAUSED');
