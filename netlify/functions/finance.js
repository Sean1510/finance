const { createHash } = require("node:crypto");
const { neon } = require("@neondatabase/serverless");
const { getAuthConfig, isAuthenticated } = require("./auth-utils");

const LOCK_NAMESPACE = 73104;
const ACCOUNT_LOCK_NAMESPACE = 73105;
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const CIBC_DEPOSIT_INSTRUCTION = "Deposit both Principal and Interest into my CIBC account";
const DEPOSIT_INSTRUCTIONS = [
  "Renew both Principal and Interest",
  CIBC_DEPOSIT_INSTRUCTION,
];

function respond(statusCode, body) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  };
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validAmount(value, { allowZero = false } = {}) {
  if (typeof value !== "string" || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) {
    return false;
  }

  const amount = Number(value);
  return Number.isFinite(amount) && (allowZero ? amount >= 0 : amount > 0);
}

function validBalance(value) {
  return typeof value === "string" &&
    /^-?\d{1,10}(?:\.\d{1,2})?$/.test(value) &&
    Number.isFinite(Number(value));
}

function validPositiveId(value) {
  return (typeof value === "number" && Number.isSafeInteger(value) && value > 0) ||
    (typeof value === "string" && /^\d+$/.test(value) &&
      Number.isSafeInteger(Number(value)) && Number(value) > 0);
}

function isTransactionAccountType(value) {
  return /\bchequing\b|\bchecking\b|\bsavings?\b|\bcredit card\b/i.test(String(value || ""));
}

function sqlStateSuffix(error) {
  return typeof error?.code === "string" && /^\d{5}$/.test(error.code)
    ? ` (SQLSTATE ${error.code})`
    : "";
}

function accountSaveError(error) {
  if (error?.code === "42703") {
    return "The FINANCE.ACCOUNT table is missing account-detail columns. Run db/migrations/001_add_account_details.sql in the Neon SQL Editor, then try again.";
  }
  if (error?.code === "42P01") {
    return "The FINANCE.ACCOUNT table was not found. Check that DATABASE_URL points to the Neon database and branch containing the FINANCE schema.";
  }
  if (error?.code === "23502") {
    const column = error.column ||
      (typeof error.message === "string"
        ? error.message.match(/null value in column "([^"]+)"/)?.[1]
        : undefined);
    return column
      ? `The database requires a value for "${column}". Check the ACCOUNT table's NOT NULL columns and try again.`
      : "The database rejected this account because a required value was empty. Check the ACCOUNT table's NOT NULL columns.";
  }
  if (error?.code === "42501") {
    return "The database role in DATABASE_URL needs permission to insert rows into FINANCE.ACCOUNT.";
  }
  const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
    ? ` (SQLSTATE ${error.code})`
    : "";
  return `The account could not be saved${sqlState}. Check that DATABASE_URL points to the expected Neon database and that FINANCE.ACCOUNT matches the account-details migration.`;
}

function getDatabase() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured");
  }
  return neon(process.env.DATABASE_URL);
}

async function listFinance(sql) {
  const [accounts, deposits, withdrawals, transactions, transactionLinks] = await Promise.all([
    sql`
      SELECT
        id,
        "INSTITUTION NUMBER",
        "BANK NAME",
        "ACCOUNT HOLDER",
        "JOINT ACCOUNT",
        "INITIAL BALANCE",
        "TRANSIT NUMBER",
        "ACCOUNT NUMBER",
        "TYPE"
      FROM "FINANCE"."ACCOUNT"
      ORDER BY id
    `,
    sql`
      SELECT
        d.*,
        a."INSTITUTION NUMBER" AS institution_number,
        a."BANK NAME" AS bank_name,
        a."ACCOUNT HOLDER" AS account_holder,
        a."ACCOUNT NUMBER" AS account_number,
        a."TYPE" AS account_type,
        EXISTS (
          SELECT 1
          FROM "FINANCE"."WITHDRAWL" AS w
          WHERE w."GIC" = d.id
            AND NOT w."PARTIAL REDEEM INDICATOR"
        ) AS has_withdrawal,
        EXISTS (
          SELECT 1
          FROM "FINANCE"."WITHDRAWL" AS w
          WHERE w."GIC" = d.id
            AND w."PARTIAL REDEEM INDICATOR"
        ) AS has_partial_withdrawal,
        EXISTS (
          SELECT 1
          FROM "FINANCE"."WITHDRAWL" AS w
          WHERE w."GIC" = d.id
            AND NOT w."PARTIAL REDEEM INDICATOR"
            AND w."WITHDRAWAL PLAN" = 'Automatic renewal'
        ) AS has_automatic_renewal
      FROM "FINANCE"."DEPOSIT" AS d
      LEFT JOIN "FINANCE"."ACCOUNT" AS a ON a.id = d."ACCOUNT ID"
      ORDER BY d."MATURITY DATE" ASC NULLS LAST, d.id DESC
    `,
    sql`
      SELECT
        w.id,
        w."GIC",
        w."DESTINATION ACCOUNT ID",
        w."TRANSACTION DATE",
        w."PARTIAL REDEEM INDICATOR",
        w."PRINCIPAL WITHDRAWN",
        w."TOTAL WITHDRAWN",
        w."WITHDRAWAL PLAN",
        d."CERTIFICATE NUMBER" AS certificate_number,
        d."GIC TYPE" AS certificate_type,
        a."INSTITUTION NUMBER" AS institution_number,
        a."BANK NAME" AS bank_name,
        a."ACCOUNT HOLDER" AS account_holder,
        a."ACCOUNT NUMBER" AS account_number
      FROM "FINANCE"."WITHDRAWL" AS w
      LEFT JOIN "FINANCE"."DEPOSIT" AS d ON d.id = w."GIC"
      LEFT JOIN "FINANCE"."ACCOUNT" AS a ON a.id = d."ACCOUNT ID"
      ORDER BY w."TRANSACTION DATE" DESC, w.id DESC
    `,
    sql`
      SELECT
        t.id,
        t."ACCOUNT ID",
        t."TRANSACTION DATE",
        t."AMOUNT",
        t."DIRECTION",
        t."CATEGORY",
        t."DESCRIPTION",
        t."SOURCE",
        t."SOURCE ID",
        t."IMPORT ID",
        EXISTS (
          SELECT 1
          FROM "FINANCE"."RECEIPTS" AS receipt
          WHERE receipt."TRANSACTION ID" = t.id
        ) AS receipt_matched,
        a."BANK NAME" AS bank_name,
        a."ACCOUNT HOLDER" AS account_holder,
        a."ACCOUNT NUMBER" AS account_number,
        a."TYPE" AS account_type
      FROM "FINANCE"."TRANSACTIONS" AS t
      JOIN "FINANCE"."ACCOUNT" AS a ON a.id = t."ACCOUNT ID"
      ORDER BY t."TRANSACTION DATE" DESC, t.id DESC
    `,
    sql`
      SELECT
        link."TRANSACTION ID",
        link."DEPOSIT ID",
        link."WITHDRAWL ID",
        linked_deposit."CERTIFICATE NUMBER" AS certificate_number,
        linked_deposit."GIC TYPE" AS certificate_type,
        withdrawal."GIC" AS withdrawal_deposit_id
      FROM "FINANCE"."TRANSACTION LINKS" AS link
      LEFT JOIN "FINANCE"."WITHDRAWL" AS withdrawal ON withdrawal.id = link."WITHDRAWL ID"
      LEFT JOIN "FINANCE"."DEPOSIT" AS linked_deposit
        ON linked_deposit.id = COALESCE(link."DEPOSIT ID", withdrawal."GIC")
      ORDER BY link."TRANSACTION ID", link.id
    `,
  ]);

  return { accounts, deposits, withdrawals, transactions, transactionLinks };
}

