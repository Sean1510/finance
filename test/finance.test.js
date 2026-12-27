const assert = require("node:assert/strict");
const Module = require("node:module");
const { test } = require("node:test");

process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
process.env.FINANCE_APP_PASSWORD = "test-password-long";
process.env.SESSION_SECRET = "test-session-secret-that-is-at-least-32-characters";

let transactionQueries;
let transactionResponse;

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@neondatabase/serverless") {
    return {
      neon: () => {
        const sql = (strings, ...values) => ({
          text: strings.join(" $parameter "),
          values,
        });
        sql.transaction = async (queries) => {
          transactionQueries = queries;
          return transactionResponse;
        };
        return sql;
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { handler } = require("../netlify/functions/finance");
Module._load = originalLoad;

function event(body, httpMethod = "POST") {
  const expiry = String(Math.floor(Date.now() / 1000) + 60);
  const signature = require("node:crypto")
    .createHmac("sha256", process.env.SESSION_SECRET)
    .update(expiry)
    .digest("base64url");
  return {
    httpMethod,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { cookie: `finance_session=${expiry}.${signature}` },
  };
}

function renewalInput(overrides = {}) {
  return {
    id: 15,
    certificateNumber: "",
    interestRate: "2.70",
    maturityDate: "2026-02-21",
    principalValue: "2593.52",
    projectedMaturityValue: "2663.55",
    ...overrides,
  };
}

test("renewal atomically inserts the new deposit and linked withdrawal", async () => {
  transactionResponse = [[], [{ newDepositId: 35, withdrawalId: 2 }]];
  transactionQueries = null;

  const response = await handler(event(renewalInput()));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), { depositId: 35, withdrawalId: 2 });
  assert.equal(transactionQueries.length, 2);
  assert.match(transactionQueries[0].text, /pg_advisory_xact_lock/);
  assert.deepEqual(transactionQueries[0].values, [73104, 15]);

  const renewalSql = transactionQueries[1].text;
  assert.match(renewalSql, /INSERT INTO "FINANCE"\."DEPOSIT"/);
  assert.match(renewalSql, /INSERT INTO "FINANCE"\."WITHDRAWL"/);
  assert.match(renewalSql, /new_deposit\."PRINCIPAL VALUE"/);
  assert.match(renewalSql, /source\."MATURITY DATE"/);
  assert.match(renewalSql, /NOT EXISTS/);
  assert.ok(transactionQueries[1].values.includes("2593.52"));
});

test("invalid renewal input is rejected before starting a transaction", async () => {
  transactionQueries = null;

  const response = await handler(event(renewalInput({ principalValue: "-1" })));

  assert.equal(response.statusCode, 400);
  assert.equal(transactionQueries, null);
});

test("a deposit already renewed is reported as a conflict", async () => {
  transactionResponse = [[], []];
  transactionQueries = null;

  const response = await handler(event(renewalInput()));

  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /already have a withdrawal/);
});

test("finance data endpoints reject requests without a signed session", async () => {
  transactionQueries = null;
  const response = await handler({
    httpMethod: "POST",
    body: JSON.stringify(renewalInput()),
    headers: {},
  });

  assert.equal(response.statusCode, 401);
  assert.equal(transactionQueries, null);
});

test("finance overview reads the three schema tables and identifies renewed deposits", async () => {
  const response = await handler(event(undefined, "GET"));

  assert.equal(response.statusCode, 200);
  const queries = JSON.parse(response.body);
  assert.match(queries.accounts.text, /"FINANCE"\."ACCOUNT"/);
  assert.match(queries.deposits.text, /"FINANCE"\."DEPOSIT"/);
  assert.match(queries.deposits.text, /"FINANCE"\."WITHDRAWL"/);
  assert.match(queries.deposits.text, /EXISTS/);
  assert.match(queries.withdrawals.text, /"FINANCE"\."WITHDRAWL"/);
});
