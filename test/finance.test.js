const assert = require("node:assert/strict");
const Module = require("node:module");
const { test } = require("node:test");

process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
process.env.FINANCE_APP_PASSWORD = "test-password-long";
process.env.SESSION_SECRET = "test-session-secret-that-is-at-least-32-characters";

let transactionQueries;
let transactionResponse;
let sqlResponse = [];
let sqlResponseQueue = null;
let sqlQueries = [];
let sqlError;

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@neondatabase/serverless") {
    return {
      neon: () => {
        const sql = (strings, ...values) => {
          const query = {
            text: strings.join(" $parameter "),
            values,
            then: (resolve, reject) => (sqlError
              ? Promise.reject(sqlError)
              : Promise.resolve(sqlResponseQueue?.length
                ? sqlResponseQueue.shift()
                : sqlResponse)).then(resolve, reject),
          };
          sqlQueries.push(query);
          return query;
        };
        sql.transaction = async (queries) => {
          transactionQueries = queries;
          if (sqlError) throw sqlError;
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

function depositInput(overrides = {}) {
  return {
    action: "createDeposit",
    certificateNumber: "620504491",
    gicType: "CIBC Bonus Rate RRSP GIC",
    paymentFrequency: "At Maturity",
    interestRate: "4.15",
    issueDate: "2026-02-21",
    maturityDate: "2027-02-21",
    principalValue: "2489.91",
    projectedMaturityValue: "2593.52",
    redeemable: false,
    accountId: "3",
    fundingAccountId: "4",
    currentMaturityInstructions: "Renew both Principal and Interest",
    depositedToBankAccount: null,
    ...overrides,
  };
}

test("deposit creation saves the funding account without creating a transaction", async () => {
  sqlResponse = [{ depositId: 64 }];
  sqlQueries = [];

  const response = await handler(event(depositInput()));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), { depositId: 64 });
  assert.equal(sqlQueries.length, 1);
  assert.match(sqlQueries[0].text, /INSERT INTO "FINANCE"\."DEPOSIT"/);
  assert.match(sqlQueries[0].text, /"CERTIFICATE NUMBER"/);
  assert.match(sqlQueries[0].text, /security\/stock/);
  assert.match(sqlQueries[0].text, /deposit_account\.id/);
  assert.match(sqlQueries[0].text, /"ACCOUNT ID"/);
  assert.match(sqlQueries[0].text, /"DEPOSITED TO BANK ACCOUNT"/);
  assert.match(sqlQueries[0].text, /funding_account\.id/);
  assert.match(sqlQueries[0].text, /"FUNDING ACCOUNT ID"/);
  assert.doesNotMatch(sqlQueries[0].text, /INSERT INTO "FINANCE"\."TRANSACTIONS"/);
  assert.match(sqlQueries[0].text, /funding\."ACCOUNT HOLDER"/);
  assert.match(sqlQueries[0].text, /funding\."BANK NAME"/);
  assert.match(sqlQueries[0].text, /funding\."TYPE"/);
  assert.match(sqlQueries[0].text, /%chequing%/);
  assert.match(sqlQueries[0].text, /%saving%/);
  assert.ok(sqlQueries[0].values.includes(3));
  assert.ok(sqlQueries[0].values.includes(4));
  assert.ok(sqlQueries[0].values.includes("620504491"));
  assert.ok(sqlQueries[0].values.includes("2026-02-21"));
  assert.ok(sqlQueries[0].values.includes("2489.91"));
  assert.ok(sqlQueries[0].values.includes("At Maturity"));
  assert.ok(sqlQueries[0].values.includes(false));
});

test("security holdings can be added without interest or maturity values", async () => {
  sqlResponse = [{ depositId: 66 }];
  sqlQueries = [];

  const response = await handler(event(depositInput({
    certificateNumber: "VFV",
    gicType: "Vanguard S&P 500 ETF",
    interestRate: "",
    maturityDate: "",
    projectedMaturityValue: "",
    currentMaturityInstructions: null,
    depositedToBankAccount: null,
  })));

  assert.equal(response.statusCode, 201);
  assert.match(sqlQueries[0].text, /is_security/);
  assert.match(sqlQueries[0].text, /NOT deposit_account\.is_security/);
  assert.ok(sqlQueries[0].values.includes(null));
});

test("deposit creation validates and records a same-holder payout account id", async () => {
  sqlResponse = [{ depositId: 65 }];
  sqlQueries = [];

  const response = await handler(event(depositInput({
    currentMaturityInstructions: "Deposit both Principal and Interest into my CIBC account",
    depositedToBankAccount: "8",
  })));

  assert.equal(response.statusCode, 201);
  assert.match(sqlQueries[0].text, /destination_account\.id/);
  assert.match(sqlQueries[0].text, /destination\."ACCOUNT HOLDER"/);
  assert.match(sqlQueries[0].text, /destination\."BANK NAME"/);
  assert.match(sqlQueries[0].text, /destination\."TYPE"/);
  assert.match(sqlQueries[0].text, /%chequing%/);
  assert.match(sqlQueries[0].text, /%saving%/);
  assert.ok(sqlQueries[0].values.includes(8));
});

test("deposit creation requires a maturity payout account only for the CIBC instruction", async () => {
  sqlQueries = [];

  const response = await handler(event(depositInput({
    currentMaturityInstructions: "Deposit both Principal and Interest into my CIBC account",
  })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /same-holder chequing or savings account/);
  assert.equal(sqlQueries.length, 0);
});

test("deposit creation requires a funding account", async () => {
  sqlQueries = [];

  const response = await handler(event(depositInput({ fundingAccountId: undefined })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /account to fund this deposit/);
  assert.equal(sqlQueries.length, 0);
});

test("deposit creation rejects payout accounts for the renewal instruction", async () => {
  sqlQueries = [];

  const response = await handler(event(depositInput({
    depositedToBankAccount: "8",
  })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /only be set for the CIBC deposit instruction/);
  assert.equal(sqlQueries.length, 0);
});

test("deposit creation rejects a maturity date before the issue date", async () => {
  sqlQueries = [];

  const response = await handler(event(depositInput({
    maturityDate: "2026-02-20",
  })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /maturity date must be after/);
  assert.equal(sqlQueries.length, 0);
});

test("deposit creation rejects unsupported maturity instructions before insert", async () => {
  sqlQueries = [];

  const response = await handler(event(depositInput({
    currentMaturityInstructions: "Unexpected instruction",
  })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /current maturity instruction/);
  assert.equal(sqlQueries.length, 0);
});

test("transaction CSV import normalizes rows and records import metadata", async () => {
  sqlResponseQueue = [
    [{ id: 4, TYPE: "Chequing" }],
    [{ id: 101 }],
  ];
  transactionResponse = [
    [{ id: 4, TYPE: "Chequing" }],
    [{ id: 101 }],
    [],
    [{ id: 101 }],
    [{ importId: 101, insertedRows: 2, duplicateRows: 0 }],
  ];
  transactionQueries = null;
  sqlQueries = [];

  const response = await handler(event({
    action: "importTransactions",
    accountId: "4",
    fileName: "December.csv",
    rows: [
      {
        transactionDate: "2026-12-02",
        description: "Grocery store",
        amount: "25.5",
        direction: "Outcome",
        category: "",
        sourceId: "BANK-001",
      },
      {
        transactionDate: "2026-12-03",
        description: "Pay",
        amount: "2000.00",
        direction: "Income",
        sourceId: "",
      },
    ],
  }));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), {
    importId: 101,
    insertedRows: 2,
    duplicateRows: 0,
  });
  assert.equal(sqlQueries.length, 7);
  assert.match(sqlQueries[0].text, /SELECT id, "TYPE"/);
  assert.match(sqlQueries[1].text, /pg_get_serial_sequence/);
  assert.equal(transactionQueries.length, 5);
  assert.match(transactionQueries[0].text, /FOR UPDATE/);
  assert.match(transactionQueries[1].text, /INSERT INTO "FINANCE"\."TRANSACTION IMPORTS"/);
  assert.match(transactionQueries[2].text, /jsonb_to_recordset/);
  assert.match(transactionQueries[2].text, /"IMPORT KEY"/);
  assert.match(transactionQueries[2].text, /ON CONFLICT/);
  assert.match(transactionQueries[3].text, /UPDATE "FINANCE"\."TRANSACTION IMPORTS"/);
  assert.match(transactionQueries[4].text, /"ROWS INSERTED" AS "insertedRows"/);
  const payload = JSON.parse(transactionQueries[2].values.find((value) =>
    typeof value === "string" && value.includes('"transactionDate"')));
  assert.equal(payload[0].amount, "25.50");
  assert.equal(payload[0].category, "Uncategorized");
  assert.equal(payload[0].sourceId, "BANK-001");
  assert.equal(payload[1].direction, "Income");
  assert.equal(payload[0].importKey.length, 64);
  sqlResponseQueue = null;
  transactionResponse = null;
});

test("transaction CSV import accepts a Mastercard credit-card account", async () => {
  sqlResponseQueue = [
    [{ id: 47, TYPE: "CIBC MasterCard Credit Card" }],
    [{ id: 102 }],
  ];
  transactionResponse = [
    [{ id: 47, TYPE: "CIBC MasterCard Credit Card" }],
    [{ id: 102 }],
    [],
    [{ id: 102 }],
    [{ importId: 102, insertedRows: 1, duplicateRows: 0 }],
  ];
  transactionQueries = null;
  sqlQueries = [];

  const response = await handler(event({
    action: "importTransactions",
    accountId: "47",
    fileName: "card.csv",
    rows: [{
      transactionDate: "2026-12-02",
      description: "Grocery store",
      amount: "25.50",
      direction: "Outcome",
    }],
  }));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(sqlQueries[0].values, [47]);
  assert.equal(transactionQueries.length, 5);
  assert.ok(transactionQueries[1].values.includes(47));
  sqlResponseQueue = null;
  transactionResponse = null;
});

test("transaction CSV import explains missing and ineligible accounts", async () => {
  const importBody = {
    action: "importTransactions",
    accountId: "47",
    fileName: "statement.csv",
    rows: [{
      transactionDate: "2026-12-02",
      description: "Grocery store",
      amount: "25.50",
      direction: "Outcome",
    }],
  };

  sqlResponseQueue = [[]];
  sqlQueries = [];
  const missingResponse = await handler(event(importBody));
  assert.equal(missingResponse.statusCode, 404);
  assert.match(JSON.parse(missingResponse.body).error, /Account ID 47 was not found/);
  assert.equal(sqlQueries.length, 1);

  sqlResponseQueue = [[{ id: 47, TYPE: "RRSP" }]];
  sqlQueries = [];
  const ineligibleResponse = await handler(event(importBody));
  assert.equal(ineligibleResponse.statusCode, 409);
  assert.match(JSON.parse(ineligibleResponse.body).error, /type "RRSP"/);
  assert.equal(sqlQueries.length, 1);
  sqlResponseQueue = null;
});

test("transaction import rejects invalid rows before issuing SQL", async () => {
  sqlQueries = [];
  const response = await handler(event({
    action: "importTransactions",
    accountId: 4,
    fileName: "statement.csv",
    rows: [{
      transactionDate: "12/31/2026",
      description: "Purchase",
      amount: "-10.00",
      direction: "Outcome",
    }],
  }));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /invalid date, amount, direction/);
  assert.equal(sqlQueries.length, 0);
});

test("transaction categories can be updated for multiple selected rows", async () => {
  sqlQueries = [];
  sqlResponse = [{ matchedCount: 2, updatedCount: 2 }];
  const response = await handler(event({
    action: "updateTransactionCategories",
    transactionIds: ["21", 22],
    category: "Groceries",
  }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { updatedCount: 2, category: "Groceries" });
  assert.match(sqlQueries[0].text, /UPDATE "FINANCE"\."TRANSACTIONS"/);
  assert.match(sqlQueries[0].text, /"CATEGORY" =/);
  assert.ok(sqlQueries[0].values.includes("Groceries"));
  assert.ok(sqlQueries[0].values.includes("[21,22]"));
});

test("transaction category update rejects duplicate or invalid selections", async () => {
  for (const transactionIds of [[21, "21"], [true]]) {
    sqlQueries = [];
    const response = await handler(event({
      action: "updateTransactionCategories",
      transactionIds,
      category: "Groceries",
    }));

    assert.equal(response.statusCode, 400);
    assert.equal(sqlQueries.length, 0);
  }
});

test("transaction can match several same-account withdrawals", async () => {
  sqlQueries = [];
  sqlResponseQueue = [
    [{ id: 88, "ACCOUNT ID": 3, DIRECTION: "Income" }],
    [],
    [
      { id: 7, source_account_id: 9, certificate_number: "A" },
      { id: 8, source_account_id: 9, certificate_number: "B" },
    ],
    [],
  ];
  transactionResponse = [[], []];
  const response = await handler(event({
    action: "saveTransactionLinks",
    transactionId: 88,
    depositIds: [],
    withdrawalIds: [7, 8],
  }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { transactionId: 88, linkedCount: 2 });
  assert.equal(transactionQueries.length, 2);
  assert.match(transactionQueries[0].text, /DELETE FROM "FINANCE"\."TRANSACTION LINKS"/);
  assert.match(transactionQueries[1].text, /INSERT INTO "FINANCE"\."TRANSACTION LINKS"/);
  const insertedLinks = JSON.parse(transactionQueries[1].values[1]);
  assert.deepEqual(insertedLinks, [
    { "DEPOSIT ID": null, "WITHDRAWL ID": 7 },
    { "DEPOSIT ID": null, "WITHDRAWL ID": 8 },
  ]);
  sqlResponseQueue = null;
});

test("an Outcome transaction can be matched to one deposit", async () => {
  sqlQueries = [];
  sqlResponseQueue = [
    [{ id: 89, "ACCOUNT ID": 3, DIRECTION: "Outcome" }],
    [],
    [{ id: 44, source_account_id: 9, certificate_number: "C" }],
    [],
  ];
  transactionResponse = [[], []];
  const response = await handler(event({
    action: "saveTransactionLinks",
    transactionId: 89,
    depositIds: ["44"],
    withdrawalIds: [],
  }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { transactionId: 89, linkedCount: 1 });
  assert.deepEqual(JSON.parse(transactionQueries[1].values[1]), [
    { "DEPOSIT ID": 44, "WITHDRAWL ID": null },
  ]);
  sqlResponseQueue = null;
});

test("transaction direction must match the linked deposit or withdrawal", async () => {
  sqlQueries = [];
  sqlResponseQueue = [[{ id: 88, "ACCOUNT ID": 3, DIRECTION: "Outcome" }]];
  transactionQueries = null;
  const response = await handler(event({
    action: "saveTransactionLinks",
    transactionId: 88,
    depositIds: [],
    withdrawalIds: [7],
  }));

  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /Income transaction/);
  assert.equal(transactionQueries, null);
  sqlResponseQueue = null;
});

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
  assert.match(renewalSql, /INSERT INTO "FINANCE"\."DEPOSIT" \(\s*"CERTIFICATE NUMBER"/);
  assert.match(renewalSql, /INSERT INTO "FINANCE"\."WITHDRAWL" \(\s*"GIC"/);
  assert.match(renewalSql, /'Automatic renewal'/);
  assert.match(renewalSql, /"PRINCIPAL WITHDRAWN"/);
  assert.match(renewalSql, /"TOTAL WITHDRAWN"/);
  assert.match(renewalSql, /"PARTIAL REDEEM INDICATOR"/);
  assert.doesNotMatch(renewalSql, /INSERT INTO "FINANCE"\."TRANSACTIONS"/);
  assert.match(
    renewalSql,
    /source\.id,\s*source\."MATURITY DATE",\s*false,\s*source\."PRINCIPAL VALUE",\s*new_deposit\."PRINCIPAL VALUE",\s*'Automatic renewal'/
  );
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

function withdrawalInput(overrides = {}) {
  return {
    action: "withdrawDeposit",
    id: 15,
    withdrawalType: "partial",
    principalWithdrawn: "500.00",
    totalWithdrawn: "505.00",
    transactionDate: "2026-03-01",
    withdrawalPlan: "",
    destinationAccountId: 3,
    redeemable: true,
    ...overrides,
  };
}

test("partial withdrawal records the amounts and creates the proportional remainder deposit", async () => {
  transactionResponse = [[], [{ withdrawalId: 7, remainingDepositId: 36 }]];
  transactionQueries = null;

  const response = await handler(event(withdrawalInput()));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), {
    withdrawalId: 7,
    remainingDepositId: 36,
  });
  assert.equal(transactionQueries.length, 2);
  assert.match(transactionQueries[0].text, /pg_advisory_xact_lock/);
  const withdrawalSql = transactionQueries[1].text;
  assert.match(withdrawalSql, /"PARTIAL REDEEM INDICATOR"/);
  assert.match(withdrawalSql, /INSERT INTO "FINANCE"\."WITHDRAWL" \(\s*"GIC"/);
  assert.match(withdrawalSql, /INSERT INTO "FINANCE"\."DEPOSIT" \(\s*"CERTIFICATE NUMBER"/);
  assert.match(withdrawalSql, /"PRINCIPAL WITHDRAWN"/);
  assert.match(withdrawalSql, /"TOTAL WITHDRAWN"/);
  assert.match(withdrawalSql, /"WITHDRAWAL PLAN"/);
  assert.match(withdrawalSql, /"DESTINATION ACCOUNT ID"/);
  assert.doesNotMatch(withdrawalSql, /INSERT INTO "FINANCE"\."TRANSACTIONS"/);
  assert.match(withdrawalSql, /source\."DEPOSITED TO BANK ACCOUNT"::text = destination_account\.id::text/);
  assert.match(withdrawalSql, /destination_account\."TYPE"/);
  assert.match(withdrawalSql, /%chequing%/);
  assert.match(withdrawalSql, /%saving%/);
  assert.match(withdrawalSql, /%credit card%/);
  assert.match(withdrawalSql, /destination_account\."ACCOUNT HOLDER"/);
  assert.match(withdrawalSql, /destination_account\."BANK NAME"/);
  assert.match(withdrawalSql, /source_account\."TYPE".*RRSP/s);
  assert.match(withdrawalSql, /d\."GIC TYPE".*RRSP/s);
  assert.match(withdrawalSql, /ROUND\(/);
  assert.match(withdrawalSql, /source\."PROJECTED MATURITY VALUE"/);
  assert.match(withdrawalSql, /source\."PRINCIPAL VALUE" -/);
  assert.match(withdrawalSql, /WHERE w\."GIC" = d\.id\s*\)/);
  assert.ok(transactionQueries[1].values.includes("500.00"));
  assert.ok(transactionQueries[1].values.includes("505.00"));
  assert.ok(transactionQueries[1].values.includes(3));
});

test("full withdrawal records the full principal and does not create a remainder deposit", async () => {
  transactionResponse = [[], [{ withdrawalId: 8, remainingDepositId: null }]];

  const response = await handler(event(withdrawalInput({
    withdrawalType: "full",
    principalWithdrawn: "1000.00",
    totalWithdrawn: "1050.00",
  })));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), {
    withdrawalId: 8,
    remainingDepositId: null,
  });
  assert.ok(transactionQueries[1].values.includes(false));
  assert.match(transactionQueries[1].text, /WHERE .*boolean/);
});

test("combined full withdrawals write one row per deposit without creating a transaction", async () => {
  transactionResponse = [[], [], [{ withdrawalCount: 2 }]];
  transactionQueries = null;

  const response = await handler(event({
    action: "withdrawCombinedDeposits",
    deposits: [
      { id: 15, totalWithdrawn: "1050.00" },
      { id: 16, totalWithdrawn: "520.00" },
    ],
    transactionDate: "2026-03-01",
    withdrawalPlan: "HBP",
    destinationAccountId: "3",
  }));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), {
    withdrawalCount: 2,
  });
  assert.equal(transactionQueries.length, 3);
  assert.deepEqual(transactionQueries.slice(0, 2).map((query) => query.values), [
    [73104, 15],
    [73104, 16],
  ]);
  const combinedSql = transactionQueries[2].text;
  assert.match(combinedSql, /jsonb_to_recordset/);
  assert.match(combinedSql, /INSERT INTO "FINANCE"\."WITHDRAWL"/);
  assert.match(combinedSql, /INSERT INTO "FINANCE"\."WITHDRAWL" \(\s*"GIC"/);
  assert.match(combinedSql, /"DESTINATION ACCOUNT ID"/);
  assert.match(combinedSql, /source\."PRINCIPAL VALUE"/);
  assert.match(combinedSql, /false,/);
  assert.doesNotMatch(combinedSql, /INSERT INTO "FINANCE"\."TRANSACTIONS"/);
  assert.match(combinedSql, /HAVING COUNT\(\*\) = \(SELECT COUNT\(\*\) FROM requested\)/);
  assert.match(combinedSql, /COUNT\(DISTINCT source\."CERTIFICATE NUMBER"\) = COUNT\(\*\)/);
  assert.ok(transactionQueries[2].values.some((value) =>
    typeof value === "string" && value.includes('"totalWithdrawn":"1050.00"')));
  assert.ok(transactionQueries[2].values.some((value) =>
    typeof value === "string" && value.includes('"totalWithdrawn":"520.00"')));
  assert.ok(transactionQueries[2].values.includes("HBP"));
});

test("combined withdrawal accepts only full withdrawal input for multiple unique deposits", async () => {
  transactionQueries = null;

  const response = await handler(event({
    action: "withdrawCombinedDeposits",
    deposits: [{ id: 15, totalWithdrawn: "100.00" }],
    transactionDate: "2026-03-01",
    destinationAccountId: 3,
  }));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /between 2 and 50/);
  assert.equal(transactionQueries, null);
});

test("withdrawal requires a plan for a non-redeemable deposit", async () => {
  transactionQueries = null;

  const response = await handler(event(withdrawalInput({ redeemable: false })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /withdrawal plan/);
  assert.equal(transactionQueries, null);
});

test("withdrawal requires a plan for RRSP deposits even when redeemable", async () => {
  transactionQueries = null;

  const response = await handler(event(withdrawalInput({
    redeemable: true,
    gicType: "Redeemable RRSP GIC",
  })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /RRSP or non-redeemable/);
  assert.equal(transactionQueries, null);
});

test("non-redeemable withdrawal saves its selected plan", async () => {
  transactionResponse = [[], [{ withdrawalId: 9, remainingDepositId: null }]];
  transactionQueries = null;

  const response = await handler(event(withdrawalInput({
    withdrawalType: "full",
    principalWithdrawn: "1000.00",
    totalWithdrawn: "1000.00",
    redeemable: false,
    withdrawalPlan: "HBP",
  })));

  assert.equal(response.statusCode, 201);
  assert.ok(transactionQueries[1].values.includes("HBP"));
});

test("withdrawal requires a destination ACCOUNT id", async () => {
  transactionQueries = null;

  const response = await handler(event(withdrawalInput({ destinationAccountId: undefined })));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /destination account/);
  assert.equal(transactionQueries, null);
});

test("partial withdrawal rejects a principal equal to the full balance", async () => {
  transactionResponse = [[], []];
  transactionQueries = null;

  const response = await handler(event(withdrawalInput({
    principalWithdrawn: "1000.00",
  })));

  assert.equal(response.statusCode, 409);
  assert.ok(transactionQueries);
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

test("finance overview reads accounts, deposits, withdrawals, transactions, and matches", async () => {
  sqlQueries = [];
  sqlResponse = [];
  const response = await handler(event(undefined, "GET"));

  assert.equal(response.statusCode, 200);
  assert.equal(sqlQueries.length, 5);
  assert.match(sqlQueries[0].text, /"FINANCE"\."ACCOUNT"/);
  assert.match(sqlQueries[0].text, /"BANK NAME"/);
  assert.match(sqlQueries[0].text, /"ACCOUNT HOLDER"/);
  assert.match(sqlQueries[0].text, /"JOINT ACCOUNT"/);
  assert.match(sqlQueries[0].text, /"INITIAL BALANCE"/);
  assert.match(sqlQueries[1].text, /"FINANCE"\."DEPOSIT"/);
  assert.match(sqlQueries[1].text, /"FINANCE"\."WITHDRAWL"/);
  assert.match(sqlQueries[1].text, /account_holder/);
  assert.match(sqlQueries[1].text, /EXISTS/);
  assert.match(sqlQueries[2].text, /"FINANCE"\."WITHDRAWL"/);
  assert.match(sqlQueries[2].text, /account_holder/);
  assert.match(sqlQueries[1].text, /has_partial_withdrawal/);
  assert.match(sqlQueries[2].text, /"TOTAL WITHDRAWN"/);
  assert.match(sqlQueries[2].text, /"DESTINATION ACCOUNT ID"/);
  assert.match(sqlQueries[2].text, /d\."CERTIFICATE NUMBER" AS certificate_number/);
  assert.match(sqlQueries[3].text, /"FINANCE"\."TRANSACTIONS"/);
  assert.match(sqlQueries[3].text, /"ACCOUNT ID"/);
  assert.match(sqlQueries[3].text, /"CATEGORY"/);
  assert.match(sqlQueries[4].text, /"TRANSACTION LINKS"/);
  assert.deepEqual(JSON.parse(response.body).transactions, []);
  assert.deepEqual(JSON.parse(response.body).transactionLinks, []);
});

test("joint account creation inserts one record for each holder with shared account details", async () => {
  const accounts = [
    {
      id: 12,
      "BANK NAME": "CIBC",
      "ACCOUNT HOLDER": "Alex Example",
      "ACCOUNT NUMBER": "12345678",
      "JOINT ACCOUNT": true,
      "INITIAL BALANCE": "0.01",
    },
    {
      id: 13,
      "BANK NAME": "CIBC",
      "ACCOUNT HOLDER": "Sam Example",
      "ACCOUNT NUMBER": "12345678",
      "JOINT ACCOUNT": true,
      "INITIAL BALANCE": "0.01",
    },
  ];
  transactionResponse = [[], accounts];
  sqlQueries = [];

  const response = await handler(event({
    action: "createAccount",
    accountHolder: " Alex Example ",
    otherAccountHolder: " Sam Example ",
    bankName: " CIBC ",
    institutionNumber: "010",
    transitNumber: "12345",
    accountNumber: "12345678",
    type: "Chequing",
    jointAccount: true,
    initialBalance: "0.01",
  }));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), { accounts });
  assert.equal(transactionQueries.length, 2);
  assert.match(transactionQueries[0].text, /pg_advisory_xact_lock/);
  assert.match(transactionQueries[1].text, /INSERT INTO "FINANCE"\."ACCOUNT"/);
  assert.match(transactionQueries[1].text, /UNION ALL/);
  assert.match(transactionQueries[1].text, /FROM holders/);
  assert.match(transactionQueries[1].text, /WHERE NOT EXISTS/);
  assert.match(transactionQueries[1].text, /"ACCOUNT HOLDER"/);
  assert.match(transactionQueries[1].text, /"BANK NAME"/);
  assert.match(transactionQueries[1].text, /"JOINT ACCOUNT"/);
  assert.match(transactionQueries[1].text, /"INITIAL BALANCE"/);
  assert.deepEqual(transactionQueries[1].values, [
    "Alex Example",
    "Sam Example",
    true,
    "010",
    "12345",
    "12345678",
    "Chequing",
    "CIBC",
    true,
    "0.01",
    "CIBC",
    "12345678",
  ]);
});

test("joint account creation requires a second holder name", async () => {
  sqlQueries = [];

  const response = await handler(event({
    action: "createAccount",
    accountHolder: "Alex Example",
    bankName: "CIBC",
    institutionNumber: "010",
    accountNumber: "12345678",
    type: "Chequing",
    jointAccount: true,
    initialBalance: "100.00",
  }));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /other account holder's name/);
  assert.equal(sqlQueries.length, 0);
});

test("non-joint account creation inserts only the primary holder", async () => {
  const account = { id: 14, "ACCOUNT HOLDER": "Alex Example", "JOINT ACCOUNT": false };
  transactionResponse = [[], [account]];
  sqlQueries = [];

  const response = await handler(event({
    action: "createAccount",
    accountHolder: "Alex Example",
    bankName: "CIBC",
    institutionNumber: "010",
    accountNumber: "12345678",
    type: "Chequing",
    jointAccount: false,
    initialBalance: "100.00",
  }));

  assert.equal(response.statusCode, 201);
  assert.deepEqual(JSON.parse(response.body), { accounts: [account] });
  assert.ok(transactionQueries[1].values.includes(false));
  assert.ok(transactionQueries[1].values.includes("100.00"));
});

test("account creation rejects a duplicate bank account number", async () => {
  transactionResponse = [[], []];
  const response = await handler(event({
    action: "createAccount",
    accountHolder: "Alex Example",
    bankName: "CIBC",
    institutionNumber: "010",
    accountNumber: "12345678",
    type: "Chequing",
    jointAccount: false,
    initialBalance: "100.00",
  }));

  assert.equal(response.statusCode, 409);
  assert.match(JSON.parse(response.body).error, /already exists/);
  assert.match(transactionQueries[1].text, /existing\."ACCOUNT NUMBER"/);
});

test("account creation validates required details before inserting", async () => {
  sqlQueries = [];

  const response = await handler(event({
    action: "createAccount",
    accountHolder: "",
    bankName: "CIBC",
    institutionNumber: "010",
    accountNumber: "12345678",
    type: "Chequing",
    jointAccount: false,
    initialBalance: "100.00",
  }));

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).error, /accountHolder is required/);
  assert.equal(sqlQueries.length, 0);
});

test("missing account detail columns report the required Neon migration", async () => {
  sqlError = Object.assign(new Error('column "ACCOUNT HOLDER" does not exist'), { code: "42703" });
  transactionResponse = [];
  const response = await handler(event({
    action: "createAccount",
    accountHolder: "Alex Example",
    bankName: "CIBC",
    institutionNumber: "010",
    accountNumber: "12345678",
    type: "Chequing",
    jointAccount: false,
    initialBalance: "100.00",
  }));
  sqlError = undefined;

  assert.equal(response.statusCode, 500);
  assert.match(JSON.parse(response.body).error, /001_add_account_details\.sql/);
});

test("not-null database errors identify the required account column", async () => {
  sqlError = Object.assign(
    new Error('null value in column "TRANSIT NUMBER" of relation "ACCOUNT" violates not-null constraint'),
    { code: "23502" },
  );
  transactionResponse = [];
  const response = await handler(event({
    action: "createAccount",
    accountHolder: "Alex Example",
    bankName: "CIBC",
    institutionNumber: "010",
    accountNumber: "12345678",
    type: "Chequing",
    jointAccount: false,
    initialBalance: "100.00",
  }));
  sqlError = undefined;

  assert.equal(response.statusCode, 500);
  assert.match(JSON.parse(response.body).error, /"TRANSIT NUMBER"/);
});
