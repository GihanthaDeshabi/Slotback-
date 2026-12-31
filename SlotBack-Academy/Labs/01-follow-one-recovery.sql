-- Lab 01: follow the newest recovery of one business. Read only.
-- Change the name in "chosen", or give it to the runner:
--   node SlotBack-Academy/Tools/lab.mjs 01 "Bright Path"

-- 1. The opening and the visit it came from.
WITH chosen AS (SELECT id, name FROM "Business" WHERE name = 'Palm & Pine')
SELECT o.status AS opening, o."closeReason" AS reason, a.status AS original_visit, a.version, c.name AS original_customer, o."serviceName" AS service, o."startsAt" AS starts_utc
FROM "Opening" o JOIN chosen b ON b.id = o."businessId"
JOIN "Appointment" a ON a.id = o."originalAppointmentId" JOIN "Customer" c ON c.id = a."customerId"
ORDER BY o."createdAt" DESC, o.id DESC LIMIT 1;

-- 2. Who was considered, in queue order.
WITH chosen AS (SELECT id, name FROM "Business" WHERE name = 'Palm & Pine'),
newest AS (SELECT o.id FROM "Opening" o JOIN chosen b ON b.id = o."businessId" ORDER BY o."createdAt" DESC, o.id DESC LIMIT 1)
SELECT c.name AS person, d.offered, d.code, d.reason
FROM "CandidateDecision" d JOIN newest n ON n.id = d."openingId"
JOIN "WaitlistEntry" w ON w.id = d."entryId" JOIN "Customer" c ON c.id = w."customerId"
ORDER BY w."joinedAt", d."decidedAt";

-- 3. Offers, holds and the replacement visit.
WITH chosen AS (SELECT id, name FROM "Business" WHERE name = 'Palm & Pine'),
newest AS (SELECT o.id FROM "Opening" o JOIN chosen b ON b.id = o."businessId" ORDER BY o."createdAt" DESC, o.id DESC LIMIT 1)
SELECT c.name AS person, x.status AS offer, x."sentAt" AS sent_utc, x."expiresAt" AS ends_utc, h.status AS hold, r.kind AS reservation, a.status AS replacement, a."paidMinor" AS paid_minor
FROM "Offer" x JOIN newest n ON n.id = x."openingId" JOIN "Customer" c ON c.id = x."customerId"
LEFT JOIN "Hold" h ON h."offerId" = x.id LEFT JOIN "Reservation" r ON r."holdId" = h.id LEFT JOIN "Appointment" a ON a.id = r."appointmentId"
ORDER BY x."sentAt", x.id;

-- 4. The audit trail. seq gives the order when two events share a business time.
WITH chosen AS (SELECT id, name FROM "Business" WHERE name = 'Palm & Pine'),
newest AS (SELECT o.id FROM "Opening" o JOIN chosen b ON b.id = o."businessId" ORDER BY o."createdAt" DESC, o.id DESC LIMIT 1)
SELECT e.at AS business_time_utc, e."actorName" AS actor, e.type, e.detail
FROM "AuditEvent" e JOIN newest n ON n.id = e."openingId" ORDER BY e.seq;
