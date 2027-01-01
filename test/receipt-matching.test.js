const assert = require("node:assert/strict");
const { test } = require("node:test");
const { matchingTransactions } = require("../public/receipt-matching");

test("receipt matching keeps merchant and amount matches despite delayed card posting", () => {
  const receipt = {
    id: 4,
    "ACCOUNT ID": 15,
    MERCHANT: "Shell Canada",
    "RECEIPT DATE": "2026-12-19",
    TOTAL: "9.08",
  };
  const transaction = {
    id: 71,
    "ACCOUNT ID": 15,
    DIRECTION: "Outcome",
    "TRANSACTION DATE": "2027-01-10",
    AMOUNT: "9.08",
    DESCRIPTION: "SHELL C21987 RICHMOND HILL, ON 5268********5458",
    account_number: "5268123456785458",
  };

  const candidates = matchingTransactions([transaction], [], [], receipt);

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].transaction.id, 71);
  assert.equal(candidates[0].suggested, true);
  assert.deepEqual(candidates[0].reasons, [
    "exact amount",
    "merchant matches",
    "card digits match",
    "date within 45 days",
  ]);
});

test("receipt matching excludes other accounts, non-purchases, and already-linked transactions", () => {
  const receipt = { id: 4, "ACCOUNT ID": 15, MERCHANT: "Shell", TOTAL: "9.08" };
  const transactions = [
    { id: 71, "ACCOUNT ID": 15, DIRECTION: "Outcome", AMOUNT: "9.08", DESCRIPTION: "SHELL" },
    { id: 72, "ACCOUNT ID": 16, DIRECTION: "Outcome", AMOUNT: "9.08", DESCRIPTION: "SHELL" },
    { id: 73, "ACCOUNT ID": 15, DIRECTION: "Income", AMOUNT: "9.08", DESCRIPTION: "SHELL" },
    { id: 74, "ACCOUNT ID": 15, DIRECTION: "Outcome", AMOUNT: "9.08", DESCRIPTION: "SHELL" },
    { id: 75, "ACCOUNT ID": 15, DIRECTION: "Outcome", AMOUNT: "9.08", DESCRIPTION: "SHELL" },
  ];
  const transactionLinks = [{ "TRANSACTION ID": 74 }];
  const receipts = [{ id: 5, "TRANSACTION ID": 75 }];

  const candidates = matchingTransactions(transactions, transactionLinks, receipts, receipt);

  assert.deepEqual(candidates.map(({ transaction }) => transaction.id), [71]);
});
