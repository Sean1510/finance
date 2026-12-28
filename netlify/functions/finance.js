const { neon } = require("@neondatabase/serverless");
const { getAuthConfig, isAuthenticated } = require("./auth-utils");

const LOCK_NAMESPACE = 73104;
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
  const [accounts, deposits, withdrawals, transactions] = await Promise.all([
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
        w."TRANSACTION DATE",
        w."PARTIAL REDEEM INDICATOR",
        w."PRINCIPAL WITHDRAWN",
        w."TOTAL WITHDRAWN",
        w."WITHDRAWAL PLAN",
        d."GIC" AS certificate_number,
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
        a."BANK NAME" AS bank_name,
        a."ACCOUNT HOLDER" AS account_holder,
        a."ACCOUNT NUMBER" AS account_number,
        a."TYPE" AS account_type
      FROM "FINANCE"."TRANSACTIONS" AS t
      JOIN "FINANCE"."ACCOUNT" AS a ON a.id = t."ACCOUNT ID"
      ORDER BY t."TRANSACTION DATE" DESC, t.id DESC
    `,
  ]);

  return { accounts, deposits, withdrawals, transactions };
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
    const accounts = await sql`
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
    `;
    return respond(201, { accounts });
  } catch (error) {
    console.error("Could not create account", error);
    return respond(500, { error: accountSaveError(error) });
  }
}

async function createDeposit(sql, body) {
  const certificate = body.gic;
  const certificateType = body.gicType;
  const paymentFrequency = body.paymentFrequency;
  const interestRate = body.interestRate;
  const maturityDate = body.maturityDate;
  const principal = body.principalValue;
  const projected = body.projectedMaturityValue;
  const redeemable = body.redeemable;
  const accountId = Number(body.accountId);
  const fundingInput = body.fundingAccountId;
  const fundingAccountId = Number(fundingInput);
  const maturityInstructions = body.currentMaturityInstructions;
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
  if (!validAmount(interestRate, { allowZero: true }) || Number(interestRate) > 100) {
    return respond(400, { error: "Enter an interest rate from 0 to 100, with up to two decimal places." });
  }
  if (!validDate(maturityDate) || !validDate(issueDate)) {
    return respond(400, { error: "Enter valid issue and maturity dates." });
  }
  if (maturityDate <= issueDate) {
    return respond(400, { error: "The maturity date must be after the issue date." });
  }
  if (!validAmount(principal) || !validAmount(projected, { allowZero: true })) {
    return respond(400, { error: "Enter a positive principal and a non-negative projected maturity value, each with up to two decimal places." });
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
  if (!DEPOSIT_INSTRUCTIONS.includes(maturityInstructions)) {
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
        SELECT id, "ACCOUNT HOLDER", "BANK NAME"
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
          "GIC",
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
          ${certificate.trim()},
          ${certificateType.trim()},
          ${paymentFrequency.trim()},
          ${interestRate}::numeric,
          ${maturityDate}::date,
          ${principal}::numeric,
          ${projected}::numeric,
          ${redeemable}::boolean,
          deposit_account.id,
          ${maturityInstructions},
          CASE WHEN ${needsDestination}::boolean THEN destination_account.id ELSE NULL END,
          ${issueDate}::date
        FROM deposit_account
        CROSS JOIN funding_account
        LEFT JOIN destination_account ON true
        WHERE NOT ${needsDestination}::boolean OR destination_account.id IS NOT NULL
        RETURNING id
      ),
      funding_transaction AS (
        INSERT INTO "FINANCE"."TRANSACTIONS" (
          "ACCOUNT ID",
          "TRANSACTION DATE",
          "AMOUNT",
          "DIRECTION",
          "CATEGORY"
        )
        SELECT
          funding_account.id,
          ${issueDate}::date,
          ${principal}::numeric,
          'Outcome',
          'Savings/investments'
        FROM created
        CROSS JOIN funding_account
        RETURNING id
      )
      SELECT created.id AS "depositId",
             funding_transaction.id AS "transactionId"
      FROM created
      CROSS JOIN funding_transaction
    `;

    if (!result[0]) {
      return respond(409, {
        error: "The selected account or deposited-to account could not be matched. Choose a valid ACCOUNT row and, when needed, a same-holder chequing or savings account at the same bank.",
      });
    }

    return respond(201, {
      depositId: result[0].depositId,
      transactionId: result[0].transactionId,
    });
  } catch (error) {
    console.error("Could not create deposit", error);
    const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
      ? ` (SQLSTATE ${error.code})`
      : "";
    return respond(500, {
      error: `The deposit could not be saved${sqlState}. Check the FINANCE.DEPOSIT columns and database permissions.`,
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
            "GIC",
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
            COALESCE(NULLIF(${certificate ?? ""}, ''), source."GIC"),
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
  if (body.redeemable !== true && !trimmedPlan) {
    return respond(400, { error: "Enter the withdrawal plan for this non-redeemable deposit." });
  }

  try {
    const [, withdrawalResult] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE}, ${id})`,
      sql`
        WITH source AS MATERIALIZED (
          SELECT
            d.*,
            source_account."ACCOUNT HOLDER" AS source_account_holder,
            source_account."BANK NAME" AS source_bank_name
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
            AND (d."REDEEMABLE" IS TRUE OR NULLIF(${trimmedPlan}, '') IS NOT NULL)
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
              AND LOWER(BTRIM(destination_account."TYPE")) LIKE '%chequing%'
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
            "TRANSACTION DATE",
            "PARTIAL REDEEM INDICATOR",
            "PRINCIPAL WITHDRAWN",
            "TOTAL WITHDRAWN",
            "WITHDRAWAL PLAN"
          )
          SELECT
            source.id,
            ${transactionDate}::date,
            ${isPartial}::boolean,
            ${principal}::numeric,
            ${total}::numeric,
            NULLIF(${trimmedPlan}, '')
          FROM source
          CROSS JOIN destination
          RETURNING id
        ),
        new_transaction AS (
          INSERT INTO "FINANCE"."TRANSACTIONS" (
            "ACCOUNT ID",
            "TRANSACTION DATE",
            "AMOUNT",
            "DIRECTION",
            "CATEGORY"
          )
          SELECT
            destination.id,
            ${transactionDate}::date,
            ${total}::numeric,
            'Income',
            'Account-to-account transfer'
          FROM destination
          CROSS JOIN new_withdrawal
          RETURNING id
        ),
        remaining_deposit AS (
          INSERT INTO "FINANCE"."DEPOSIT" (
            "GIC",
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
            source."GIC",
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
          CROSS JOIN new_transaction
          WHERE ${isPartial}::boolean
          RETURNING id
        )
        SELECT
          new_withdrawal.id AS "withdrawalId",
          remaining_deposit.id AS "remainingDepositId",
          new_transaction.id AS "transactionId"
        FROM new_withdrawal
        CROSS JOIN new_transaction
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
      transactionId: created.transactionId,
    });
  } catch (error) {
    console.error("Could not withdraw deposit", error);
    const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
      ? ` (SQLSTATE ${error.code})`
      : "";
    return respond(500, {
      error: `The withdrawal could not be saved${sqlState}. Check the WITHDRAWL and TRANSACTIONS migrations and database permissions.`,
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
    if (body.action === "createDeposit") {
      return await createDeposit(sql, body);
    }
    if (body.action === "withdrawDeposit") {
      return await withdrawDeposit(sql, body);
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
