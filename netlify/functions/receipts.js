const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { neon } = require("@neondatabase/serverless");
const { connectLambda, getStore } = require("@netlify/blobs");
const QRCode = require("qrcode");
const { getAuthConfig, isAuthenticated } = require("./auth-utils");

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const ALLOWED_FILE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function respond(statusCode, body) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  };
}

function getDatabase() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured");
  }
  return neon(process.env.DATABASE_URL);
}

function sessionTokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validAmount(value, { allowZero = false, allowNegative = false } = {}) {
  if (typeof value !== "string" || !/^-?\d{1,9}(?:\.\d{1,2})?$/.test(value)) return false;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return false;
  return allowNegative ? amount !== 0 : allowZero ? amount >= 0 : amount > 0;
}

function validPositiveId(value) {
  return (typeof value === "number" && Number.isSafeInteger(value) && value > 0) ||
    (typeof value === "string" && /^\d+$/.test(value) &&
      Number.isSafeInteger(Number(value)) && Number(value) > 0);
}

function validOrigin(event) {
  const origin = event.headers?.origin || event.headers?.Origin;
  const host = event.headers?.host || event.headers?.Host;
  if (typeof origin !== "string" || typeof host !== "string") return null;
  try {
    const parsed = new URL(origin);
    const local = parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";
    if (parsed.host.toLowerCase() !== host.toLowerCase() ||
        (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:"))) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function fileMatchesType(buffer, contentType) {
  if (contentType === "image/jpeg") {
    return buffer.length >= 3 &&
      buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (contentType === "image/png") {
    return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (contentType === "image/webp") {
    return buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP";
  }
  if (contentType === "application/pdf") {
    return buffer.toString("ascii", 0, 5) === "%PDF-";
  }
  return false;
}

async function createUploadSession(sql, event, body) {
  const accountId = Number(body.accountId);
  if (!Number.isSafeInteger(accountId) || accountId < 1) {
    return respond(400, { error: "Choose the account used for this purchase." });
  }
  const origin = validOrigin(event);
  if (!origin) {
    return respond(400, { error: "The upload link could not be secured for this page origin." });
  }

  const token = randomBytes(32).toString("base64url");
  const created = await sql`
    INSERT INTO "FINANCE"."RECEIPT UPLOAD SESSIONS" (
      "ACCOUNT ID",
      "TOKEN HASH",
      "EXPIRES AT"
    )
    SELECT
      account.id,
      ${sessionTokenHash(token)},
      NOW() + INTERVAL '15 minutes'
    FROM "FINANCE"."ACCOUNT" AS account
    WHERE account.id = ${accountId}
      AND (
        LOWER(BTRIM(account."TYPE")) LIKE '%chequing%'
        OR LOWER(BTRIM(account."TYPE")) LIKE '%checking%'
        OR LOWER(BTRIM(account."TYPE")) LIKE '%saving%'
        OR LOWER(BTRIM(account."TYPE")) LIKE '%credit card%'
      )
    RETURNING id, "EXPIRES AT" AS expires_at
  `;
  if (!created[0]) {
    return respond(409, { error: "Choose an existing chequing, savings, or credit card account." });
  }

  const uploadPage = new URL("/receipt-upload.html", origin);
  uploadPage.hash = token;
  const qrCode = await QRCode.toDataURL(uploadPage.toString(), {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
  });
  return respond(201, {
    sessionId: created[0].id,
    expiresAt: created[0].expires_at,
    uploadUrl: uploadPage.toString(),
    qrCode,
  });
}

async function uploadReceipt(sql, body) {
  const token = body.token;
  const fileName = typeof body.fileName === "string"
    ? body.fileName.trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255)
    : "";
  const contentType = typeof body.contentType === "string"
    ? body.contentType.toLowerCase()
    : "";
  const base64 = body.fileBase64;

  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    return respond(400, { error: "This upload link is invalid. Scan a new QR code." });
  }
  if (!fileName || !ALLOWED_FILE_TYPES.has(contentType)) {
    return respond(400, { error: "Choose a JPEG, PNG, WebP, or PDF receipt file." });
  }
  if (typeof base64 !== "string" || base64.length < 4 ||
      base64.length > Math.ceil(MAX_FILE_BYTES / 3) * 4 + 4 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    return respond(413, { error: "The receipt file must be no larger than 4 MB." });
  }

  const file = Buffer.from(base64, "base64");
  if (!file.length || file.length > MAX_FILE_BYTES || !fileMatchesType(file, contentType)) {
    return respond(400, { error: "The file contents do not match a supported receipt format." });
  }

  const tokenHash = sessionTokenHash(token);
  const fileKey = `receipts/${randomUUID()}`;
  const store = getStore("finance-receipts");
  await store.set(fileKey, file, {
    onlyIfNew: true,
    metadata: { contentType },
  });

  try {
    const created = await sql`
      WITH consumed AS (
        UPDATE "FINANCE"."RECEIPT UPLOAD SESSIONS"
        SET "USED AT" = NOW()
        WHERE "TOKEN HASH" = ${tokenHash}
          AND "USED AT" IS NULL
          AND "EXPIRES AT" > NOW()
        RETURNING id, "ACCOUNT ID"
      )
      INSERT INTO "FINANCE"."RECEIPTS" (
        "UPLOAD SESSION ID",
        "ACCOUNT ID",
        "FILE KEY",
        "FILE NAME",
        "CONTENT TYPE"
      )
      SELECT id, "ACCOUNT ID", ${fileKey}, ${fileName}, ${contentType}
      FROM consumed
      RETURNING id
    `;
    if (!created[0]) {
      await store.delete(fileKey);
      return respond(409, { error: "This receipt upload link has expired or was already used. Create a new QR code." });
    }
    return respond(201, {
      receiptId: created[0].id,
      message: "Receipt uploaded. Return to the finance dashboard to review it.",
    });
  } catch (error) {
    await store.delete(fileKey);
    throw error;
  }
}

async function listReceipts(sql) {
  const [receipts, expenses] = await Promise.all([
    sql`
      SELECT
        receipt.id,
        receipt."UPLOAD SESSION ID",
        receipt."ACCOUNT ID",
        receipt."FILE NAME",
        receipt."CONTENT TYPE",
        receipt."MERCHANT",
        receipt."RECEIPT DATE",
        receipt."TOTAL",
        receipt."TRANSACTION ID",
        receipt."STATUS",
        receipt."CREATED AT",
        receipt."UPDATED AT",
        account."BANK NAME" AS bank_name,
        account."ACCOUNT HOLDER" AS account_holder,
        account."ACCOUNT NUMBER" AS account_number,
        matched."TRANSACTION DATE" AS matched_transaction_date,
        matched."AMOUNT" AS matched_transaction_amount,
        matched."DESCRIPTION" AS matched_transaction_description
      FROM "FINANCE"."RECEIPTS" AS receipt
      JOIN "FINANCE"."ACCOUNT" AS account ON account.id = receipt."ACCOUNT ID"
      LEFT JOIN "FINANCE"."TRANSACTIONS" AS matched
        ON matched.id = receipt."TRANSACTION ID"
      ORDER BY receipt."CREATED AT" DESC, receipt.id DESC
    `,
    sql`
      SELECT
        expense.id,
        expense."RECEIPT ID",
        expense."DESCRIPTION",
        expense."AMOUNT",
        expense."CATEGORY",
        expense."COMMENTS",
        expense."UNIT PRICE",
        expense."QUANTITY",
        expense."TAX RATE"
      FROM "FINANCE"."EXPENSES" AS expense
      ORDER BY expense."RECEIPT ID", expense.id
    `,
  ]);
  return respond(200, { receipts, expenses });
}

async function matchReceipt(sql, body) {
  const transactionId = body.transactionId === "" ||
    body.transactionId === null || body.transactionId === undefined
    ? null
    : Number(body.transactionId);
  const receiptId = body.receiptId === "" ||
    body.receiptId === null || body.receiptId === undefined
    ? null
    : Number(body.receiptId);
  if (!validPositiveId(body.transactionId)) {
    return respond(400, { error: "Choose a valid transaction." });
  }
  if (receiptId !== null && !validPositiveId(body.receiptId)) {
    return respond(400, { error: "Choose a valid receipt." });
  }

  const transactions = await sql`
    SELECT id, "ACCOUNT ID", "DIRECTION"
    FROM "FINANCE"."TRANSACTIONS"
    WHERE id = ${transactionId}
  `;
  if (!transactions[0]) return respond(404, { error: "Transaction not found." });
  if (transactions[0].DIRECTION !== "Outcome") {
    return respond(409, { error: "Only an Outcome purchase transaction can be matched to a receipt." });
  }

  const activityMatches = await sql`
    SELECT id
    FROM "FINANCE"."TRANSACTION LINKS"
    WHERE "TRANSACTION ID" = ${transactionId}
    LIMIT 1
  `;
  if (activityMatches[0]) {
    return respond(409, { error: "This transaction is already matched to a deposit or withdrawal." });
  }

  if (receiptId !== null) {
    const receipts = await sql`
      SELECT id, "ACCOUNT ID", "TRANSACTION ID"
      FROM "FINANCE"."RECEIPTS"
      WHERE id = ${receiptId}
    `;
    if (!receipts[0]) return respond(404, { error: "Receipt not found." });
    if (String(transactions[0]["ACCOUNT ID"]) !== String(receipts[0]["ACCOUNT ID"])) {
      return respond(409, { error: "The receipt and transaction must belong to the same account." });
    }
    if (receipts[0]["TRANSACTION ID"] &&
        Number(receipts[0]["TRANSACTION ID"]) !== transactionId) {
      return respond(409, { error: "That receipt is already matched to another transaction." });
    }
  }

  try {
    const queries = [
      sql`
        UPDATE "FINANCE"."RECEIPTS"
        SET "TRANSACTION ID" = NULL, "UPDATED AT" = NOW()
        WHERE "TRANSACTION ID" = ${transactionId}
          AND (${receiptId}::integer IS NULL OR id <> ${receiptId})
      `,
    ];
    if (receiptId !== null) {
      queries.push(sql`
        UPDATE "FINANCE"."RECEIPTS"
        SET "TRANSACTION ID" = ${transactionId}, "UPDATED AT" = NOW()
        WHERE id = ${receiptId}
          AND "ACCOUNT ID" = ${transactions[0]["ACCOUNT ID"]}
          AND ("TRANSACTION ID" IS NULL OR "TRANSACTION ID" = ${transactionId})
        RETURNING id
      `);
    }
    const results = await sql.transaction(queries);
    if (receiptId !== null && !results[1]?.[0]) {
      return respond(409, { error: "The receipt could not be matched. It may have changed; refresh and try again." });
    }
    return respond(200, { transactionId, receiptId });
  } catch (error) {
    if (error?.code === "23505") {
      return respond(409, { error: "That transaction was just matched to another receipt. Refresh and try again." });
    }
    throw error;
  }
}

async function saveReceiptReview(sql, body) {
  const receiptId = Number(body.receiptId);
  const transactionId = body.transactionId === "" ||
    body.transactionId === null || body.transactionId === undefined
    ? null
    : Number(body.transactionId);
  const merchant = typeof body.merchant === "string" ? body.merchant.trim() : "";
  const receiptDate = body.receiptDate;
  const total = body.total;
  const expenses = body.expenses;

  if (!Number.isSafeInteger(receiptId) || receiptId < 1) {
    return respond(400, { error: "Choose a valid receipt." });
  }
  if (!merchant || merchant.length > 200 || !validDate(receiptDate) ||
      !validAmount(total, { allowZero: true })) {
    return respond(400, { error: "Enter the receipt merchant, date, and non-negative total." });
  }
  if (transactionId !== null &&
      (!Number.isSafeInteger(transactionId) || transactionId < 1)) {
    return respond(400, { error: "Choose a valid matching transaction." });
  }
  if (!Array.isArray(expenses) || expenses.length < 1 || expenses.length > 200) {
    return respond(400, { error: "Add between 1 and 200 categorized line items." });
  }

  const normalizedExpenses = [];
  for (const expense of expenses) {
    const unitPriceValue = expense?.unitPrice;
    const quantityValue = expense?.quantity;
    const taxRateValue = expense?.taxRate;
    const unitPriceEmpty = unitPriceValue === undefined ||
      unitPriceValue === null || unitPriceValue === "";
    const taxRateEmpty = taxRateValue === undefined ||
      taxRateValue === null || taxRateValue === "";
    const pricingFieldsOmitted = unitPriceValue === undefined &&
      quantityValue === undefined && taxRateValue === undefined;
    const legacyPricing = pricingFieldsOmitted ||
      (expense?.legacy === true && unitPriceEmpty && taxRateEmpty);
    const quantityText = quantityValue === undefined || quantityValue === null ||
      quantityValue === ""
      ? "1"
      : String(quantityValue);
    const taxRateText = taxRateEmpty ? "" : String(taxRateValue);
    if (expense?.comments !== undefined && expense.comments !== null &&
        (typeof expense.comments !== "string" || expense.comments.length > 500)) {
      return respond(400, {
        error: "Line item comments must be 500 characters or fewer.",
      });
    }
    if (!expense || typeof expense.description !== "string" ||
        !expense.description.trim() || expense.description.trim().length > 300 ||
        !validAmount(expense.amount, { allowNegative: true }) ||
        typeof expense.category !== "string" ||
        !expense.category.trim() || expense.category.trim().length > 100 ||
        !/^\d{1,8}(?:\.\d{1,2})?$/.test(quantityText) ||
        !Number.isFinite(Number(quantityText)) || Number(quantityText) <= 0 ||
        (!legacyPricing &&
          (unitPriceEmpty ||
            !validAmount(String(unitPriceValue), { allowNegative: true }) ||
            !["0", "5", "13"].includes(taxRateText)))) {
      return respond(400, {
        error: "Each line item needs a description, non-zero total, valid price and quantity, a tax rate of 0%, 5%, or 13%, and comments of 500 characters or fewer.",
      });
    }
    normalizedExpenses.push({
      description: expense.description.trim(),
      amount: Number(expense.amount).toFixed(2),
      category: expense.category.trim(),
      comments: typeof expense.comments === "string"
        ? expense.comments.trim() || null
        : null,
      unitPrice: legacyPricing ? null : Number(unitPriceValue).toFixed(2),
      quantity: Number(quantityText).toFixed(2),
      taxRate: legacyPricing ? null : Number(taxRateText),
    });
  }

  const receiptRows = await sql`
    SELECT "ACCOUNT ID"
    FROM "FINANCE"."RECEIPTS"
    WHERE id = ${receiptId}
  `;
  if (!receiptRows[0]) return respond(404, { error: "Receipt not found." });

  if (transactionId !== null) {
    const matchingRows = await sql`
      SELECT id
      FROM "FINANCE"."TRANSACTIONS"
      WHERE id = ${transactionId}
        AND "ACCOUNT ID" = ${receiptRows[0]["ACCOUNT ID"]}
    `;
    if (!matchingRows[0]) {
      return respond(409, { error: "The matching transaction must belong to the receipt's account." });
    }
    const activityMatch = await sql`
      SELECT id
      FROM "FINANCE"."TRANSACTION LINKS"
      WHERE "TRANSACTION ID" = ${transactionId}
      LIMIT 1
    `;
    if (activityMatch[0]) {
      return respond(409, { error: "That transaction is already matched to a deposit or withdrawal." });
    }
    const existingMatch = await sql`
      SELECT id
      FROM "FINANCE"."RECEIPTS"
      WHERE "TRANSACTION ID" = ${transactionId}
        AND id <> ${receiptId}
    `;
    if (existingMatch[0]) {
      return respond(409, { error: "That transaction is already matched to another receipt." });
    }
  }

  try {
    const result = await sql`
      WITH updated AS (
        UPDATE "FINANCE"."RECEIPTS"
        SET
          "MERCHANT" = ${merchant},
          "RECEIPT DATE" = ${receiptDate}::date,
          "TOTAL" = ${total}::numeric,
          "TRANSACTION ID" = ${transactionId},
          "STATUS" = 'Reviewed',
          "UPDATED AT" = NOW()
        WHERE id = ${receiptId}
        RETURNING id
      ),
      removed AS (
        DELETE FROM "FINANCE"."EXPENSES"
        WHERE "RECEIPT ID" IN (SELECT id FROM updated)
        RETURNING id
      ),
      cleared AS (
        SELECT COUNT(*) FROM removed
      ),
      incoming AS MATERIALIZED (
        SELECT *
        FROM jsonb_to_recordset(${JSON.stringify(normalizedExpenses)}::jsonb) AS row_data(
          description text,
          amount numeric,
          category text,
          comments text,
          "unitPrice" numeric,
          quantity numeric,
          "taxRate" numeric
        )
      ),
      inserted AS (
        INSERT INTO "FINANCE"."EXPENSES" (
          "RECEIPT ID",
          "DESCRIPTION",
          "AMOUNT",
          "CATEGORY",
          "COMMENTS",
          "UNIT PRICE",
          "QUANTITY",
          "TAX RATE"
        )
        SELECT
          updated.id,
          incoming.description,
          incoming.amount,
          incoming.category,
          incoming.comments,
          incoming."unitPrice",
          incoming.quantity,
          incoming."taxRate"
        FROM updated
        CROSS JOIN incoming
        CROSS JOIN cleared
        RETURNING id
      )
      SELECT updated.id AS "receiptId", COUNT(inserted.id)::integer AS "expenseCount"
      FROM updated
      LEFT JOIN inserted ON true
      GROUP BY updated.id
    `;
    if (!result[0]) return respond(404, { error: "Receipt not found." });
    return respond(200, result[0]);
  } catch (error) {
    if (error?.code === "23505") {
      return respond(409, { error: "That transaction is already matched to another receipt." });
    }
    throw error;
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
    console.error("Receipt authentication is not configured", error);
    return respond(500, { error: "The server must be configured with FINANCE_APP_PASSWORD and SESSION_SECRET." });
  }

  let body = {};
  if (event.httpMethod === "POST") {
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return respond(400, { error: "Request body must be valid JSON." });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(400, { error: "Request body must be a JSON object." });
    }
  }

  const publicUpload = event.httpMethod === "POST" && body.action === "uploadReceipt";
  if (!publicUpload && !isAuthenticated(event, secret)) {
    return respond(401, { error: "Please sign in to manage receipts." });
  }

  try {
    const sql = getDatabase();
    if (event.httpMethod === "GET") return await listReceipts(sql);
    if (body.action === "createUploadSession") {
      return await createUploadSession(sql, event, body);
    }
    if (body.action === "uploadReceipt") {
      connectLambda(event);
      return await uploadReceipt(sql, body);
    }
    if (body.action === "matchReceipt") return await matchReceipt(sql, body);
    if (body.action === "saveReceiptReview") return await saveReceiptReview(sql, body);
    return respond(400, { error: "Choose a valid receipt action." });
  } catch (error) {
    console.error("Could not process receipt request", error);
    const sqlState = typeof error?.code === "string" && /^\d{5}$/.test(error.code)
      ? ` (SQLSTATE ${error.code})`
      : "";
    return respond(500, {
      error: `The receipt request could not be completed${sqlState}. Run db/migrations/005_transactions_receipts_expenses.sql and configure Netlify Blobs.`,
    });
  }
};