function importKey(parts) {
  return createHash("sha256").update(parts.join("\u001f")).digest("hex");
}

async function importTransactions(sql, body) {
  const accountId = Number(body.accountId);
  const fileName = typeof body.fileName === "string"
    ? body.fileName.trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255)
    : "";
  const rows = body.rows;
  if (!Number.isSafeInteger(accountId) || accountId < 1) {
    return respond(400, { error: "Choose the account this CSV belongs to." });
  }
  if (!fileName) {
    return respond(400, { error: "Choose a valid CSV file name." });
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 2000) {
    return respond(400, { error: "Import between 1 and 2,000 transaction rows at a time." });
  }

  const occurrences = new Map();
  const normalizedRows = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        !validDate(row.transactionDate) ||
        !validAmount(row.amount) ||
        !["Income", "Outcome"].includes(row.direction) ||
        typeof row.description !== "string" ||
        row.description.trim().length > 500 ||
        (row.category !== undefined &&
          (typeof row.category !== "string" || row.category.trim().length > 100)) ||
        (row.sourceId !== undefined && row.sourceId !== null &&
          (typeof row.sourceId !== "string" || row.sourceId.trim().length > 200))) {
      return respond(400, { error: "A CSV row has an invalid date, amount, direction, description, category, or source ID." });
    }

    const description = row.description.trim();
    const amount = Number(row.amount).toFixed(2);
    const direction = row.direction;
    const sourceId = typeof row.sourceId === "string" ? row.sourceId.trim() : "";
    const normalizedCategory = row.category?.trim() || "Uncategorized";
    const fallbackParts = [
      row.transactionDate,
      amount,
      direction,
      description.replace(/\s+/g, " ").toLowerCase(),
    ];
    const fallback = fallbackParts.join("\u001f");
    const occurrence = occurrences.get(fallback) || 0;
    occurrences.set(fallback, occurrence + 1);
    normalizedRows.push({
      transactionDate: row.transactionDate,
      amount,
      direction,
      category: normalizedCategory,
      description,
      sourceId: sourceId || null,
      importKey: importKey(sourceId ? ["id", sourceId] : [...fallbackParts, String(occurrence)]),
    });
  }

  let accounts;
  try {
    accounts = await sql`
      SELECT id, "TYPE"
      FROM "FINANCE"."ACCOUNT"
      WHERE id = ${accountId}
    `;
  } catch (error) {
    console.error("Could not validate transaction import account", error);
    return respond(500, {
      error: `The selected account could not be verified${sqlStateSuffix(error)}. Check the database connection and permissions.`,
    });
  }
  if (!accounts[0]) {
    return respond(404, { error: `Account ID ${accountId} was not found. Refresh the dashboard and select the account again.` });
  }
  if (!isTransactionAccountType(accounts[0].TYPE)) {
    const type = typeof accounts[0].TYPE === "string" ? accounts[0].TYPE : "unknown";
    return respond(409, {
      error: `Account ID ${accountId} has type "${type}", which is not eligible for transaction imports. Choose chequing, savings, or credit card.`,
    });
  }

  try {
    const sequenceRows = await sql`
      SELECT nextval(pg_get_serial_sequence('"FINANCE"."TRANSACTION IMPORTS"', 'id')) AS id
    `;
    if (!sequenceRows[0] || !validPositiveId(sequenceRows[0].id)) {
      throw new Error("Could not allocate a transaction import ID.");
    }
    const importId = sequenceRows[0].id;

    const [lockedAccounts, , , , result] = await sql.transaction([
      sql`
        SELECT id, "TYPE"
        FROM "FINANCE"."ACCOUNT"
        WHERE id = ${accountId}
        FOR UPDATE
      `,
      sql`
        INSERT INTO "FINANCE"."TRANSACTION IMPORTS" (
          id,
          "ACCOUNT ID",
          "FILE NAME",
          "ROWS RECEIVED"
        )
        SELECT
          ${importId},
          account.id,
          ${fileName},
          ${normalizedRows.length}
        FROM "FINANCE"."ACCOUNT" AS account
        WHERE account.id = ${accountId}
          AND (
            LOWER(BTRIM(account."TYPE")) LIKE '%chequing%'
            OR LOWER(BTRIM(account."TYPE")) LIKE '%checking%'
            OR LOWER(BTRIM(account."TYPE")) LIKE '%saving%'
            OR LOWER(BTRIM(account."TYPE")) LIKE '%credit card%'
          )
        RETURNING id
      `,
      sql`
        WITH incoming AS MATERIALIZED (
          SELECT *
          FROM jsonb_to_recordset(${JSON.stringify(normalizedRows)}::jsonb) AS row_data(
            "transactionDate" date,
            amount numeric,
            direction text,
            category text,
            description text,
            "sourceId" text,
            "importKey" text
          )
        )
        INSERT INTO "FINANCE"."TRANSACTIONS" (
          "ACCOUNT ID",
          "TRANSACTION DATE",
          "AMOUNT",
          "DIRECTION",
          "CATEGORY",
          "DESCRIPTION",
          "SOURCE",
          "SOURCE ID",
          "IMPORT KEY",
          "IMPORT ID"
        )
        SELECT
          batch."ACCOUNT ID",
          incoming."transactionDate",
          incoming.amount,
          incoming.direction,
          incoming.category,
          incoming.description,
          'CSV',
          incoming."sourceId",
          incoming."importKey",
          batch.id
        FROM "FINANCE"."TRANSACTION IMPORTS" AS batch
        CROSS JOIN incoming
        WHERE batch.id = ${importId}
        ON CONFLICT ("ACCOUNT ID", "IMPORT KEY")
          WHERE "IMPORT KEY" IS NOT NULL
          DO NOTHING
      `,
      sql`
        UPDATE "FINANCE"."TRANSACTION IMPORTS" AS batch
        SET
          "ROWS INSERTED" = (
            SELECT COUNT(*)
            FROM "FINANCE"."TRANSACTIONS"
            WHERE "IMPORT ID" = batch.id
          ),
          "ROWS DUPLICATE" = batch."ROWS RECEIVED" - (
            SELECT COUNT(*)
            FROM "FINANCE"."TRANSACTIONS"
            WHERE "IMPORT ID" = batch.id
          )
        WHERE batch.id = ${importId}
        RETURNING batch.id
      `,
      sql`
        SELECT
          id AS "importId",
          "ROWS INSERTED" AS "insertedRows",
          "ROWS DUPLICATE" AS "duplicateRows"
        FROM "FINANCE"."TRANSACTION IMPORTS"
        WHERE id = ${importId}
      `,
    ]);

    if (!lockedAccounts[0]) {
      return respond(404, { error: `Account ID ${accountId} was not found. Refresh the dashboard and select the account again.` });
    }
    if (!isTransactionAccountType(lockedAccounts[0].TYPE)) {
      const type = typeof lockedAccounts[0].TYPE === "string" ? lockedAccounts[0].TYPE : "unknown";
      return respond(409, {
        error: `Account ID ${accountId} has type "${type}", which is not eligible for transaction imports. Choose chequing, savings, or credit card.`,
      });
    }
    if (!result[0]) {
      return respond(409, {
        error: `The import batch for account ID ${accountId} could not be created. No transactions were imported.`,
      });
    }
    return respond(201, result[0]);
  } catch (error) {
    console.error("Could not import transactions", error);
    const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
      ? ` (SQLSTATE ${error.code})`
      : "";
    return respond(500, {
      error: `The transaction import could not be saved${sqlState}. Run db/migrations/005_transactions_receipts_expenses.sql and check the database permissions.`,
    });
  }
}

