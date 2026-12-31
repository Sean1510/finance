const assert = require("node:assert/strict");
const { test } = require("node:test");
const { directionFromSignedAmount, parseCSV } = require("../public/csv");

test("signed CSV amounts infer account-aware transaction directions", () => {
  assert.equal(directionFromSignedAmount(12, false), "Income");
  assert.equal(directionFromSignedAmount(-12, false), "Outcome");
  assert.equal(directionFromSignedAmount(12, true), "Outcome");
  assert.equal(directionFromSignedAmount(-12, true), "Income");
  assert.equal(directionFromSignedAmount(0, true), null);
});

test("CSV parser supports commas, escaped quotes, and embedded newlines", () => {
  const rows = parseCSV('\uFEFFDate,Description,Amount\r\n2026-12-01,"Market, ""Fresh""\nShop",-12.50\r\n');

  assert.deepEqual(rows, [
    ["Date", "Description", "Amount"],
    ["2026-12-01", 'Market, "Fresh"\nShop', "-12.50"],
  ]);
});

test("CSV parser rejects inconsistent rows and unclosed quoted fields", () => {
  assert.throws(() => parseCSV("Date,Amount\n2026-12-01"), /same number of columns/);
  assert.throws(() => parseCSV('Date,Description\n2026-12-01,"missing end'), /unclosed quoted field/);
});
