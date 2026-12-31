-- Lab 04: the visit, the buffer and the database rule against overlaps. Read only.
--   node SlotBack-Academy/Tools/lab.mjs 04 "Coast Movement"

-- 1. Occupied time per provider. busy_until is later than visit_ends when a service has a buffer.
WITH chosen AS (SELECT id, name, timezone FROM "Business" WHERE name = 'Coast Movement')
SELECT s.name AS provider, r.kind, to_char(r."startsAt" AT TIME ZONE b.timezone, 'DD Mon HH24:MI') AS starts,
       to_char(r."endsAt" AT TIME ZONE b.timezone, 'HH24:MI') AS visit_ends, to_char(r."busyUntil" AT TIME ZONE b.timezone, 'HH24:MI') AS busy_until
FROM "Reservation" r JOIN chosen b ON b.id = r."businessId" JOIN "Staff" s ON s.id = r."staffId"
ORDER BY r."startsAt", s.name LIMIT 20;

-- 2. Working periods. Two rows for one weekday are a split shift.
WITH chosen AS (SELECT id, name FROM "Business" WHERE name = 'Coast Movement')
SELECT s.name AS provider, h.weekday, make_time(h."startMin" / 60, h."startMin" % 60, 0) AS from_time, make_time(h."endMin" / 60, h."endMin" % 60, 0) AS to_time
FROM "StaffHours" h JOIN chosen b ON b.id = h."businessId" JOIN "Staff" s ON s.id = h."staffId" WHERE h.weekday = 3 ORDER BY s.name, h."startMin";

-- 3. The two exclusion constraints on Reservation.
SELECT conname AS constraint_name, pg_get_constraintdef(oid) AS rule FROM pg_constraint
WHERE conrelid = '"Reservation"'::regclass AND contype = 'x' ORDER BY conname;