async function updateTransactionCategories(sql, body) {
  const ids = body.transactionIds;
  const category = typeof body.category === "string" ? body.category.trim() : "";
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 2000 ||
      ids.some((id) => !validPositiveId(id)) ||
      new Set(ids.map(Number)).size !== ids.length) {
    return respond(400, { error: "Select between 1 and 2,000 unique transactions." });
  }
  if (!category || category.length > 100) {
    return respond(400, { error: "Choose a transaction category up to 100 characters." });
  }

  const normalizedIds = ids.map(Number);
  const result = await sql`
    WITH requested AS MATERIALIZED (
      SELECT value::integer AS id
      FROM jsonb_array_elements_text(${JSON.stringify(normalizedIds)}::jsonb)
    ),
    eligible AS MATERIALIZED (
      SELECT tx.id
      FROM "FINANCE"."TRANSACTIONS" AS tx
      JOIN requested ON requested.id = tx.id
    ),
    updated AS (
      UPDATE "FINANCE"."TRANSACTIONS" AS tx
      SET "CATEGORY" = ${category}
      WHERE tx.id IN (SELECT id FROM eligible)
        AND (SELECT COUNT(*) FROM eligible) = ${normalizedIds.length}
      RETURNING tx.id
    )
    SELECT (SELECT COUNT(*) FROM updated)::integer AS "updatedCount"
  `;
  const updatedCount = Number(result[0]?.updatedCount || 0);
  if (updatedCount !== normalizedIds.length) {
    return respond(404, { error: "Some selected transactions no longer exist. Refresh and try again." });
  }
  return respond(200, { updatedCount, category });
}

async function saveTransactionLinks(sql, body) {
  if (!validPositiveId(body.transactionId)) {
    return respond(400, { error: "Choose a valid transaction." });
  }
  const transactionId = Number(body.transactionId);
  const depositIds = body.depositIds;
  const withdrawalIds = body.withdrawalIds;
  if (!Array.isArray(depositIds) || !Array.isArray(withdrawalIds) ||
      depositIds.length > 1 || withdrawalIds.length > 50 ||
      depositIds.some((id) => !validPositiveId(id)) ||
      withdrawalIds.some((id) => !validPositiveId(id)) ||
      new Set(depositIds.map(Number)).size !== depositIds.length ||
      new Set(withdrawalIds.map(Number)).size !== withdrawalIds.length ||
      (depositIds.length > 0 && withdrawalIds.length > 0)) {
    return respond(400, { error: "Choose one deposit or up to 50 withdrawals to match." });
  }

  const normalizedDepositIds = depositIds.map(Number);
  const normalizedWithdrawalIds = withdrawalIds.map(Number);
  const transactionRows = await sql`
    SELECT id, "ACCOUNT ID", "DIRECTION"
    FROM "FINANCE"."TRANSACTIONS"
    WHERE id = ${transactionId}
  `;
  const transaction = transactionRows[0];
  if (!transaction) return respond(404, { error: "Transaction not found." });

  if (normalizedDepositIds.length || normalizedWithdrawalIds.length) {
    const expectedDirection = normalizedDepositIds.length ? "Outcome" : "Income";
    if (transaction.DIRECTION !== expectedDirection) {
      return respond(409, {
        error: normalizedDepositIds.length
          ? "Only an Outcome transaction can be matched to a deposit."
          : "Only an Income transaction can be matched to withdrawals.",
      });
    }

    const receiptRows = await sql`
      SELECT id
      FROM "FINANCE"."RECEIPTS"
      WHERE "TRANSACTION ID" = ${transactionId}
    `;
    if (receiptRows[0]) {
      return respond(409, { error: "This transaction is already matched to a receipt." });
    }

    const recordRows = normalizedDepositIds.length
      ? await sql`
        SELECT
          id,
          "ACCOUNT ID" AS source_account_id,
          "CERTIFICATE NUMBER" AS certificate_number
        FROM "FINANCE"."DEPOSIT"
        WHERE id IN (
          SELECT value::integer
          FROM jsonb_array_elements_text(${JSON.stringify(normalizedDepositIds)}::jsonb)
        )
      `
      : await sql`
        SELECT
          withdrawal.id,
          deposit."ACCOUNT ID" AS source_account_id,
          deposit."CERTIFICATE NUMBER" AS certificate_number
        FROM "FINANCE"."WITHDRAWL" AS withdrawal
        JOIN "FINANCE"."DEPOSIT" AS deposit ON deposit.id = withdrawal."GIC"
        WHERE withdrawal.id IN (
          SELECT value::integer
          FROM jsonb_array_elements_text(${JSON.stringify(normalizedWithdrawalIds)}::jsonb)
        )
      `;
    const expectedCount = normalizedDepositIds.length || normalizedWithdrawalIds.length;
    if (recordRows.length !== expectedCount) {
      return respond(404, { error: "Some selected deposits or withdrawals no longer exist. Refresh and try again." });
    }
    if (normalizedWithdrawalIds.length &&
        (new Set(recordRows.map((row) => String(row.source_account_id))).size !== 1 ||
         new Set(recordRows.map((row) => String(row.certificate_number || ""))).size !== recordRows.length)) {
      return respond(409, {
        error: "A combined transaction can only match withdrawals from the same account with different certificate numbers.",
      });
    }

    const linkedElsewhere = await sql`
      WITH requested_deposits AS MATERIALIZED (
        SELECT value::integer AS id
        FROM jsonb_array_elements_text(${JSON.stringify(normalizedDepositIds)}::jsonb)
      ),
      requested_withdrawals AS MATERIALIZED (
        SELECT value::integer AS id
        FROM jsonb_array_elements_text(${JSON.stringify(normalizedWithdrawalIds)}::jsonb)
      )
      SELECT id
      FROM "FINANCE"."TRANSACTION LINKS"
      WHERE "TRANSACTION ID" <> ${transactionId}
        AND (
          "DEPOSIT ID" IN (SELECT id FROM requested_deposits)
          OR "WITHDRAWL ID" IN (SELECT id FROM requested_withdrawals)
        )
      LIMIT 1
    `;
    if (linkedElsewhere[0]) {
      return respond(409, { error: "A selected deposit or withdrawal is already matched to another transaction." });
    }
  }

  const links = normalizedDepositIds.length
    ? normalizedDepositIds.map((id) => ({ "DEPOSIT ID": id, "WITHDRAWL ID": null }))
    : normalizedWithdrawalIds.map((id) => ({ "DEPOSIT ID": null, "WITHDRAWL ID": id }));
  try {
    await sql.transaction([
      sql`
        DELETE FROM "FINANCE"."TRANSACTION LINKS"
        WHERE "TRANSACTION ID" = ${transactionId}
      `,
      ...(links.length ? [sql`
        INSERT INTO "FINANCE"."TRANSACTION LINKS" (
          "TRANSACTION ID",
          "DEPOSIT ID",
          "WITHDRAWL ID"
        )
        SELECT
          ${transactionId},
          requested."DEPOSIT ID",
          requested."WITHDRAWL ID"
        FROM jsonb_to_recordset(${JSON.stringify(links)}::jsonb) AS requested(
          "DEPOSIT ID" integer,
          "WITHDRAWL ID" integer
        )
      `] : []),
    ]);
  } catch (error) {
    if (error?.code === "23505") {
      return respond(409, { error: "A selected deposit or withdrawal was matched elsewhere. Refresh and try again." });
    }
    throw error;
  }

  return respond(200, { transactionId, linkedCount: links.length });
}

