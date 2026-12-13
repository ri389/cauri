-- Split the single display name into first name(s) and last name.
ALTER TABLE "users" ADD COLUMN "first_name" TEXT;
ALTER TABLE "users" ADD COLUMN "last_name" TEXT;

-- Existing accounts: the first word becomes the first name, the rest the last name.
UPDATE "users"
SET "first_name" = split_part("display_name", ' ', 1),
    "last_name" = CASE
      WHEN position(' ' IN "display_name") > 0
        THEN substr("display_name", position(' ' IN "display_name") + 1)
      ELSE ''
    END;

ALTER TABLE "users" ALTER COLUMN "first_name" SET NOT NULL;
ALTER TABLE "users" ALTER COLUMN "last_name" SET NOT NULL;
