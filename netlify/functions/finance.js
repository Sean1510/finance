const { neon } = require("@neondatabase/serverless");
const { getAuthConfig, isAuthenticated } = require("./auth-utils");

const LOCK_NAMESPACE = 73104;
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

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
  const [accounts, deposits, withdrawals] = await Promise.all([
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
        a."ACCOUNT NUMBER" AS account_number,
        a."TYPE" AS account_type,
        EXISTS (
          SELECT 1
          FROM "FINANCE"."WITHDRAWL" AS w
          WHERE w."GIC" = d.id
        ) AS has_withdrawal
      FROM "FINANCE"."DEPOSIT" AS d
      LEFT JOIN "FINANCE"."ACCOUNT" AS a ON a.id = d."ACCOUNT ID"
      ORDER BY d."MATURITY DATE" ASC NULLS LAST, d.id DESC
    `,
    sql`
      SELECT
        w.id,
        w."GIC",
        w."TRANSACTION DATE",
        w."AMOUNT",
        d."GIC" AS certificate_number,
        d."GIC TYPE" AS certificate_type,
        a."INSTITUTION NUMBER" AS institution_number,
        a."BANK NAME" AS bank_name,
        a."ACCOUNT NUMBER" AS account_number
      FROM "FINANCE"."WITHDRAWL" AS w
      LEFT JOIN "FINANCE"."DEPOSIT" AS d ON d.id = w."GIC"
      LEFT JOIN "FINANCE"."ACCOUNT" AS a ON a.id = d."ACCOUNT ID"
      ORDER BY w."TRANSACTION DATE" DESC, w.id DESC
    `,
  ]);

  return { accounts, deposits, withdrawals };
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
          INSERT INTO "FINANCE"."WITHDRAWL" ("GIC", "TRANSACTION DATE", "AMOUNT")
          SELECT source.id, source."MATURITY DATE", new_deposit."PRINCIPAL VALUE"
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