async function createAccount(sql, body) {
  const fields = [
    ["institutionNumber", "institutionNumber", 20],
    ["transitNumber", "transitNumber", 20],
    ["accountNumber", "accountNumber", 50],
    ["type", "type", 50],
    ["accountHolder", "accountHolder", 120],
    ["bankName", "bankName", 120],
  ];
  const values = {};
  for (const [key, label, maxLength] of fields) {
    const value = body[key] === undefined || body[key] === null ? "" : body[key];
    if (typeof value !== "string" || value.trim().length > maxLength) {
      return respond(400, { error: `Enter a valid ${label} (up to ${maxLength} characters).` });
    }
    const trimmedValue = value.trim();
    if (key !== "transitNumber" && !trimmedValue) {
      return respond(400, { error: `${label} is required.` });
    }
    values[key] = trimmedValue || null;
  }

  if (typeof body.jointAccount !== "boolean") {
    return respond(400, { error: "Choose whether this is a joint account." });
  }
  if (!validBalance(body.initialBalance)) {
    return respond(400, { error: "Enter an initial balance with up to two decimal places." });
  }
  values.initialBalance = body.initialBalance;
  if (body.jointAccount &&
      (typeof body.otherAccountHolder !== "string" ||
       !body.otherAccountHolder.trim() ||
       body.otherAccountHolder.trim().length > 120)) {
    return respond(400, { error: "Enter the other account holder's name." });
  }

  try {
    const [, accounts] = await sql.transaction([
      sql`
        SELECT pg_advisory_xact_lock(
          ${ACCOUNT_LOCK_NAMESPACE},
          hashtext(
            LOWER(BTRIM(${values.bankName})) || ':' ||
            LOWER(BTRIM(${values.accountNumber}))
          )
        )
      `,
      sql`
      WITH holders(name) AS (
        SELECT ${values.accountHolder}::text
        UNION ALL
        SELECT ${body.otherAccountHolder?.trim() || ""}::text
        WHERE ${body.jointAccount}::boolean
      )
      INSERT INTO "FINANCE"."ACCOUNT" (
        "INSTITUTION NUMBER",
        "TRANSIT NUMBER",
        "ACCOUNT NUMBER",
        "TYPE",
        "ACCOUNT HOLDER",
        "BANK NAME",
        "JOINT ACCOUNT",
        "INITIAL BALANCE"
      )
      SELECT
        ${values.institutionNumber},
        ${values.transitNumber},
        ${values.accountNumber},
        ${values.type},
        holders.name,
        ${values.bankName},
        ${body.jointAccount},
        ${values.initialBalance}::numeric
      FROM holders
      WHERE NOT EXISTS (
        SELECT 1
        FROM "FINANCE"."ACCOUNT" AS existing
        WHERE LOWER(BTRIM(existing."BANK NAME")) = LOWER(BTRIM(${values.bankName}))
          AND LOWER(BTRIM(existing."ACCOUNT NUMBER"::text)) =
              LOWER(BTRIM(${values.accountNumber}))
      )
      RETURNING
        id,
        "INSTITUTION NUMBER",
        "TRANSIT NUMBER",
        "ACCOUNT NUMBER",
        "TYPE",
        "ACCOUNT HOLDER",
        "BANK NAME",
        "JOINT ACCOUNT",
        "INITIAL BALANCE"
      `,
    ]);
    if (!accounts.length) {
      return respond(409, {
        error: "An account with this bank and account number already exists.",
      });
    }
    return respond(201, { accounts });
  } catch (error) {
    console.error("Could not create account", error);
    return respond(500, { error: accountSaveError(error) });
  }
}

