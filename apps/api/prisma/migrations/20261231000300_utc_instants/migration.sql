-- Corrects stored instants on servers whose default time zone is not UTC.
-- The API used to connect in the server's time zone, and Prisma's adapter leaves out the offset, so
-- 09:30 in Colombo was stored as 04:00. Reading undid the same shift, so the app looked right.
-- From this version the API connects in UTC. This moves each instant to its real value; on a server
-- that already runs in UTC every statement changes nothing. No row is added or deleted.
DO $$
DECLARE zone text := current_setting('TimeZone');
BEGIN
  IF zone IN ('UTC', 'Etc/UTC', 'GMT') THEN RETURN; END IF;

  -- Rows move one by one, so a half-moved diary must not be compared with itself.
  ALTER TABLE "Reservation" DROP CONSTRAINT "reservation_no_staff_overlap", DROP CONSTRAINT "reservation_no_customer_overlap";

  UPDATE "Business" SET "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "User" SET "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Membership" SET "archivedAt" = ("archivedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Session" SET "expiresAt" = ("expiresAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "revokedAt" = ("revokedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Staff" SET "archivedAt" = ("archivedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Service" SET "archivedAt" = ("archivedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "DiaryBlock" SET "startsAt" = ("startsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "endsAt" = ("endsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Customer" SET "optedOutAt" = ("optedOutAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "archivedAt" = ("archivedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Appointment" SET "startsAt" = ("startsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "endsAt" = ("endsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "paidAt" = ("paidAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "outcomeAt" = ("outcomeAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "cancelledAt" = ("cancelledAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Reservation" SET "startsAt" = ("startsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "endsAt" = ("endsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "busyUntil" = ("busyUntil" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "WaitlistEntry" SET "consentAt" = ("consentAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "joinedAt" = ("joinedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "closedAt" = ("closedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Opening" SET "startsAt" = ("startsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "endsAt" = ("endsAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "resumeAt" = ("resumeAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "closedAt" = ("closedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "updatedAt" = ("updatedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "CandidateDecision" SET "decidedAt" = ("decidedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Offer" SET "sentAt" = ("sentAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "expiresAt" = ("expiresAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "respondedAt" = ("respondedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Hold" SET "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "expiresAt" = ("expiresAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "resolvedAt" = ("resolvedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "Delivery" SET "createdAt" = ("createdAt" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "sentAt" = ("sentAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "AuditEvent" SET "at" = ("at" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "recordedAt" = ("recordedAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  UPDATE "DemoClock" SET "demoTime" = ("demoTime" AT TIME ZONE zone) AT TIME ZONE 'UTC',
    "anchoredAt" = ("anchoredAt" AT TIME ZONE zone) AT TIME ZONE 'UTC';
  -- PostgreSQL's own clock set the retry times, so only waiting messages are made due again.
  UPDATE "Delivery" SET "nextAttemptAt" = now() WHERE "status" = 'PENDING';

  ALTER TABLE "Reservation"
    ADD CONSTRAINT "reservation_no_staff_overlap" EXCLUDE USING gist (
      "businessId" WITH =, "staffId" WITH =, tstzrange("startsAt", "busyUntil", '[)') WITH &&),
    ADD CONSTRAINT "reservation_no_customer_overlap" EXCLUDE USING gist (
      "businessId" WITH =, "customerId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&);
END $$;
