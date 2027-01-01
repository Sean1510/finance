const assert = require("node:assert/strict");
const Module = require("node:module");
const { createHmac } = require("node:crypto");
const { test } = require("node:test");

process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
process.env.FINANCE_APP_PASSWORD = "test-password-long";
process.env.SESSION_SECRET = "test-session-secret-that-is-at-least-32-characters";

let queryRows = [];
let queryResponseQueue = null;
let queries = [];
let transactionQueries = null;
let transactionResponse = null;
let storedBlobs = [];
let lastQrPayload = "";
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@neondatabase/serverless") {
    return {
      neon: () => {
        const sql = (strings, ...values) => {
          const query = {
            text: strings.join(" $parameter "),
            values,
            then: (resolve, reject) => Promise.resolve(
              queryResponseQueue?.length ? queryResponseQueue.shift() : queryRows,
            )
              .then(resolve, reject),
          };
          queries.push(query);
          return query;
        };
        sql.transaction = async (batch) => {
          transactionQueries = batch;
          return transactionResponse;
        };
        return sql;
      },
    };
  }
  if (request === "@netlify/blobs") {
    return {
      connectLambda: () => {},
      getStore: () => ({
        set: async (key, data, options) => {
          storedBlobs.push({ key, data, options });
          return { modified: true };
        },
        delete: async (key) => {
          storedBlobs = storedBlobs.filter((blob) => blob.key !== key);
        },
        get: async (key) => {
          const blob = storedBlobs.find((entry) => entry.key === key);
          if (!blob) return null;
          return blob.data.buffer.slice(
            blob.data.byteOffset,
            blob.data.byteOffset + blob.data.byteLength,
          );
        },
      }),
    };
  }
  if (request === "qrcode") {
    return {
      toDataURL: async (payload) => {
        lastQrPayload = payload;
        return "data:image/png;base64,coded";
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { handler } = require("../netlify/functions/receipts");
const { handler: receiptFileHandler } = require("../netlify/functions/receipt-file");
Module._load = originalLoad;

function authenticatedEvent(body, headers = {}) {
  const expiry = String(Math.floor(Date.now() / 1000) + 60);
  const signature = createHmac("sha256", process.env.SESSION_SECRET)
    .update(expiry)
    .digest("base64url");
  return {
    httpMethod: "POST",
    body: JSON.stringify(body),
    headers: {
      cookie: `finance_session=${expiry}.${signature}`,
      ...headers,
    },
  };
}

test("receipt listing requires an authenticated finance session", async () => {
  const response = await handler({ httpMethod: "GET", headers: {} });

  assert.equal(response.statusCode, 401);
});

test("receipt listing returns saved line item pricing and comments", async () => {
  queryResponseQueue = [
    [{ id: 4, MERCHANT: "Store" }],
    [{
      id: 9,
      "RECEIPT ID": 4,
      COMMENTS: "Work supplies",
      "UNIT PRICE": "10.50",
      QUANTITY: "2.00",
      "TAX RATE": "13.00",
    }],
  ];
  queries = [];
  const response = await handler({
    ...authenticatedEvent({}),
    httpMethod: "GET",
    body: undefined,
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body).expenses, [
    {
      id: 9,
      "RECEIPT ID": 4,
      COMMENTS: "Work supplies",
      "UNIT PRICE": "10.50",
      QUANTITY: "2.00",
      "TAX RATE": "13.00",
    },
  ]);
  assert.match(queries[1].text, /expense\."COMMENTS"/);
  assert.match(queries[1].text, /expense\."UNIT PRICE"/);
  queryResponseQueue = null;
});

test("receipt review rejects comments longer than 500 characters before querying", async () => {
  queries = [];
  const response = await handler(authenticatedEvent({
    action: "saveReceiptReview",
    receiptId: 4,
    merchant: "Store",
    receiptDate: "2026-12-30",
    total: "12.00",
    expenses: [{
      description: "Item",
      amount: "12.00",
      category: "Other",
      comments: "x".repeat(501),
    }],
  }));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /comments must be 500 characters or fewer/);
  assert.equal(queries.length, 0);
});

test("transaction receipt matching accepts same-account Outcome transactions", async () => {
  queryResponseQueue = [
    [{ id: 91, "ACCOUNT ID": 12, DIRECTION: "Outcome" }],
    [],
    [{ id: 4, "ACCOUNT ID": 12, "TRANSACTION ID": null }],
  ];
  transactionQueries = null;
  transactionResponse = [[], [{ id: 4 }]];
  queries = [];
  const response = await handler(authenticatedEvent({
    action: "matchReceipt",
    receiptId: 4,
    transactionId: 91,
  }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { transactionId: 91, receiptId: 4 });
  assert.equal(queries.length, 5);
  assert.equal(transactionQueries.length, 2);
  assert.match(transactionQueries[0].text, /SET "TRANSACTION ID" = NULL/);
  assert.match(transactionQueries[1].text, /SET "TRANSACTION ID" =/);
  assert.ok(transactionQueries[1].values.includes(4));
  queryResponseQueue = null;
  transactionResponse = null;
});

test("transaction receipt matching rejects wrong account, direction, and existing activity", async () => {
  const body = { action: "matchReceipt", receiptId: 4, transactionId: 91 };
  queryResponseQueue = [
    [{ id: 91, "ACCOUNT ID": 12, DIRECTION: "Outcome" }],
    [],
    [{ id: 4, "ACCOUNT ID": 13, "TRANSACTION ID": null }],
  ];
  queries = [];
  let response = await handler(authenticatedEvent(body));
  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /same account/);
  assert.equal(queries.length, 3);

  queryResponseQueue = [[{ id: 91, "ACCOUNT ID": 12, DIRECTION: "Income" }]];
  queries = [];
  response = await handler(authenticatedEvent(body));
  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /Outcome purchase/);
  assert.equal(queries.length, 1);

  queryResponseQueue = [
    [{ id: 91, "ACCOUNT ID": 12, DIRECTION: "Outcome" }],
    [{ id: 3 }],
  ];
  queries = [];
  response = await handler(authenticatedEvent(body));
  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /deposit or withdrawal/);
  assert.equal(queries.length, 2);
  queryResponseQueue = null;
});