async function createDeposit(sql, body) {
  const certificate = body.certificateNumber;
  const certificateType = body.gicType;
  const paymentFrequency = body.paymentFrequency;
  const interestRate = body.interestRate === "" || body.interestRate === undefined ||
    body.interestRate === null ? null : body.interestRate;
  const maturityDate = body.maturityDate === "" || body.maturityDate === undefined ||
    body.maturityDate === null ? null : body.maturityDate;
  const principal = body.principalValue;
  const projected = body.projectedMaturityValue === "" ||
    body.projectedMaturityValue === undefined || body.projectedMaturityValue === null
    ? null
    : body.projectedMaturityValue;
  const redeemable = body.redeemable;
  const accountId = Number(body.accountId);
  const fundingInput = body.fundingAccountId;
  const fundingAccountId = Number(fundingInput);
  const maturityInstructions = body.currentMaturityInstructions || null;
  const issueDate = body.issueDate;
  const destinationInput = body.depositedToBankAccount;

  if (typeof certificate !== "string" || !certificate.trim() || certificate.trim().length > 100) {
    return respond(400, { error: "Enter a certificate number (up to 100 characters)." });
  }
  if (typeof certificateType !== "string" || !certificateType.trim() || certificateType.trim().length > 150) {
    return respond(400, { error: "Enter a deposit type (up to 150 characters)." });
  }
  if (typeof paymentFrequency !== "string" || !paymentFrequency.trim() || paymentFrequency.trim().length > 50) {
    return respond(400, { error: "Enter a payment frequency (up to 50 characters)." });
  }
  if (interestRate !== null &&
      (!validAmount(interestRate, { allowZero: true }) || Number(interestRate) > 100)) {
    return respond(400, { error: "Enter an interest rate from 0 to 100, with up to two decimal places." });
  }
  if (!validDate(issueDate) || (maturityDate !== null && !validDate(maturityDate))) {
    return respond(400, { error: "Enter valid issue and maturity dates." });
  }
  if (maturityDate !== null && maturityDate <= issueDate) {
    return respond(400, { error: "The maturity date must be after the issue date." });
  }
  if (!validAmount(principal) ||
      (projected !== null && !validAmount(projected, { allowZero: true }))) {
    return respond(400, { error: "Enter a positive principal and, when provided, a non-negative projected maturity value, each with up to two decimal places." });
  }
  if (typeof redeemable !== "boolean") {
    return respond(400, { error: "Choose whether this deposit is redeemable." });
  }
  if (!Number.isSafeInteger(accountId) || accountId < 1) {
    return respond(400, { error: "Choose an account from ACCOUNT." });
  }
  if (!Number.isSafeInteger(fundingAccountId) || fundingAccountId < 1) {
    return respond(400, { error: "Choose a chequing or savings account to fund this deposit." });
  }
  if (maturityInstructions !== null && !DEPOSIT_INSTRUCTIONS.includes(maturityInstructions)) {
    return respond(400, { error: "Choose a valid current maturity instruction." });
  }

  const needsDestination = maturityInstructions === CIBC_DEPOSIT_INSTRUCTION;
  const destinationAccountId = destinationInput === undefined ||
    destinationInput === null || destinationInput === ""
    ? null
    : Number(destinationInput);
  if (needsDestination &&
      (!Number.isSafeInteger(destinationAccountId) || destinationAccountId < 1)) {
    return respond(400, { error: "Choose a same-holder chequing or savings account for the maturity proceeds." });
  }
  if (!needsDestination && destinationAccountId !== null) {
    return respond(400, { error: "A deposited-to account can only be set for the CIBC deposit instruction." });
  }

  try {
    const result = await sql`
      WITH deposit_account AS MATERIALIZED (
        SELECT
          id,
          "ACCOUNT HOLDER",
          "BANK NAME",
          "TYPE",
          LOWER(BTRIM("TYPE")) ~ '^security/stock([[:space:]]*-[[:space:]]*|$)' AS is_security
        FROM "FINANCE"."ACCOUNT"
        WHERE id = ${accountId}
      ),
      funding_account AS MATERIALIZED (
        SELECT funding.id
        FROM deposit_account
        JOIN "FINANCE"."ACCOUNT" AS funding
          ON funding.id = ${fundingAccountId}
        WHERE LOWER(BTRIM(funding."ACCOUNT HOLDER")) =
                LOWER(BTRIM(deposit_account."ACCOUNT HOLDER"))
          AND LOWER(BTRIM(funding."BANK NAME")) =
                LOWER(BTRIM(deposit_account."BANK NAME"))
          AND (
            LOWER(BTRIM(funding."TYPE")) LIKE '%chequing%'
            OR LOWER(BTRIM(funding."TYPE")) LIKE '%checking%'
            OR LOWER(BTRIM(funding."TYPE")) LIKE '%saving%'
          )
      ),
      destination_account AS MATERIALIZED (
        SELECT destination.id
        FROM deposit_account
        JOIN "FINANCE"."ACCOUNT" AS destination
          ON destination.id = ${destinationAccountId}::integer
        WHERE LOWER(BTRIM(destination."ACCOUNT HOLDER")) =
                LOWER(BTRIM(deposit_account."ACCOUNT HOLDER"))
          AND LOWER(BTRIM(destination."BANK NAME")) =
                LOWER(BTRIM(deposit_account."BANK NAME"))
          AND (
            LOWER(BTRIM(destination."TYPE")) LIKE '%chequing%'
            OR LOWER(BTRIM(destination."TYPE")) LIKE '%checking%'
            OR LOWER(BTRIM(destination."TYPE")) LIKE '%saving%'
          )
      ),
      created AS (
        INSERT INTO "FINANCE"."DEPOSIT" (
          "CERTIFICATE NUMBER",
          "GIC TYPE",
          "PAYMENT FREQUENCY",
          "INTEREST RATE",
          "MATURITY DATE",
          "PRINCIPAL VALUE",
          "PROJECTED MATURITY VALUE",
          "REDEEMABLE",
          "ACCOUNT ID",
          "FUNDING ACCOUNT ID",
          "CURRENT MATURITY INSTRUCTIONS",
          "DEPOSITED TO BANK ACCOUNT",
          "ISSUE DATE"
        )
        SELECT
          ${certificate.trim()},
          ${certificateType.trim()},
          ${paymentFrequency.trim()},
          ${interestRate}::numeric,
          ${maturityDate}::date,
          ${principal}::numeric,
          ${projected}::numeric,
          ${redeemable}::boolean,
          deposit_account.id,
          funding_account.id,
          ${maturityInstructions},
          CASE WHEN ${needsDestination}::boolean THEN destination_account.id ELSE NULL END,
          ${issueDate}::date
        FROM deposit_account
        CROSS JOIN funding_account
        LEFT JOIN destination_account ON true
        WHERE (
          (
            deposit_account.is_security
            AND ${maturityInstructions}::text IS NULL
            AND ${destinationInput ?? null}::text IS NULL
          )
          OR (
            NOT deposit_account.is_security
            AND ${interestRate}::numeric IS NOT NULL
            AND ${maturityDate}::date IS NOT NULL
            AND ${projected}::numeric IS NOT NULL
            AND (
              ${maturityInstructions}::text = ${DEPOSIT_INSTRUCTIONS[0]}
              OR ${maturityInstructions}::text = ${DEPOSIT_INSTRUCTIONS[1]}
            )
            AND ${maturityDate}::date > ${issueDate}::date
            AND (NOT ${needsDestination}::boolean OR destination_account.id IS NOT NULL)
          )
        )
        RETURNING id
      ),
      SELECT created.id AS "depositId"
      FROM created
    `;

    if (!result[0]) {
      return respond(409, {
        error: "The selected account, funding account, required maturity details, or payout account could not be validated. Security/Stock accounts may omit maturity-only details; other accounts need them.",
      });
    }

    return respond(201, { depositId: result[0].depositId });
  } catch (error) {
    console.error("Could not create deposit", error);
    const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
      ? ` (SQLSTATE ${error.code})`
      : "";
    return respond(500, {
      error: `The deposit could not be saved${sqlState}. Run db/migrations/004_deposit_certificate_and_securities.sql and db/migrations/006_transaction_links.sql, then check the FINANCE.DEPOSIT columns and database permissions.`,
    });
  }
}

