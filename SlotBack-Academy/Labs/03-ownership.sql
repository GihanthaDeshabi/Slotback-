-- Lab 03: who owns a row, and what stops two businesses from being linked. Read only.
--   node SlotBack-Academy/Tools/lab.mjs 03

-- 1. The same phone number in several businesses is several separate customers.
SELECT b.name AS business, count(*) AS customers, count(*) FILTER (WHERE c."optedOutAt" IS NOT NULL) AS opted_out
FROM "Customer" c JOIN "Business" b ON b.id = c."businessId" GROUP BY b.name ORDER BY b.name;

-- 2. Foreign keys that carry the business.
SELECT conrelid::regclass::text AS from_table, conname AS constraint_name
FROM pg_constraint WHERE contype = 'f' AND conname LIKE '%businessId\_%' AND cardinality(conkey) = 2 ORDER BY 1, 2;

-- 3. Row-level security: expected to be off for every table (see guide 17).
SELECT count(*) AS tables, count(*) FILTER (WHERE relrowsecurity) AS with_row_level_security
FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND relname <> '_prisma_migrations';

-- 4. Links between two businesses. Expected: zero.
SELECT (SELECT count(*) FROM "Offer" x JOIN "Opening" o ON o.id = x."openingId" WHERE o."businessId" <> x."businessId")
     + (SELECT count(*) FROM "Hold" h JOIN "Offer" x ON x.id = h."offerId" WHERE h."businessId" <> x."businessId")
     + (SELECT count(*) FROM "Appointment" a JOIN "Customer" c ON c.id = a."customerId" WHERE a."businessId" <> c."businessId") AS mixed_links;
