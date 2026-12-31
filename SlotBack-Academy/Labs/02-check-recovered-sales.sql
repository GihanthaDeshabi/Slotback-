-- Lab 02: work out recovered sales from the stored rows. Read only.
--   node SlotBack-Academy/Tools/lab.mjs 02 "Palm & Pine"

-- 1. Every replacement on 30 December 2026, and whether it counts.
WITH chosen AS (SELECT id, name, timezone FROM "Business" WHERE name = 'Palm & Pine')
SELECT c.name AS person, a."serviceName" AS service, a.status, a."paidMinor" AS paid_minor,
       (a.status = 'COMPLETED' AND a."paidMinor" IS NOT NULL) AS counts
FROM "Appointment" a JOIN chosen b ON b.id = a."businessId" JOIN "Customer" c ON c.id = a."customerId"
WHERE a.source = 'RECOVERY' AND (a."startsAt" AT TIME ZONE b.timezone)::date = '2026-12-30'
ORDER BY a."startsAt", a.id;

-- 2. The sum. Divide by 100 for LKR. The report also leaves out customers who only moved
--    another visit of their own, so it can be lower than this sum, never higher.
WITH chosen AS (SELECT id, name, timezone, currency FROM "Business" WHERE name = 'Palm & Pine')
SELECT b.currency, coalesce(sum(a."paidMinor"), 0) AS recovered_minor, (coalesce(sum(a."paidMinor"), 0) / 100.0)::numeric(12, 2) AS recovered
FROM chosen b LEFT JOIN "Appointment" a ON a."businessId" = b.id AND a.source = 'RECOVERY' AND a.status = 'COMPLETED'
  AND (a."startsAt" AT TIME ZONE b.timezone)::date = '2026-12-30'
GROUP BY b.currency;