async function renewDeposit(sql, body) {
  const id = Number(body.id);
  const rate = body.interestRate;
  const maturityDate = body.maturityDate;
  const principal = body.principalValue;
  const projected = body.projectedMaturityValue;
  const certificate = body.certificateNumber;

  if (!Number.isSafeInteger(id) || id < 1) {
    return respond(400, { error: "Choose a valid deposit." });
  }
  if (!validAmount(rate, { allowZero: true }) || Number(rate) > 100) {
    return respond(400, { error: "Enter an interest rate from 0 to 100, with up to two decimal places." });
  }
  if (!validDate(maturityDate)) {
    return respond(400, { error: "Enter a valid maturity date." });
  }
  if (!validAmount(principal) || !validAmount(projected, { allowZero: true })) {
    return respond(400, { error: "Enter a positive principal and a non-negative projected maturity value, each with up to two decimal places." });
  }
  if (certificate !== undefined && certificate !== null &&
      (typeof certificate !== "string" || certificate.length > 100)) {
    return respond(400, { error: "The certificate number must be 100 characters or fewer." });
  }

  try {
    const [, renewalResult] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE}, ${id})`,
      sql`
        WITH source AS MATERIALIZED (
          SELECT d.*
          FROM "FINANCE"."DEPOSIT" AS d
          WHERE d.id = ${id}
            AND d."MATURITY DATE" IS NOT NULL
            AND d."MATURITY DATE" < ${maturityDate}::date
            AND NOT EXISTS (
              SELECT 1
              FROM "FINANCE"."WITHDRAWL" AS w
              WHERE w."GIC" = d.id
            )
        ),
        new_deposit AS (
          INSERT INTO "FINANCE"."DEPOSIT" (
            "CERTIFICATE NUMBER",
            "GIC TYPE",
            "PAYMENT FREQUENCY",
            "INTEREST RATE",
            "MATURITY DATE",
            "PRINCIPAL VALUE",
            "PROJECTED MATURITY VALUE",
            "REDEEMABLE",
            "ACCOUNT ID",
            "CURRENT MATURITY INSTRUCTIONS",
            "DEPOSITED TO BANK ACCOUNT",
            "ISSUE DATE"
          )
          SELECT
            COALESCE(NULLIF(${certificate ?? ""}, ''), source."CERTIFICATE NUMBER"),
            source."GIC TYPE",
            source."PAYMENT FREQUENCY",
            ${rate}::numeric,
            ${maturityDate}::date,
            ${principal}::numeric,
            ${projected}::numeric,
            source."REDEEMABLE",
            source."ACCOUNT ID",
            source."CURRENT MATURITY INSTRUCTIONS",
            source."DEPOSITED TO BANK ACCOUNT",
            source."MATURITY DATE"
          FROM source
          RETURNING id, "PRINCIPAL VALUE"
        ),
        new_withdrawal AS (
          INSERT INTO "FINANCE"."WITHDRAWL" (
            "GIC",
            "TRANSACTION DATE",
            "PARTIAL REDEEM INDICATOR",
            "PRINCIPAL WITHDRAWN",
            "TOTAL WITHDRAWN",
            "WITHDRAWAL PLAN"
          )
          SELECT
            source.id,
            source."MATURITY DATE",
            false,
            source."PRINCIPAL VALUE",
            new_deposit."PRINCIPAL VALUE",
            'Automatic renewal'
          FROM source
          CROSS JOIN new_deposit
          RETURNING id
        )
        SELECT new_deposit.id AS "newDepositId",
               new_withdrawal.id AS "withdrawalId"
        FROM new_deposit
        CROSS JOIN new_withdrawal
      `,
    ]);

    const created = renewalResult[0];
    if (!created) {
      return respond(409, {
        error: "This deposit is unavailable for renewal. It may already have a withdrawal or may not have a maturity date.",
      });
    }

    return respond(201, {
      depositId: created.newDepositId,
      withdrawalId: created.withdrawalId,
    });
  } catch (error) {
    console.error("Could not renew deposit", error);
    return respond(500, { error: "The renewal could not be completed. Please try again." });
  }
}

async function withdrawDeposit(sql, body) {
  const id = Number(body.id);
  const withdrawalType = body.withdrawalType;
  const isPartial = withdrawalType === "partial";
  const principal = body.principalWithdrawn;
  const total = body.totalWithdrawn;
  const transactionDate = body.transactionDate;
  const plan = body.withdrawalPlan;
  const destinationAccountId = Number(body.destinationAccountId);

  if (!Number.isSafeInteger(id) || id < 1) {
    return respond(400, { error: "Choose a valid deposit." });
  }
  if (!Number.isSafeInteger(destinationAccountId) || destinationAccountId < 1) {
    return respond(400, { error: "Choose a valid destination account." });
  }
  if (withdrawalType !== "partial" && withdrawalType !== "full") {
    return respond(400, { error: "Choose a partial or full withdrawal." });
  }
  if (!validAmount(principal) || !validAmount(total)) {
    return respond(400, { error: "Enter a positive principal withdrawn and total withdrawn amount." });
  }
  if (!validDate(transactionDate)) {
    return respond(400, { error: "Enter a valid withdrawal date." });
  }
  if (plan !== undefined && plan !== null &&
      (typeof plan !== "string" || plan.trim().length > 120)) {
    return respond(400, { error: "The withdrawal plan must be 120 characters or fewer." });
  }

  const trimmedPlan = typeof plan === "string" ? plan.trim() : "";
  if (body.redeemable !== null && typeof body.redeemable !== "boolean") {
    return respond(400, { error: "Deposit redeemability could not be verified. Refresh the page and try again." });
  }
  const clientIdentifiesRrsp = [body.accountType, body.gicType]
    .some((value) => typeof value === "string" && /rrsp/i.test(value));
  if ((body.redeemable !== true || clientIdentifiesRrsp) && !trimmedPlan) {
    return respond(400, { error: "Enter the withdrawal plan for this RRSP or non-redeemable deposit." });
  }

  try {
    const [, withdrawalResult] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE}, ${id})`,
      sql`
        WITH source AS MATERIALIZED (
          SELECT
            d.*,
            source_account."ACCOUNT HOLDER" AS source_account_holder,
            source_account."BANK NAME" AS source_bank_name,
            source_account."TYPE" AS source_account_type
          FROM "FINANCE"."DEPOSIT" AS d
          LEFT JOIN "FINANCE"."ACCOUNT" AS source_account
            ON source_account.id = d."ACCOUNT ID"
          WHERE d.id = ${id}
            AND NOT EXISTS (
              SELECT 1
              FROM "FINANCE"."WITHDRAWL" AS w
              WHERE w."GIC" = d.id
            )
            AND (
              (${isPartial}::boolean AND ${principal}::numeric < d."PRINCIPAL VALUE")
              OR
              (NOT ${isPartial}::boolean AND ${principal}::numeric = d."PRINCIPAL VALUE")
            )
            AND (
              (
                d."REDEEMABLE" IS TRUE
                AND UPPER(COALESCE(source_account."TYPE", '')) NOT LIKE '%RRSP%'
                AND UPPER(COALESCE(d."GIC TYPE", '')) NOT LIKE '%RRSP%'
              )
              OR NULLIF(${trimmedPlan}, '') IS NOT NULL
            )
        ),
        destination AS MATERIALIZED (
          SELECT destination_account.id
          FROM source
          JOIN "FINANCE"."ACCOUNT" AS destination_account
            ON destination_account.id = ${destinationAccountId}
          WHERE (
            (
              source."DEPOSITED TO BANK ACCOUNT" IS NOT NULL
              AND source."DEPOSITED TO BANK ACCOUNT"::text = destination_account.id::text
            )
            OR (
              source."DEPOSITED TO BANK ACCOUNT" IS NULL
              AND (
                LOWER(BTRIM(destination_account."TYPE")) LIKE '%chequing%'
                OR LOWER(BTRIM(destination_account."TYPE")) LIKE '%checking%'
                OR LOWER(BTRIM(destination_account."TYPE")) LIKE '%saving%'
              )
              AND LOWER(BTRIM(destination_account."ACCOUNT HOLDER")) =
                  LOWER(BTRIM(source.source_account_holder))
              AND LOWER(BTRIM(destination_account."BANK NAME")) =
                  LOWER(BTRIM(source.source_bank_name))
            )
          )
            AND (
              LOWER(BTRIM(destination_account."TYPE")) LIKE '%chequing%'
              OR LOWER(BTRIM(destination_account."TYPE")) LIKE '%checking%'
              OR LOWER(BTRIM(destination_account."TYPE")) LIKE '%saving%'
              OR LOWER(BTRIM(destination_account."TYPE")) LIKE '%credit card%'
            )
        ),
        new_withdrawal AS (
          INSERT INTO "FINANCE"."WITHDRAWL" (
            "GIC",
            "DESTINATION ACCOUNT ID",
            "TRANSACTION DATE",
            "PARTIAL REDEEM INDICATOR",
            "PRINCIPAL WITHDRAWN",
            "TOTAL WITHDRAWN",
            "WITHDRAWAL PLAN"
          )
          SELECT
            source.id,
            destination.id,
            ${transactionDate}::date,
            ${isPartial}::boolean,
            ${principal}::numeric,
            ${total}::numeric,
            NULLIF(${trimmedPlan}, '')
          FROM source
          CROSS JOIN destination
          RETURNING id
        ),
        remaining_deposit AS (
          INSERT INTO "FINANCE"."DEPOSIT" (
            "CERTIFICATE NUMBER",
            "GIC TYPE",
            "PAYMENT FREQUENCY",
            "INTEREST RATE",
            "MATURITY DATE",
            "PRINCIPAL VALUE",
            "PROJECTED MATURITY VALUE",
            "REDEEMABLE",
            "ACCOUNT ID",
            "CURRENT MATURITY INSTRUCTIONS",
            "DEPOSITED TO BANK ACCOUNT",
            "ISSUE DATE"
          )
          SELECT
            source."CERTIFICATE NUMBER",
            source."GIC TYPE",
            source."PAYMENT FREQUENCY",
            source."INTEREST RATE",
            source."MATURITY DATE",
            source."PRINCIPAL VALUE" - ${principal}::numeric,
            ROUND(
              source."PROJECTED MATURITY VALUE"
              * (source."PRINCIPAL VALUE" - ${principal}::numeric)
              / NULLIF(source."PRINCIPAL VALUE", 0),
              2
            ),
            source."REDEEMABLE",
            source."ACCOUNT ID",
            source."CURRENT MATURITY INSTRUCTIONS",
            source."DEPOSITED TO BANK ACCOUNT",
            source."ISSUE DATE"
          FROM source
          CROSS JOIN new_withdrawal
          WHERE ${isPartial}::boolean
          RETURNING id
        )
        SELECT
          new_withdrawal.id AS "withdrawalId",
          remaining_deposit.id AS "remainingDepositId"
        FROM new_withdrawal
        LEFT JOIN remaining_deposit ON true
      `,
    ]);

    const created = withdrawalResult[0];
    if (!created) {
      return respond(409, {
        error: "This deposit cannot be withdrawn with those details. It may already have a withdrawal, the principal may not match the balance, or the destination account may not match the deposit's payout account or eligible same-holder account.",
      });
    }

    return respond(201, {
      withdrawalId: created.withdrawalId,
      remainingDepositId: created.remainingDepositId,
    });
  } catch (error) {
    console.error("Could not withdraw deposit", error);
    const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
      ? ` (SQLSTATE ${error.code})`
      : "";
    return respond(500, {
      error: `The withdrawal could not be saved${sqlState}. Run db/migrations/002_withdrawal_details.sql and db/migrations/006_transaction_links.sql, then check the database permissions.`,
    });
  }
}