test("transaction receipt matching rejects a receipt already linked elsewhere", async () => {
  queryResponseQueue = [
    [{ id: 91, "ACCOUNT ID": 12, DIRECTION: "Outcome" }],
    [],
    [{ id: 4, "ACCOUNT ID": 12, "TRANSACTION ID": 80 }],
  ];
  transactionQueries = null;
  queries = [];
  const response = await handler(authenticatedEvent({
    action: "matchReceipt",
    receiptId: 4,
    transactionId: 91,
  }));

  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /already matched to another transaction/);
  assert.equal(transactionQueries, null);
  queryResponseQueue = null;
});

test("transaction receipt match can be cleared", async () => {
  queryResponseQueue = [
    [{ id: 91, "ACCOUNT ID": 12, DIRECTION: "Outcome" }],
    [],
  ];
  transactionQueries = null;
  transactionResponse = [[]];
  const response = await handler(authenticatedEvent({
    action: "matchReceipt",
    receiptId: null,
    transactionId: 91,
  }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { transactionId: 91, receiptId: null });
  assert.equal(transactionQueries.length, 1);
  assert.match(transactionQueries[0].text, /SET "TRANSACTION ID" = NULL/);
  queryResponseQueue = null;
  transactionResponse = null;
});

test("receipt QR sessions store only a token hash and encode a fragment upload URL", async () => {
  queryRows = [{ id: 8, expires_at: "2026-12-30T22:00:00.000Z" }];
  queries = [];
  const response = await handler(authenticatedEvent({
    action: "createUploadSession",
    accountId: "12",
  }, {
    origin: "https://finance.example.com",
    host: "finance.example.com",
  }));
  const result = JSON.parse(response.body);
  const token = new URL(lastQrPayload).hash.slice(1);

  assert.equal(response.statusCode, 201);
  assert.equal(result.sessionId, 8);
  assert.equal(result.qrCode, "data:image/png;base64,coded");
  assert.match(lastQrPayload, /^https:\/\/finance\.example\.com\/receipt-upload\.html#/);
  assert.match(token, /^[A-Za-z0-9_-]{40,60}$/);
  assert.notEqual(queries[0].values[1], token);
  assert.match(queries[0].text, /NOW\(\) \+ INTERVAL '15 minutes'/);
});

test("phone upload accepts only supported file signatures and stores the image privately", async () => {
  queryRows = [{ id: 91 }];
  queries = [];
  storedBlobs = [];
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const response = await handler({
    httpMethod: "POST",
    body: JSON.stringify({
      action: "uploadReceipt",
      token: "a".repeat(43),
      fileName: "receipt.png",
      contentType: "image/png",
      fileBase64: png.toString("base64"),
    }),
    headers: {},
  });

  assert.equal(response.statusCode, 201);
  assert.equal(JSON.parse(response.body).receiptId, 91);
  assert.equal(storedBlobs.length, 1);
  assert.equal(storedBlobs[0].options.metadata.contentType, "image/png");
  assert.match(storedBlobs[0].key, /^receipts\//);
  assert.match(queries[0].text, /"TOKEN HASH"/);
  assert.match(queries[0].text, /"USED AT" IS NULL/);
  assert.match(queries[0].text, /"EXPIRES AT" > NOW\(\)/);
});

test("phone upload rejects file content that does not match its declared type", async () => {
  queries = [];
  storedBlobs = [];
  const response = await handler({
    httpMethod: "POST",
    body: JSON.stringify({
      action: "uploadReceipt",
      token: "b".repeat(43),
      fileName: "receipt.png",
      contentType: "image/png",
      fileBase64: Buffer.from("not a png").toString("base64"),
    }),
    headers: {},
  });

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /do not match/);
  assert.equal(queries.length, 0);
  assert.equal(storedBlobs.length, 0);
});

test("receipt review validates required line items before querying the database", async () => {
  queries = [];
  const response = await handler(authenticatedEvent({
    action: "saveReceiptReview",
    receiptId: 4,
    merchant: " Store ",
    receiptDate: "2026-02-29",
    total: "12.00",
    expenses: [{ description: "Item", amount: "12.00", category: "Groceries" }],
  }));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /merchant, date, and non-negative total/);
  assert.equal(queries.length, 0);
});

test("receipt review rejects a transaction from a different account", async () => {
  queries = [];
  queryResponseQueue = [[{ "ACCOUNT ID": 12 }], []];
  const response = await handler(authenticatedEvent({
    action: "saveReceiptReview",
    receiptId: 4,
    transactionId: 91,
    merchant: " Store ",
    receiptDate: "2026-02-28",
    total: "12.00",
    expenses: [{ description: " Item ", amount: "12", category: " Groceries " }],
  }));

  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /receipt's account/);
  assert.equal(queries.length, 2);
  queryResponseQueue = null;
});

test("receipt review rejects a transaction already matched to a deposit or withdrawal", async () => {
  queries = [];
  queryResponseQueue = [
    [{ "ACCOUNT ID": 12 }],
    [{ id: 91 }],
    [{ id: 3 }],
  ];
  const response = await handler(authenticatedEvent({
    action: "saveReceiptReview",
    receiptId: 4,
    transactionId: 91,
    merchant: "Store",
    receiptDate: "2026-02-28",
    total: "12.00",
    expenses: [{ description: "Item", amount: "12.00", category: "Groceries" }],
  }));

  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /already matched to a deposit or withdrawal/);
  assert.equal(queries.length, 3);
  queryResponseQueue = null;
});

