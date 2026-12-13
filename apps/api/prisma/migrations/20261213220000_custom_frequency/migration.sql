-- Any frequency: one round every N days, weeks or months.
CREATE TYPE "frequency_unit" AS ENUM ('DAY', 'WEEK', 'MONTH');

ALTER TABLE "tontines" ADD COLUMN "frequency_unit" "frequency_unit";
ALTER TABLE "tontines" ADD COLUMN "frequency_interval" INTEGER;

UPDATE "tontines"
SET "frequency_unit" = CASE "frequency" WHEN 'WEEKLY' THEN 'WEEK'::"frequency_unit" ELSE 'MONTH'::"frequency_unit" END,
    "frequency_interval" = 1;

ALTER TABLE "tontines" ALTER COLUMN "frequency_unit" SET NOT NULL;
ALTER TABLE "tontines" ALTER COLUMN "frequency_interval" SET NOT NULL;
ALTER TABLE "tontines"
  ADD CONSTRAINT "tontines_frequency_interval_check" CHECK ("frequency_interval" BETWEEN 1 AND 31);

ALTER TABLE "tontines" DROP COLUMN "frequency";
DROP TYPE "frequency";
