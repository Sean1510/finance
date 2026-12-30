DO $migration$
DECLARE
  has_gic boolean;
  has_certificate_number boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'FINANCE'
      AND table_name = 'DEPOSIT'
      AND column_name = 'GIC'
  ) INTO has_gic;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'FINANCE'
      AND table_name = 'DEPOSIT'
      AND column_name = 'CERTIFICATE NUMBER'
  ) INTO has_certificate_number;

  IF has_gic AND NOT has_certificate_number THEN
    ALTER TABLE "FINANCE"."DEPOSIT" RENAME COLUMN "GIC" TO "CERTIFICATE NUMBER";
  ELSIF NOT has_certificate_number THEN
    RAISE EXCEPTION 'Expected FINANCE.DEPOSIT.GIC or FINANCE.DEPOSIT.CERTIFICATE NUMBER';
  END IF;
END
$migration$;

ALTER TABLE "FINANCE"."DEPOSIT"
  ALTER COLUMN "INTEREST RATE" DROP NOT NULL,
  ALTER COLUMN "MATURITY DATE" DROP NOT NULL,
  ALTER COLUMN "PROJECTED MATURITY VALUE" DROP NOT NULL,
  ALTER COLUMN "CURRENT MATURITY INSTRUCTIONS" DROP NOT NULL,
  ALTER COLUMN "DEPOSITED TO BANK ACCOUNT" DROP NOT NULL;