test("receipt review saves normalized expense lines and a valid account match", async () => {
  queries = [];
  queryResponseQueue = [
    [{ "ACCOUNT ID": 12 }],
    [{ id: 91 }],
    [],
    [],
    [{ receiptId: 4, expenseCount: 2 }],
  ];
  const response = await handler(authenticatedEvent({
    action: "saveReceiptReview",
    receiptId: 4,
    transactionId: 91,
    merchant: " Store ",
    receiptDate: "2026-02-28",
    total: "12.00",
    expenses: [
      {
        description: " Item ",
        amount: "12",
        category: " Groceries ",
        comments: "  Bought for office  ",
      },
      { description: "Tax", amount: "-1", category: " Adjustments " },
    ],
  }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { receiptId: 4, expenseCount: 2 });
  assert.equal(queries.length, 5);
  assert.match(queries[4].text, /jsonb_to_recordset/);
  assert.match(queries[4].text, /"COMMENTS"/);
  assert.deepEqual(JSON.parse(queries[4].values[5]), [
    {
      description: "Item",
      amount: "12.00",
      category: "Groceries",
      comments: "Bought for office",
      unitPrice: null,
      quantity: "1.00",
      taxRate: null,
    },
    {
      description: "Tax",
      amount: "-1.00",
      category: "Adjustments",
      comments: null,
      unitPrice: null,
      quantity: "1.00",
      taxRate: null,
    },
  ]);
  queryResponseQueue = null;
});

test("receipt review saves pricing while preserving the editable total", async () => {
  queries = [];
  queryResponseQueue = [
    [{ "ACCOUNT ID": 12 }],
    [{ receiptId: 4, expenseCount: 1 }],
  ];
  const response = await handler(authenticatedEvent({
    action: "saveReceiptReview",
    receiptId: 4,
    merchant: "Store",
    receiptDate: "2026-02-28",
    total: "23.72",
    expenses: [{
      description: "Item",
      unitPrice: "10.50",
      quantity: "2.00",
      taxRate: "13",
      amount: "23.72",
      category: "Groceries",
    }],
  }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(queries[1].values[5]), [{
    description: "Item",
    amount: "23.72",
    category: "Groceries",
    comments: null,
    unitPrice: "10.50",
    quantity: "2.00",
    taxRate: 13,
  }]);
  assert.match(queries[1].text, /"UNIT PRICE"/);
  assert.match(queries[1].text, /"TAX RATE"/);
  queryResponseQueue = null;
});

test("receipt review rejects incomplete pricing and invalid quantity before querying", async () => {
  const base = {
    action: "saveReceiptReview",
    receiptId: 4,
    merchant: "Store",
    receiptDate: "2026-02-28",
    total: "12.00",
  };
  for (const pricing of [
    { unitPrice: "10.00", quantity: "1", taxRate: "8" },
    { unitPrice: "10.00", quantity: "1.001", taxRate: "5" },
    { unitPrice: "10.00", quantity: "1", taxRate: "" },
  ]) {
    queries = [];
    const response = await handler(authenticatedEvent({
      ...base,
      expenses: [{
        description: "Item",
        amount: "12.00",
        category: "Groceries",
        ...pricing,
      }],
    }));
    assert.equal(response.statusCode, 400);
    assert.match(JSON.parse(response.body).error, /valid price and quantity/);
    assert.equal(queries.length, 0);
  }
});

test("private receipt file endpoint requires authentication and serves stored content", async () => {
  storedBlobs = [{
    key: "receipts/private-file",
    data: Buffer.from("%PDF-receipt"),
  }];
  queryRows = [{ "FILE KEY": "receipts/private-file", "CONTENT TYPE": "application/pdf" }];
  const unauthorized = await receiptFileHandler({
    httpMethod: "GET",
    queryStringParameters: { id: "7" },
    headers: {},
  });
  const response = await receiptFileHandler({
    httpMethod: "GET",
    queryStringParameters: { id: "7" },
    headers: authenticatedEvent({}).headers,
  });

  assert.equal(unauthorized.statusCode, 401);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Content-Type"], "application/pdf");
  assert.equal(response.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(Buffer.from(response.body, "base64").toString(), "%PDF-receipt");
});