async function withdrawCombinedDeposits(sql, body) {
  if (!Array.isArray(body.deposits) || body.deposits.length < 2 || body.deposits.length > 50) {
    return respond(400, { error: "Select between 2 and 50 deposits to combine." });
  }

  const deposits = body.deposits.map((deposit) => ({
    id: Number(deposit?.id),
    totalWithdrawn: deposit?.totalWithdrawn,
  }));
  if (deposits.some(({ id, totalWithdrawn }) =>
    !Number.isSafeInteger(id) || id < 1 || !validAmount(totalWithdrawn))) {
    return respond(400, { error: "Each selected deposit needs a valid ID and positive total withdrawn amount." });
  }
  const ids = deposits.map(({ id }) => id);
  if (new Set(ids).size !== ids.length) {
    return respond(400, { error: "A deposit can only be included once." });
  }

  const transactionDate = body.transactionDate;
  const plan = body.withdrawalPlan;
  const destinationAccountId = Number(body.destinationAccountId);
  if (!validDate(transactionDate)) {
    return respond(400, { error: "Enter a valid withdrawal date." });
  }
  if (!Number.isSafeInteger(destinationAccountId) || destinationAccountId < 1) {
    return respond(400, { error: "Choose a valid destination account." });
  }
  if (plan !== undefined && plan !== null &&
      (typeof plan !== "string" || plan.trim().length > 120)) {
    return respond(400, { error: "The withdrawal plan must be 120 characters or fewer." });
  }

  const trimmedPlan = typeof plan === "string" ? plan.trim() : "";
  const locks = [...ids].sort((left, right) => left - right).map((id) =>
    sql`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE}, ${id})`,
  );
  try {
    const transactionResults = await sql.transaction([
      ...locks,
      sql`
        WITH requested AS MATERIALIZED (
          SELECT *
          FROM jsonb_to_recordset(${JSON.stringify(deposits)}::jsonb)
            AS requested(id integer, "totalWithdrawn" numeric)
        ),
        source AS MATERIALIZED (
          SELECT
            d.*,
            account."ACCOUNT HOLDER" AS source_account_holder,
            account."BANK NAME" AS source_bank_name,
            request."totalWithdrawn" AS requested_total
          FROM requested AS request
          JOIN "FINANCE"."DEPOSIT" AS d ON d.id = request.id
          JOIN "FINANCE"."ACCOUNT" AS account ON account.id = d."ACCOUNT ID"
          WHERE NOT EXISTS (
            SELECT 1
            FROM "FINANCE"."WITHDRAWL" AS w
            WHERE w."GIC" = d.id
          )
            AND (
              (
                d."REDEEMABLE" IS TRUE
                AND UPPER(COALESCE(account."TYPE", '')) NOT LIKE '%RRSP%'
                AND UPPER(COALESCE(d."GIC TYPE", '')) NOT LIKE '%RRSP%'
              )
              OR NULLIF(${trimmedPlan}, '') IS NOT NULL
            )
        ),
        group_info AS MATERIALIZED (
          SELECT
            source."ACCOUNT ID" AS account_id,
            MAX(source.source_account_holder) AS account_holder,
            MAX(source.source_bank_name) AS bank_name,
            MAX(source."DEPOSITED TO BANK ACCOUNT")
              FILTER (WHERE source."DEPOSITED TO BANK ACCOUNT" IS NOT NULL) AS required_destination_id
          FROM source
          GROUP BY source."ACCOUNT ID"
          HAVING COUNT(*) = (SELECT COUNT(*) FROM requested)
            AND COUNT(DISTINCT source."CERTIFICATE NUMBER") = COUNT(*)
            AND COUNT(DISTINCT source."DEPOSITED TO BANK ACCOUNT")
              FILTER (WHERE source."DEPOSITED TO BANK ACCOUNT" IS NOT NULL) <= 1
        ),
        destination AS MATERIALIZED (
          SELECT destination_account.id
          FROM group_info
          JOIN "FINANCE"."ACCOUNT" AS destination_account
            ON destination_account.id = ${destinationAccountId}
          WHERE (
            group_info.required_destination_id IS NULL
            OR group_info.required_destination_id::text = destination_account.id::text
          )
            AND LOWER(BTRIM(destination_account."ACCOUNT HOLDER")) =
                LOWER(BTRIM(group_info.account_holder))
            AND LOWER(BTRIM(destination_account."BANK NAME")) =
                LOWER(BTRIM(group_info.bank_name))
            AND (
              LOWER(BTRIM(destination_account."TYPE")) LIKE '%chequing%'
              OR LOWER(BTRIM(destination_account."TYPE")) LIKE '%checking%'
              OR LOWER(BTRIM(destination_account."TYPE")) LIKE '%saving%'
            )
        ),
        new_withdrawals AS (
          INSERT INTO "FINANCE"."WITHDRAWL" (
            "GIC",
            "DESTINATION ACCOUNT ID",
            "TRANSACTION DATE",
            "PARTIAL REDEEM INDICATOR",
            "PRINCIPAL WITHDRAWN",
            "TOTAL WITHDRAWN",
            "WITHDRAWAL PLAN"
          )
          SELECT
            source.id,
            destination.id,
            ${transactionDate}::date,
            false,
            source."PRINCIPAL VALUE",
            source.requested_total,
            NULLIF(${trimmedPlan}, '')
          FROM source
          JOIN group_info ON group_info.account_id = source."ACCOUNT ID"
          CROSS JOIN destination
          RETURNING id, "TOTAL WITHDRAWN"
        )
        SELECT (SELECT COUNT(*) FROM new_withdrawals)::integer AS "withdrawalCount"
      `,
    ]);

    const withdrawalResult = transactionResults[locks.length];
    const created = withdrawalResult?.[0];
    if (!created || Number(created.withdrawalCount) !== deposits.length) {
      return respond(409, {
        error: "These deposits cannot be combined. They must be open, have different certificate numbers, belong to the same account, and use one valid same-holder, same-bank chequing or savings destination.",
      });
    }

    return respond(201, { withdrawalCount: Number(created.withdrawalCount) });
  } catch (error) {
    console.error("Could not combine deposit withdrawals", error);
    const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
      ? ` (SQLSTATE ${error.code})`
      : "";
    return respond(500, {
      error: `The combined withdrawal could not be saved${sqlState}. Run db/migrations/002_withdrawal_details.sql and db/migrations/006_transaction_links.sql, then check the database permissions.`,
    });
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") {
    return respond(405, { error: "Method not allowed." });
  }

  let secret;
  try {
    ({ secret } = getAuthConfig());
  } catch (error) {
    console.error("Finance authentication is not configured", error);
    return respond(500, {
      error: "The server must be configured with FINANCE_APP_PASSWORD and SESSION_SECRET.",
    });
  }
  if (!isAuthenticated(event, secret)) {
    return respond(401, { error: "Please sign in to view your finance data." });
  }

  try {
    const sql = getDatabase();
    if (event.httpMethod === "GET") {
      return respond(200, await listFinance(sql));
    }

    let body;
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return respond(400, { error: "Request body must be valid JSON." });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(400, { error: "Request body must be a JSON object." });
    }
    if (body.action === "createAccount") {
      return await createAccount(sql, body);
    }
    if (body.action === "importTransactions") {
      return await importTransactions(sql, body);
    }
    if (body.action === "updateTransactionCategories") {
      try {
        return await updateTransactionCategories(sql, body);
      } catch (error) {
        console.error("Could not update transaction categories", error);
        return respond(500, {
          error: `The transaction categories could not be updated${sqlStateSuffix(error)}. Check the database connection and permissions.`,
        });
      }
    }
    if (body.action === "saveTransactionLinks") {
      try {
        return await saveTransactionLinks(sql, body);
      } catch (error) {
        console.error("Could not save transaction matches", error);
        return respond(500, {
          error: `The transaction matches could not be saved${sqlStateSuffix(error)}. Check db/migrations/006_transaction_links.sql and the database permissions.`,
        });
      }
    }
    if (body.action === "createDeposit") {
      return await createDeposit(sql, body);
    }
    if (body.action === "withdrawDeposit") {
      return await withdrawDeposit(sql, body);
    }
    if (body.action === "withdrawCombinedDeposits") {
      return await withdrawCombinedDeposits(sql, body);
    }
    return await renewDeposit(sql, body);
  } catch (error) {
    console.error("Could not load finance data", error);
    return respond(500, {
      error: process.env.DATABASE_URL
        ? "Finance data could not be loaded. Check the database connection and table permissions."
        : "The server is missing its DATABASE_URL configuration.",
    });
  }
};
