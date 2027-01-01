const API_URL = "/.netlify/functions/finance";
const AUTH_URL = "/.netlify/functions/auth";
const RECEIPTS_API_URL = "/.netlify/functions/receipts";
const state = {
  accounts: [],
  deposits: [],
  withdrawals: [],
  transactions: [],
  transactionLinks: [],
  selectedTransactionIds: [],
  selectedTransaction: null,
  pendingTransactionLinkIds: [],
  selectedReceiptMatchTransaction: null,
  pendingReceiptMatchId: null,
  receipts: [],
  expenses: [],
  selectedDeposit: null,
  selectedWithdrawalDeposit: null,
  selectedDepositIds: [],
  selectedReceipt: null,
  pendingCsv: null,
  receiptPollTimer: null,
  receiptUploadSessionId: null,
  expenseMonthInitialized: false,
};

const elements = {
  accountsHead: document.querySelector("#accounts-head"),
  accountsBody: document.querySelector("#accounts-body"),
  accountsMeta: document.querySelector("#accounts-meta"),
  depositsHead: document.querySelector("#deposits-head"),
  depositBody: document.querySelector("#deposits-body"),
  depositMeta: document.querySelector("#deposit-meta"),
  withdrawalsHead: document.querySelector("#withdrawals-head"),
  withdrawalBody: document.querySelector("#withdrawals-body"),
  withdrawalMeta: document.querySelector("#withdrawal-meta"),
  transactionsHead: document.querySelector("#transactions-head"),
  transactionsBody: document.querySelector("#transactions-body"),
  transactionMeta: document.querySelector("#transaction-meta"),
  transactionBulkCategory: document.querySelector("#transaction-bulk-category"),
  transactionCategoryUpdate: document.querySelector("#update-transaction-categories"),
  transactionSelectVisible: document.querySelector("#select-visible-transactions"),
  transactionSelectedCount: document.querySelector("#transaction-selected-count"),
  transactionLinkDialog: document.querySelector("#transaction-link-dialog"),
  transactionLinkForm: document.querySelector("#transaction-link-form"),
  transactionLinkError: document.querySelector("#transaction-link-error"),
  transactionLinkDetails: document.querySelector("#transaction-link-details"),
  transactionLinkSearch: document.querySelector("#transaction-link-search"),
  transactionLinkOptions: document.querySelector("#transaction-link-options"),
  transactionLinkSummary: document.querySelector("#transaction-link-summary"),
  transactionReceiptDialog: document.querySelector("#transaction-receipt-dialog"),
  transactionReceiptForm: document.querySelector("#transaction-receipt-form"),
  transactionReceiptError: document.querySelector("#transaction-receipt-error"),
  transactionReceiptDetails: document.querySelector("#transaction-receipt-details"),
  transactionReceiptSearch: document.querySelector("#transaction-receipt-search"),
  transactionReceiptOptions: document.querySelector("#transaction-receipt-options"),
  transactionReceiptSummary: document.querySelector("#transaction-receipt-summary"),
  expenseItemsHead: document.querySelector("#expense-items-head"),
  expenseItemsBody: document.querySelector("#expense-items-body"),
  receiptsHead: document.querySelector("#receipts-head"),
  receiptsBody: document.querySelector("#receipts-body"),
  receiptMeta: document.querySelector("#receipt-meta"),
  expenseItemsMeta: document.querySelector("#expense-items-meta"),
  receiptsCount: document.querySelector("#receipts-count"),
  expenseTotal: document.querySelector("#expense-total"),
  expenseItemCount: document.querySelector("#expense-item-count"),
  expenseItemTotal: document.querySelector("#expense-item-total"),
  receiptReviewCount: document.querySelector("#receipt-review-count"),
  expenseCategoriesBody: document.querySelector("#expense-categories-body"),
  expenseMonth: document.querySelector("#expense-month"),
  totalPrincipal: document.querySelector("#total-principal"),
  openDepositCount: document.querySelector("#open-deposit-count"),
  accountCount: document.querySelector("#account-count"),
  nextMaturity: document.querySelector("#next-maturity"),
  nextMaturityNote: document.querySelector("#next-maturity-note"),
  error: document.querySelector("#page-error"),
  dialog: document.querySelector("#renew-dialog"),
  form: document.querySelector("#renew-form"),
  formError: document.querySelector("#form-error"),
  depositDialog: document.querySelector("#deposit-dialog"),
  depositForm: document.querySelector("#deposit-form"),
  depositFormError: document.querySelector("#deposit-form-error"),
  depositAccountSelect: document.querySelector("#deposit-account-id"),
  depositFundingSelect: document.querySelector("#deposit-funding-account"),
  depositFundingNote: document.querySelector("#deposit-funding-note"),
  depositFrequencySelect: document.querySelector("#deposit-payment-frequency"),
  depositFrequencyOtherField: document.querySelector("#deposit-frequency-other-field"),
  depositFrequencyOtherInput: document.querySelector("#deposit-payment-frequency-other"),
  depositMaturityInstruction: document.querySelector("#deposit-maturity-instruction"),
  depositDestinationField: document.querySelector("#deposit-destination-field"),
  depositDestinationSelect: document.querySelector("#deposit-destination-account"),
  depositDestinationNote: document.querySelector("#deposit-destination-note"),
  depositInterestRateField: document.querySelector("#deposit-interest-rate-field"),
  depositMaturityDateField: document.querySelector("#deposit-maturity-date-field"),
  depositProjectedValueField: document.querySelector("#deposit-projected-value-field"),
  depositMaturityInstructionField: document.querySelector("#deposit-maturity-instruction-field"),
  withdrawDialog: document.querySelector("#withdraw-dialog"),
  withdrawForm: document.querySelector("#withdraw-form"),
  withdrawFormError: document.querySelector("#withdraw-form-error"),
  withdrawalDestinationSelect: document.querySelector('[name="destinationAccountId"]'),
  withdrawalDestinationNote: document.querySelector("#withdrawal-destination-note"),
  withdrawalType: document.querySelectorAll('[name="withdrawalType"]'),
  withdrawalPlanField: document.querySelector("#withdrawal-plan-field"),
  withdrawalPlanInput: document.querySelector('[name="withdrawalPlan"]'),
  withdrawalTotalInput: document.querySelector('[name="totalWithdrawn"]'),
  combineWithdrawDialog: document.querySelector("#combine-withdraw-dialog"),
  combineWithdrawForm: document.querySelector("#combine-withdraw-form"),
  combineWithdrawError: document.querySelector("#combine-withdraw-form-error"),
  combineWithdrawItems: document.querySelector("#combine-withdraw-items"),
  combineWithdrawDestination: document.querySelector("#combined-withdraw-destination"),
  combineWithdrawDestinationNote: document.querySelector("#combined-withdraw-destination-note"),
  combineWithdrawPlanField: document.querySelector("#combined-withdraw-plan-field"),
  combineWithdrawPlanInput: document.querySelector('#combine-withdraw-form [name="withdrawalPlan"]'),
  accountDialog: document.querySelector("#account-dialog"),
  accountForm: document.querySelector("#account-form"),
  accountFormError: document.querySelector("#account-form-error"),
  transactionImportDialog: document.querySelector("#transaction-import-dialog"),
  transactionImportForm: document.querySelector("#transaction-import-form"),
  transactionImportError: document.querySelector("#transaction-import-error"),
  transactionImportAccount: document.querySelector("#transaction-import-account"),
  transactionCsvFile: document.querySelector("#transaction-csv-file"),
  transactionMapping: document.querySelector("#transaction-mapping"),
  transactionImportPreview: document.querySelector("#transaction-import-preview"),
  transactionImportSubmit: document.querySelector("#submit-transaction-import"),
  receiptUploadDialog: document.querySelector("#receipt-upload-dialog"),
  receiptUploadForm: document.querySelector("#receipt-upload-form"),
  receiptUploadAccount: document.querySelector("#receipt-upload-account"),
  receiptUploadError: document.querySelector("#receipt-upload-error"),
  receiptQrResult: document.querySelector("#receipt-qr-result"),
  receiptQrImage: document.querySelector("#receipt-qr-image"),
  receiptQrExpiration: document.querySelector("#receipt-qr-expiration"),
  receiptUploadLink: document.querySelector("#receipt-upload-link"),
  receiptReviewDialog: document.querySelector("#receipt-review-dialog"),
  receiptReviewForm: document.querySelector("#receipt-review-form"),
  receiptReviewError: document.querySelector("#receipt-review-error"),
  receiptReviewImage: document.querySelector("#receipt-review-image"),
  receiptReviewPdf: document.querySelector("#receipt-review-pdf"),
  receiptReviewFileLink: document.querySelector("#receipt-review-file-link"),
  receiptExpenseLines: document.querySelector("#receipt-expense-lines"),
  receiptTransactionMatch: document.querySelector("#receipt-transaction-match"),
  toast: document.querySelector("#toast"),
};
const loginScreen = document.querySelector("#login-screen");
const loginForm = document.querySelector("#login-form");
const loginError = document.querySelector("#login-error");
const jointAccountCheckbox = elements.accountForm.elements.namedItem("jointAccount");
const jointHolderField = document.querySelector("#joint-holder-field");
const otherAccountHolderInput = elements.accountForm.elements.namedItem("otherAccountHolder");
const EXPENSE_CATEGORIES = [
  "Housing",
  "Utilities",
  "Groceries",
  "Dining",
  "Transportation",
  "Healthcare",
  "Insurance",
  "Shopping",
  "Education",
  "Childcare",
  "Entertainment",
  "Travel",
  "Personal care",
  "Debt/loan payment",
  "Fees/interest",
  "Other",
];

const moneyFormatter = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "CAD",
  minimumFractionDigits: 2,
});
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

async function readApiResponse(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    if (/^\s*</.test(text)) {
      throw new Error(
        `The finance API returned an HTML page (HTTP ${response.status}). Run or deploy this app through Netlify so its functions are available.`,
      );
    }
    throw new Error(`The finance API returned an unreadable response (HTTP ${response.status}).`);
  }
}

function amount(value) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? moneyFormatter.format(numeric) : "—";
}

function dateText(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

function addOneYear(value) {
  const [year, month, day] = String(value).slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "";
  const date = new Date(Date.UTC(year + 1, month - 1, day));
  if (date.getUTCMonth() !== month - 1) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

function accountLabel(deposit) {
  const parts = [deposit.bank_name, deposit.account_number].filter(Boolean);
  return parts.length ? parts.join(" · ") : (deposit.account_type || "Account unavailable");
}

function bankLogo(bankName) {
  const name = String(bankName || "").trim();
  const normalized = name.toLowerCase();
  const brands = [
    { match: /\bcibc\b|canadian imperial/, mark: "CIBC", className: "bank-logo-cibc", logo: "/images/cibc-logo.png" },
    { match: /\brbc\b|royal bank/, mark: "RBC", className: "bank-logo-rbc" },
    { match: /\btd\b|toronto-dominion/, mark: "TD", className: "bank-logo-td" },
    { match: /\bbmo\b|bank of montreal/, mark: "BMO", className: "bank-logo-bmo" },
    { match: /scotia|bank of nova scotia/, mark: "S", className: "bank-logo-scotia", logo: "/images/scotiabank-logo.png" },
    { match: /national bank|banque nationale/, mark: "N", className: "bank-logo-national" },
    { match: /tangerine/, mark: "T", className: "bank-logo-tangerine" },
    { match: /\beq bank\b|\beq\b/, mark: "EQ", className: "bank-logo-eq" },
    { match: /simplii/, mark: "S", className: "bank-logo-simplii" },
    { match: /desjardins/, mark: "D", className: "bank-logo-desjardins" },
  ];
  const brand = brands.find((entry) => entry.match.test(normalized));
  if (brand?.logo) {
    return `<img class="bank-logo-image ${brand.className}" src="${brand.logo}" alt="${escapeHtml(name)} logo">`;
  }
  const mark = brand ? brand.mark : name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "B";
  const className = brand ? brand.className : "bank-logo-generic";
  return `<span class="bank-logo ${className}" role="img" aria-label="${escapeHtml(name || "Bank")} logo">${escapeHtml(mark)}</span>`;
}

function openDeposits() {
  return state.deposits.filter((deposit) =>
    !deposit.has_withdrawal && !deposit.has_partial_withdrawal);
}

function isSecurityStockAccount(account) {
  return /^security\/stock(?:\s*-\s*|$)/i.test(String(account?.TYPE || "").trim());
}

function depositNeedsWithdrawalPlan(deposit) {
  return deposit.REDEEMABLE !== true ||
    /rrsp/i.test(String(deposit.account_type || "")) ||
    /rrsp/i.test(String(deposit["GIC TYPE"] || ""));
}

function renderMetrics() {
  const open = openDeposits();
  const principal = open.reduce((sum, deposit) => sum + (Number(deposit["PRINCIPAL VALUE"]) || 0), 0);
  elements.totalPrincipal.textContent = amount(principal);
  elements.openDepositCount.textContent = `${open.length} open ${open.length === 1 ? "deposit" : "deposits"}`;
  elements.accountCount.textContent = String(state.accounts.length);

  const future = open
    .filter((deposit) => deposit["MATURITY DATE"])
    .sort((left, right) => String(left["MATURITY DATE"]).localeCompare(String(right["MATURITY DATE"])));
  if (future.length) {
    elements.nextMaturity.textContent = dateText(future[0]["MATURITY DATE"]);
    elements.nextMaturityNote.textContent = `${future[0]["GIC TYPE"] || "Deposit"}${future.length > 1 ? ` · ${future.length - 1} more` : ""}`;
  } else {
    elements.nextMaturity.textContent = "No dates yet";
    elements.nextMaturityNote.textContent = "Based on open deposits";
  }
  updateDepositActionButtons();
}

function bankCell(bankName) {
  const label = bankName || "Unknown bank";
  return `<span class="bank-account-cell">${bankLogo(label)}<span>${escapeHtml(label)}</span></span>`;
}

function transactionLinksFor(transactionId) {
  return state.transactionLinks.filter((link) =>
    Number(link["TRANSACTION ID"]) === Number(transactionId));
}

function renderTransactionMatchCell(transaction) {
  const links = transactionLinksFor(transaction.id);
  const receipt = state.receipts.find((entry) =>
    Number(entry["TRANSACTION ID"]) === Number(transaction.id));
  const label = links.length
    ? links.map((link) => link["DEPOSIT ID"]
      ? `Deposit ${link.certificate_number || `#${link["DEPOSIT ID"]}`}`
      : `Withdrawal ${link.certificate_number || `#${link.withdrawal_deposit_id || "—"}`}`).join(", ")
    : receipt
      ? `Receipt · ${receipt.MERCHANT || receipt["FILE NAME"] || `#${receipt.id}`}`
      : "Unmatched";
  const activityButton = links.length || !receipt
    ? `<button class="button-secondary transaction-match-button" type="button" title="${links.length ? "Edit activity match" : "Match deposit or withdrawal"}" aria-label="${links.length ? "Edit activity match" : "Match deposit or withdrawal"}" data-match-transaction="${escapeHtml(transaction.id)}"><span aria-hidden="true">⇄</span> Activity</button>`
    : "";
  const receiptButton = transaction.DIRECTION === "Outcome" && !links.length
    ? `<button class="button-secondary transaction-match-button" type="button" title="${receipt ? "Edit receipt match" : "Match a receipt"}" aria-label="${receipt ? "Edit receipt match" : "Match a receipt"}" data-match-receipt-transaction="${escapeHtml(transaction.id)}"><span aria-hidden="true">▤</span> Receipt</button>`
    : "";
  return `<span class="transaction-match-cell"><span class="match-status">${escapeHtml(label)}</span><span class="transaction-match-actions">${activityButton}${receiptButton}</span></span>`;
}

function merchantTokens(value) {
  const ignored = new Set([
    "canada", "canadian", "inc", "ltd", "limited", "corp", "corporation",
    "store", "location", "online", "purchase", "debit", "credit", "visa",
    "mastercard", "mc", "ca", "on", "ontario",
  ]);
  return new Set(String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !ignored.has(token)));
}

function receiptMerchantCoverage(merchant, description) {
  const merchantWords = merchantTokens(merchant);
  if (!merchantWords.size) return 0;
  const descriptionWords = merchantTokens(description);
  let matches = 0;
  for (const word of merchantWords) {
    if (descriptionWords.has(word)) matches += 1;
  }
  return matches / merchantWords.size;
}

function transactionCardSuffixMatches(transaction) {
  const maskedDigits = String(transaction.DESCRIPTION || "")
    .match(/\b(\d{4})\*{3,}(\d{4})\b/);
  const accountDigits = String(transaction.account_number || "").replace(/\D/g, "");
  return Boolean(maskedDigits && accountDigits.length >= 8 &&
    accountDigits.startsWith(maskedDigits[1]) &&
    accountDigits.endsWith(maskedDigits[2]));
}

function receiptMatchCandidate(transaction, receipt) {
  const receiptDateText = String(receipt["RECEIPT DATE"] || "").slice(0, 10);
  const transactionDateText = String(transaction["TRANSACTION DATE"] || "").slice(0, 10);
  const receiptDate = receiptDateText
    ? new Date(`${receiptDateText}T00:00:00.000Z`).getTime()
    : null;
  const transactionDate = transactionDateText
    ? new Date(`${transactionDateText}T00:00:00.000Z`).getTime()
    : null;
  const dayDifference = receiptDate !== null && transactionDate !== null
    ? Math.abs(transactionDate - receiptDate) / (24 * 60 * 60 * 1000)
    : null;
  const receiptTotal = Number(receipt.TOTAL);
  const hasTotal = receipt.TOTAL !== null && receipt.TOTAL !== undefined &&
    receipt.TOTAL !== "" && Number.isFinite(receiptTotal);
  const amountDifference = hasTotal
    ? Math.abs(Math.round(Number(transaction.AMOUNT) * 100) -
      Math.round(receiptTotal * 100)) / 100
    : null;
  const merchantCoverage = receiptMerchantCoverage(
    receipt.MERCHANT,
    transaction.DESCRIPTION,
  );
  const cardSuffixMatches = transactionCardSuffixMatches(transaction);
  let score = 0;
  const reasons = [];
  if (amountDifference !== null) {
    if (amountDifference === 0) {
      score += 50;
      reasons.push("exact amount");
    } else if (amountDifference <= 0.05) {
      score += 40;
      reasons.push("amount within $0.05");
    } else if (amountDifference <= 1) {
      score += 28;
      reasons.push("amount within $1");
    } else if (amountDifference <= 5) {
      score += 15;
      reasons.push("amount within $5");
    }
  }
  if (merchantCoverage > 0) {
    score += Math.round(30 * merchantCoverage);
    reasons.push(merchantCoverage === 1 ? "merchant matches" : "merchant partly matches");
  }
  if (cardSuffixMatches) {
    score += 10;
    reasons.push("card digits match");
  }
  if (dayDifference !== null) {
    if (dayDifference <= 3) {
      score += 15;
      reasons.push("date within 3 days");
    } else if (dayDifference <= 14) {
      score += 10;
      reasons.push("date within 14 days");
    } else if (dayDifference <= 45) {
      score += 3;
      reasons.push("date within 45 days");
    }
  }
  return {
    receipt,
    score,
    dayDifference,
    amountDifference,
    merchantCoverage,
    cardSuffixMatches,
    reasons,
    searchText: [
      receipt.MERCHANT,
      receipt["FILE NAME"],
      receipt["RECEIPT DATE"],
      receipt.TOTAL,
      receipt.STATUS,
    ].join(" ").toLowerCase(),
  };
}

function renderTransactionReceiptOptions() {
  const transaction = state.selectedReceiptMatchTransaction;
  if (!transaction) return;
  const search = elements.transactionReceiptSearch.value.trim().toLowerCase();
  const candidates = state.receipts
    .filter((receipt) =>
      String(receipt["ACCOUNT ID"]) === String(transaction["ACCOUNT ID"]))
    .map((receipt) => receiptMatchCandidate(transaction, receipt))
    .filter((candidate) => !search || candidate.searchText.includes(search))
    .sort((left, right) =>
      right.score - left.score ||
      (left.amountDifference ?? Number.POSITIVE_INFINITY) -
        (right.amountDifference ?? Number.POSITIVE_INFINITY) ||
      (left.dayDifference ?? Number.POSITIVE_INFINITY) -
        (right.dayDifference ?? Number.POSITIVE_INFINITY) ||
      Number(right.receipt.id) - Number(left.receipt.id))
    .slice(0, 50);

  const noneChecked = state.pendingReceiptMatchId === null;
  const noneOption = `
    <label class="transaction-link-option">
      <input type="radio" name="receipt-match-choice" value="" ${noneChecked ? "checked" : ""}>
      <span><strong>Do not match a receipt</strong><small>Clear any existing receipt match for this transaction.</small></span>
    </label>`;
  const receiptOptions = candidates.map((candidate) => {
    const receipt = candidate.receipt;
    const alreadyMatched = Boolean(receipt["TRANSACTION ID"]) &&
      Number(receipt["TRANSACTION ID"]) !== Number(transaction.id);
    const title = receipt.MERCHANT || receipt["FILE NAME"] || `Receipt #${receipt.id}`;
    const meta = [
      dateText(receipt["RECEIPT DATE"]),
      amount(receipt.TOTAL),
      receipt.STATUS || "Needs review",
    ].join(" · ");
    const scoreLabel = candidate.score >= 65
      ? "Strong suggestion"
      : candidate.score >= 35
        ? "Possible match"
        : "Manual review";
    const reasons = candidate.reasons.length
      ? candidate.reasons.join(" · ")
      : "No amount, merchant, or date details to compare yet";
    const checked = Number(receipt.id) === state.pendingReceiptMatchId;
    return `
      <label class="transaction-link-option ${candidate.score >= 65 ? "suggested" : ""}">
        <input type="radio" name="receipt-match-choice" value="${escapeHtml(receipt.id)}" ${checked ? "checked" : ""} ${alreadyMatched ? "disabled" : ""}>
        <span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(meta)} · ${escapeHtml(reasons)}</small></span>
        <span class="transaction-link-badge">${alreadyMatched ? "Already matched" : scoreLabel}</span>
      </label>`;
  }).join("");
  elements.transactionReceiptOptions.innerHTML = candidates.length
    ? `${noneOption}${receiptOptions}`
    : `${noneOption}<p class="empty-cell">No receipts found for this account.</p>`;
  updateTransactionReceiptSummary();
}

function updateTransactionReceiptSummary() {
  if (state.pendingReceiptMatchId === null) {
    elements.transactionReceiptSummary.textContent =
      "No receipt selected. Saving will remove any existing receipt match.";
    return;
  }
  const receipt = state.receipts.find((entry) =>
    Number(entry.id) === state.pendingReceiptMatchId);
  elements.transactionReceiptSummary.textContent = receipt
    ? `Selected: ${receipt.MERCHANT || receipt["FILE NAME"] || `Receipt #${receipt.id}`} · ${amount(receipt.TOTAL)}`
    : "Select a receipt to match.";
}

function openTransactionReceiptMatch(transaction) {
  if (transaction.DIRECTION !== "Outcome") return;
  if (transactionLinksFor(transaction.id).length) {
    showToast("Clear the deposit or withdrawal match before matching a receipt.", true);
    return;
  }
  state.selectedReceiptMatchTransaction = transaction;
  const receipt = state.receipts.find((entry) =>
    Number(entry["TRANSACTION ID"]) === Number(transaction.id));
  state.pendingReceiptMatchId = receipt ? Number(receipt.id) : null;
  elements.transactionReceiptError.hidden = true;
  elements.transactionReceiptSearch.value = "";
  elements.transactionReceiptDetails.textContent =
    `${dateText(transaction["TRANSACTION DATE"])} · ${amount(transaction.AMOUNT)} · ${transaction.DESCRIPTION || "Outcome"} · ${transaction.bank_name || "Bank"} ${maskedAccountNumber(transaction.account_number)}. Choose a receipt for this account.`;
  renderTransactionReceiptOptions();
  elements.transactionReceiptDialog.showModal();
}

function transactionLinkCandidate(transaction, record, type) {
  const recordDate = type === "deposit"
    ? record["ISSUE DATE"]
    : record["TRANSACTION DATE"];
  const recordAmount = type === "deposit"
    ? record["PRINCIPAL VALUE"]
    : record["TOTAL WITHDRAWN"];
  const sourceAccountId = type === "deposit"
    ? record["FUNDING ACCOUNT ID"]
    : record["DESTINATION ACCOUNT ID"];
  const dateMatches = String(recordDate || "").slice(0, 10) ===
    String(transaction["TRANSACTION DATE"] || "").slice(0, 10);
  const amountMatches = Number(recordAmount) === Number(transaction.AMOUNT);
  const accountMatches = sourceAccountId !== null && sourceAccountId !== undefined &&
    String(sourceAccountId) === String(transaction["ACCOUNT ID"]);
  const link = state.transactionLinks.find((entry) =>
    Number(type === "deposit" ? entry["DEPOSIT ID"] : entry["WITHDRAWL ID"]) === Number(record.id));
  const linkedElsewhere = link &&
    Number(link["TRANSACTION ID"]) !== Number(transaction.id);
  const title = type === "deposit"
    ? `${record["GIC TYPE"] || "Deposit"} Certificate ${record["CERTIFICATE NUMBER"] || "—"}`
    : `${record.certificate_type || "Withdrawal"} Certificate ${record.certificate_number || "—"}`;
  const status = linkedElsewhere
    ? "Already matched"
    : dateMatches && amountMatches
      ? accountMatches ? "Suggested · date, amount, and account match" : "Suggested · date and amount match"
      : "";
  const score = (dateMatches ? 2 : 0) + (amountMatches ? 2 : 0) + (accountMatches ? 1 : 0);
  return {
    id: Number(record.id),
    type,
    date: recordDate,
    amount: recordAmount,
    title,
    accountMatches,
    linkedElsewhere: Boolean(linkedElsewhere),
    checked: state.pendingTransactionLinkIds.includes(Number(record.id)),
    score,
    status,
    searchText: `${title} ${recordDate || ""} ${recordAmount || ""}`.toLowerCase(),
  };
}

function updateTransactionLinkSummary() {
  const transaction = state.selectedTransaction;
  if (!transaction) return;
  const records = transaction.DIRECTION === "Outcome" ? state.deposits : state.withdrawals;
  const amountKey = transaction.DIRECTION === "Outcome"
    ? "PRINCIPAL VALUE"
    : "TOTAL WITHDRAWN";
  const selected = records.filter((record) =>
    state.pendingTransactionLinkIds.includes(Number(record.id)));
  const recordTotal = selected.reduce((sum, record) =>
    sum + Number(record[amountKey] || 0), 0);
  const expectedTotal = Number(transaction.AMOUNT);
  elements.transactionLinkSummary.textContent = selected.length
    ? `${selected.length} record${selected.length === 1 ? "" : "s"} selected · ${amount(recordTotal)} total vs ${amount(expectedTotal)} bank transaction${Math.abs(recordTotal - expectedTotal) > 0.005 ? " · totals differ (manual matches are allowed)" : " · totals match"}`
    : "No deposit or withdrawal selected. Save to remove existing matches.";
}

function renderTransactionLinkOptions() {
  const transaction = state.selectedTransaction;
  if (!transaction) return;
  const type = transaction.DIRECTION === "Outcome" ? "deposit" : "withdrawal";
  const records = type === "deposit" ? state.deposits : state.withdrawals;
  const candidates = records.map((record) =>
    transactionLinkCandidate(transaction, record, type));
  candidates.sort((left, right) => right.score - left.score ||
    String(right.date || "").localeCompare(String(left.date || "")) ||
    left.id - right.id);
  const search = elements.transactionLinkSearch.value.trim().toLowerCase();
  const visible = candidates.filter((candidate) =>
    !search || candidate.searchText.includes(search));
  elements.transactionLinkOptions.innerHTML = visible.length
    ? visible.map((candidate) => `
      <label class="transaction-link-option ${candidate.score >= 4 ? "suggested" : ""}">
        <input type="checkbox" data-link-record-id="${candidate.id}" data-link-type="${candidate.type}" data-link-amount="${escapeHtml(candidate.amount ?? 0)}" ${candidate.checked ? "checked" : ""} ${candidate.linkedElsewhere ? "disabled" : ""}>
        <span><strong>${escapeHtml(candidate.title)}</strong><small>${escapeHtml(dateText(candidate.date))} · ${amount(candidate.amount)}${candidate.accountMatches ? " · funding/destination account matches" : ""}</small></span>
        <span class="transaction-link-badge">${escapeHtml(candidate.status || "")}</span>
      </label>
    `).join("")
    : '<p class="empty-cell">No deposits or withdrawals match this search.</p>';
  updateTransactionLinkSummary();
}

function openTransactionLink(transaction) {
  state.selectedTransaction = transaction;
  const links = transactionLinksFor(transaction.id);
  const linkedIds = links.map((link) => Number(
    transaction.DIRECTION === "Outcome" ? link["DEPOSIT ID"] : link["WITHDRAWL ID"],
  )).filter(Number.isSafeInteger);
  state.pendingTransactionLinkIds = linkedIds;
  elements.transactionLinkError.hidden = true;
  elements.transactionLinkSearch.value = "";
  const actionLabel = transaction.DIRECTION === "Outcome" ? "deposit" : "withdrawal";
  elements.transactionLinkDetails.textContent =
    `${dateText(transaction["TRANSACTION DATE"])} · ${amount(transaction.AMOUNT)} · ${transaction.DIRECTION} · ${transaction.bank_name || "Bank"} ${maskedAccountNumber(transaction.account_number)}. Choose the ${actionLabel} record${transaction.DIRECTION === "Income" ? "s" : ""} to link.`;
  renderTransactionLinkOptions();
  elements.transactionLinkDialog.showModal();
}

function updateTransactionBulkControls() {
  const selectedCount = state.selectedTransactionIds.length;
  elements.transactionSelectedCount.textContent = selectedCount
    ? `${selectedCount} selected`
    : "No transactions selected";
  elements.transactionCategoryUpdate.disabled =
    selectedCount === 0 || !elements.transactionBulkCategory.value;
  const visibleIds = [...elements.transactionsBody.querySelectorAll("[data-transaction-select-id]")]
    .map((checkbox) => Number(checkbox.dataset.transactionSelectId));
  const allVisibleSelected = visibleIds.length > 0 &&
    visibleIds.every((id) => state.selectedTransactionIds.includes(id));
  elements.transactionSelectVisible.textContent = allVisibleSelected
    ? "Deselect visible"
    : "Select visible";
}

function populateTransactionCategoryOptions() {
  const current = new Set(state.transactions.map((transaction) =>
    String(transaction.CATEGORY || "").trim()).filter(Boolean));
  const categories = [...new Set([
    ...EXPENSE_CATEGORIES,
    "Account-to-account transfer",
    "Savings/investments",
    "Income",
    "Uncategorized",
    ...current,
  ])]
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }));
  const previous = elements.transactionBulkCategory.value;
  elements.transactionBulkCategory.replaceChildren(
    new Option("Choose category…", ""),
    ...categories.map((category) => new Option(category, category)),
  );
  if (categories.includes(previous)) elements.transactionBulkCategory.value = previous;
}

function maskedAccountNumber(value) {
  const accountNumber = String(value || "");
  return accountNumber ? `•• ${accountNumber.slice(-4)}` : "—";
}

function depositStatus(deposit) {
  if (deposit.has_withdrawal) {
    return deposit.has_automatic_renewal ? "Renewed" : "Withdrawn";
  }
  return deposit.has_partial_withdrawal ? "Partially withdrawn" : "Open";
}

const tableConfigs = {
  accounts: {
    head: elements.accountsHead,
    body: elements.accountsBody,
    meta: elements.accountsMeta,
    label: "accounts",
    emptyMessage: "No bank accounts found.",
    getRows: () => state.accounts,
    sort: { key: "bank", direction: "asc" },
    columns: [
      { key: "bank", label: "BANK", filterType: "select", filterLabel: "All banks", value: (row) => row["BANK NAME"], render: (row) => bankCell(row["BANK NAME"]) },
      { key: "holder", label: "ACCOUNT HOLDER", filterType: "select", filterLabel: "All holders", value: (row) => row["ACCOUNT HOLDER"] },
      { key: "type", label: "TYPE", value: (row) => row.TYPE },
      { key: "accountNumber", label: "ACCOUNT NUMBER", value: (row) => row["ACCOUNT NUMBER"], render: (row) => maskedAccountNumber(row["ACCOUNT NUMBER"]) },
      { key: "institutionNumber", label: "INSTITUTION #", value: (row) => row["INSTITUTION NUMBER"] },
      { key: "transitNumber", label: "TRANSIT #", value: (row) => row["TRANSIT NUMBER"] },
      { key: "joint", label: "JOINT", filterType: "select", filterLabel: "All", value: (row) => row["JOINT ACCOUNT"] ? "Yes" : "No" },
      { key: "initialBalance", label: "INITIAL BALANCE", sortType: "number", value: (row) => row["INITIAL BALANCE"], render: (row) => amount(row["INITIAL BALANCE"]) },
    ],
  },
  deposits: {
    head: elements.depositsHead,
    body: elements.depositBody,
    meta: elements.depositMeta,
    label: "deposits",
    emptyMessage: "No deposits found.",
    getRows: () => state.deposits,
    sort: { key: "maturity", direction: "asc" },
    columns: [
      { key: "deposit", label: "DEPOSIT", value: (row) => `${row["GIC TYPE"] || "Deposit"} ${row["CERTIFICATE NUMBER"] || ""} ${row.id}`, render: (row) => {
        const checked = state.selectedDepositIds.includes(Number(row.id));
        const selector = `<input class="combined-deposit-checkbox" type="checkbox" data-deposit-select-id="${escapeHtml(row.id)}" aria-label="Select ${escapeHtml(row["GIC TYPE"] || "deposit")} ${escapeHtml(row["CERTIFICATE NUMBER"] || "")}" ${checked ? "checked" : ""}>`;
        return `<div class="deposit-cell">${selector}<span class="deposit-symbol" aria-hidden="true">▤</span><span><strong>${escapeHtml(row["GIC TYPE"] || "Deposit")}</strong><small>Certificate ${escapeHtml(row["CERTIFICATE NUMBER"] || "—")} · #${escapeHtml(row.id)}</small></span></div>`;
      } },
      { key: "bank", label: "BANK", filterType: "select", filterLabel: "All banks", value: (row) => row.bank_name, render: (row) => bankCell(row.bank_name) },
      { key: "holder", label: "ACCOUNT HOLDER", filterType: "select", filterLabel: "All holders", value: (row) => row.account_holder },
      { key: "accountNumber", label: "ACCOUNT NUMBER", value: (row) => row.account_number, render: (row) => maskedAccountNumber(row.account_number) },
      { key: "principal", label: "PRINCIPAL", sortType: "number", value: (row) => row["PRINCIPAL VALUE"], render: (row) => amount(row["PRINCIPAL VALUE"]) },
      { key: "rate", label: "RATE", sortType: "number", value: (row) => row["INTEREST RATE"], render: (row) => `<span class="rate-pill">${row["INTEREST RATE"] === null || row["INTEREST RATE"] === undefined ? "—" : `${escapeHtml(row["INTEREST RATE"])}%`}</span>` },
      { key: "maturity", label: "MATURITY", sortType: "date", value: (row) => row["MATURITY DATE"], render: (row) => dateText(row["MATURITY DATE"]) },
      { key: "projected", label: "PROJECTED VALUE", sortType: "number", value: (row) => row["PROJECTED MATURITY VALUE"], render: (row) => amount(row["PROJECTED MATURITY VALUE"]) },
      { key: "status", label: "STATUS", filterType: "select", filterLabel: "All statuses", value: depositStatus, render: (row) => `<span class="status-pill ${row.has_withdrawal || row.has_partial_withdrawal ? "closed" : ""}">${escapeHtml(depositStatus(row))}</span>` },
    ],
  },
  withdrawals: {
    head: elements.withdrawalsHead,
    body: elements.withdrawalBody,
    meta: elements.withdrawalMeta,
    label: "withdrawals",
    emptyMessage: "No withdrawals found.",
    getRows: () => state.withdrawals,
    sort: { key: "date", direction: "desc" },
    columns: [
      { key: "deposit", label: "DEPOSIT", value: (row) => `${row.certificate_type || "Deposit"} ${row.certificate_number || ""} ${row.GIC}`, render: (row) => `<span class="withdrawal-label">${escapeHtml(row.certificate_type || "Deposit withdrawal")}</span><br><small>Certificate ${escapeHtml(row.certificate_number || "—")} · Deposit #${escapeHtml(row.GIC)}</small>` },
      { key: "bank", label: "BANK", filterType: "select", filterLabel: "All banks", value: (row) => row.bank_name, render: (row) => bankCell(row.bank_name) },
      { key: "holder", label: "ACCOUNT HOLDER", filterType: "select", filterLabel: "All holders", value: (row) => row.account_holder },
      { key: "date", label: "DATE", sortType: "date", value: (row) => row["TRANSACTION DATE"], render: (row) => dateText(row["TRANSACTION DATE"]) },
      { key: "partial", label: "PARTIAL", filterType: "select", filterLabel: "All", value: (row) => row["PARTIAL REDEEM INDICATOR"] ? "Yes" : "No", render: (row) => `<span class="status-pill ${row["PARTIAL REDEEM INDICATOR"] ? "" : "closed"}">${row["PARTIAL REDEEM INDICATOR"] ? "Yes" : "No"}</span>` },
      { key: "principal", label: "PRINCIPAL WITHDRAWN", sortType: "number", value: (row) => row["PRINCIPAL WITHDRAWN"], render: (row) => amount(row["PRINCIPAL WITHDRAWN"]) },
      { key: "total", label: "TOTAL WITHDRAWN", sortType: "number", value: (row) => row["TOTAL WITHDRAWN"], render: (row) => amount(row["TOTAL WITHDRAWN"]) },
      { key: "plan", label: "PLAN", value: (row) => row["WITHDRAWAL PLAN"] },
    ],
  },
  transactions: {
    head: elements.transactionsHead,
    body: elements.transactionsBody,
    meta: elements.transactionMeta,
    label: "transactions",
    emptyMessage: "No transactions found.",
    getRows: () => state.transactions,
    sort: { key: "date", direction: "desc" },
    columns: [
      { key: "select", label: "SELECT", sortable: false, filterable: false, value: () => "", render: (row) => {
        const checked = state.selectedTransactionIds.includes(Number(row.id));
        return `<input type="checkbox" data-transaction-select-id="${escapeHtml(row.id)}" aria-label="Select transaction ${escapeHtml(row.id)}" ${checked ? "checked" : ""}>`;
      } },
      { key: "id", label: "ID", sortType: "number", value: (row) => row.id },
      { key: "bank", label: "BANK", filterType: "select", filterLabel: "All banks", value: (row) => row.bank_name, render: (row) => bankCell(row.bank_name) },
      { key: "holder", label: "ACCOUNT HOLDER", filterType: "select", filterLabel: "All holders", value: (row) => row.account_holder },
      { key: "accountType", label: "ACCOUNT TYPE", value: (row) => row.account_type },
      { key: "accountNumber", label: "ACCOUNT NUMBER", value: (row) => row.account_number, render: (row) => maskedAccountNumber(row.account_number) },
      { key: "date", label: "DATE", sortType: "date", value: (row) => row["TRANSACTION DATE"], render: (row) => dateText(row["TRANSACTION DATE"]) },
      { key: "amount", label: "AMOUNT", sortType: "number", value: (row) => row.AMOUNT, render: (row) => amount(row.AMOUNT) },
      { key: "direction", label: "INCOME / OUTCOME", filterType: "select", filterLabel: "All", value: (row) => row.DIRECTION },
      { key: "category", label: "CATEGORY", filterType: "select", filterLabel: "All categories", value: (row) => row.CATEGORY },
      { key: "description", label: "DESCRIPTION", value: (row) => row.DESCRIPTION },
      { key: "source", label: "SOURCE", filterType: "select", filterLabel: "All sources", value: (row) => row.SOURCE || "Manual" },
      { key: "match", label: "MATCH / RECEIPT", sortable: false, filterable: false, value: () => "", render: (row) => renderTransactionMatchCell(row) },
    ],
  },
  expenseItems: {
    head: elements.expenseItemsHead,
    body: elements.expenseItemsBody,
    meta: elements.expenseItemsMeta,
    label: "expense line items",
    emptyMessage: "No categorized expense items found.",
    getRows: () => state.expenses.flatMap((expense) => {
      const receipt = state.receipts.find((entry) =>
        Number(entry.id) === Number(expense["RECEIPT ID"]));
      const month = elements.expenseMonth.value;
      if (!receipt || receipt.STATUS !== "Reviewed" ||
          (month && String(receipt["RECEIPT DATE"] || "").slice(0, 7) !== month)) return [];
      return [{
        ...expense,
        merchant: receipt.MERCHANT,
        receipt_date: receipt["RECEIPT DATE"],
        bank_name: receipt.bank_name,
        account_holder: receipt.account_holder,
      }];
    }),
    sort: { key: "date", direction: "desc" },
    columns: [
      { key: "date", label: "DATE", sortType: "date", value: (row) => row.receipt_date, render: (row) => dateText(row.receipt_date) },
      { key: "merchant", label: "MERCHANT", value: (row) => row.merchant },
      { key: "bank", label: "BANK", filterType: "select", filterLabel: "All banks", value: (row) => row.bank_name, render: (row) => bankCell(row.bank_name) },
      { key: "holder", label: "ACCOUNT HOLDER", filterType: "select", filterLabel: "All holders", value: (row) => row.account_holder },
      { key: "description", label: "ITEM", value: (row) => row.DESCRIPTION },
      { key: "unitPrice", label: "UNIT PRICE", sortType: "number", value: (row) => row["UNIT PRICE"], render: (row) => amount(row["UNIT PRICE"]) },
      { key: "quantity", label: "QTY", sortType: "number", value: (row) => row.QUANTITY },
      { key: "taxRate", label: "TAX RATE", sortType: "number", value: (row) => row["TAX RATE"], render: (row) => row["TAX RATE"] === null || row["TAX RATE"] === undefined ? "—" : `${Number(row["TAX RATE"])}%` },
      { key: "category", label: "CATEGORY", filterType: "select", filterLabel: "All categories", value: (row) => row.CATEGORY },
      { key: "comments", label: "COMMENTS", value: (row) => row.COMMENTS || "" },
      { key: "amount", label: "TOTAL", sortType: "number", value: (row) => row.AMOUNT, render: (row) => amount(row.AMOUNT) },
    ],
  },
  receipts: {
    head: elements.receiptsHead,
    body: elements.receiptsBody,
    meta: elements.receiptsCount,
    label: "receipts",
    emptyMessage: "No receipts uploaded yet.",
    getRows: () => state.receipts,
    sort: { key: "date", direction: "desc" },
    columns: [
      { key: "date", label: "DATE", sortType: "date", value: (row) => row["RECEIPT DATE"] || row["CREATED AT"], render: (row) => dateText(row["RECEIPT DATE"] || row["CREATED AT"]) },
      { key: "merchant", label: "MERCHANT", value: (row) => row.MERCHANT || row["FILE NAME"] },
      { key: "bank", label: "BANK", filterType: "select", filterLabel: "All banks", value: (row) => row.bank_name, render: (row) => bankCell(row.bank_name) },
      { key: "holder", label: "ACCOUNT HOLDER", filterType: "select", filterLabel: "All holders", value: (row) => row.account_holder },
      { key: "total", label: "RECEIPT TOTAL", sortType: "number", value: (row) => row.TOTAL, render: (row) => amount(row.TOTAL) },
      { key: "status", label: "STATUS", filterType: "select", filterLabel: "All statuses", value: (row) => row.STATUS },
      { key: "review", label: "REVIEW", sortable: false, filterable: false, value: () => "", render: (row) => `<button class="button-secondary receipt-review-button" type="button" data-review-receipt="${escapeHtml(row.id)}">Review</button>` },
    ],
  },
};

function initializeTable(config) {
  const headingRow = document.createElement("tr");
  const filterRow = document.createElement("tr");
  filterRow.className = "column-filter-row";

  config.columns.forEach((column) => {
    const heading = document.createElement("th");
    heading.scope = "col";
    if (column.sortable === false) {
      heading.textContent = column.label;
    } else {
      const sortButton = document.createElement("button");
      sortButton.type = "button";
      sortButton.className = "sort-button";
      sortButton.dataset.sortKey = column.key;
      sortButton.setAttribute("aria-label", `Sort by ${column.label.toLowerCase()}`);
      sortButton.innerHTML = `${escapeHtml(column.label)} <span class="sort-indicator" aria-hidden="true">↕</span>`;
      heading.append(sortButton);
    }
    headingRow.append(heading);

    const filterHeading = document.createElement("th");
    if (column.filterable === false) {
      filterHeading.className = "filter-empty-cell";
    } else if (column.filterType === "select") {
      const select = document.createElement("select");
      select.dataset.filterKey = column.key;
      select.setAttribute("aria-label", `Filter ${column.label.toLowerCase()}`);
      filterHeading.append(select);
    } else {
      const input = document.createElement("input");
      input.type = "search";
      input.dataset.filterKey = column.key;
      input.placeholder = "Filter";
      input.setAttribute("aria-label", `Filter ${column.label.toLowerCase()}`);
      filterHeading.append(input);
    }
    filterRow.append(filterHeading);
  });

  config.head.replaceChildren(headingRow, filterRow);
  config.head.addEventListener("click", (event) => {
    const button = event.target.closest("[data-sort-key]");
    if (!button) return;
    const key = button.dataset.sortKey;
    config.sort = {
      key,
      direction: config.sort.key === key && config.sort.direction === "asc" ? "desc" : "asc",
    };
    renderTable(config);
  });
  config.head.addEventListener("input", (event) => {
    if (event.target.matches("[data-filter-key]")) renderTable(config);
  });
  config.head.addEventListener("change", (event) => {
    if (event.target.matches("[data-filter-key]")) renderTable(config);
  });
}

function updateTableFilterOptions(config) {
  const rows = config.getRows();
  config.columns.forEach((column) => {
    if (column.filterType !== "select") return;
    const select = config.head.querySelector(`[data-filter-key="${column.key}"]`);
    const previous = select.value;
    const values = [...new Set(rows
      .map((row) => column.value(row))
      .filter((value) => value !== null && value !== undefined && String(value) !== "")
      .map(String))]
      .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }));
    select.replaceChildren(new Option(column.filterLabel || "All", ""));
    values.forEach((value) => select.add(new Option(value, value)));
    if (values.includes(previous)) select.value = previous;
  });
}

function sortValueCompare(left, right, sortType) {
  if (left === null || left === undefined || left === "") return right === null || right === undefined || right === "" ? 0 : 1;
  if (right === null || right === undefined || right === "") return -1;
  if (sortType === "number") return Number(left) - Number(right);
  const leftText = String(sortType === "date" ? String(left).slice(0, 10) : left);
  const rightText = String(sortType === "date" ? String(right).slice(0, 10) : right);
  return leftText.localeCompare(rightText, undefined, { numeric: true, sensitivity: "base" });
}

function renderTable(config) {
  const rows = config.getRows();
  const controls = [...config.head.querySelectorAll("[data-filter-key]")];
  const filtered = rows.filter((row) => controls.every((control) => {
    const column = config.columns.find((entry) => entry.key === control.dataset.filterKey);
    const value = column.value(row);
    if (control.tagName === "SELECT") {
      return !control.value || String(value ?? "") === control.value;
    }
    return !control.value.trim() || String(value ?? "").toLowerCase().includes(control.value.trim().toLowerCase());
  }));
  const sortColumn = config.columns.find((column) => column.key === config.sort.key);
  const sorted = [...filtered].sort((left, right) =>
    sortValueCompare(sortColumn.value(left), sortColumn.value(right), sortColumn.sortType) *
    (config.sort.direction === "asc" ? 1 : -1),
  );

  config.columns.forEach((column) => {
    const button = config.head.querySelector(`[data-sort-key="${column.key}"]`);
    if (!button) return;
    const active = config.sort.key === column.key;
    button.querySelector(".sort-indicator").textContent = active
      ? config.sort.direction === "asc" ? "↑" : "↓"
      : "↕";
    button.closest("th").setAttribute("aria-sort", active
      ? config.sort.direction === "asc" ? "ascending" : "descending"
      : "none");
  });

  const count = `${filtered.length} ${filtered.length === 1 ? config.label.slice(0, -1) : config.label}`;
  config.meta.textContent = filtered.length === rows.length ? count : `${count} of ${rows.length}`;
  if (!sorted.length) {
    config.body.innerHTML = `<tr><td colspan="${config.columns.length}" class="empty-cell">${rows.length ? "No results match the filters." : config.emptyMessage}</td></tr>`;
    if (config === tableConfigs.transactions) updateTransactionBulkControls();
    return;
  }
  config.body.innerHTML = sorted.map((row) => `<tr>${config.columns.map((column) => {
    const value = column.render ? column.render(row) : escapeHtml(column.value(row) ?? "—");
    return `<td>${value}</td>`;
  }).join("")}</tr>`).join("");
  if (config === tableConfigs.transactions) updateTransactionBulkControls();
}

function updateDepositActionButtons() {
  const renewButton = document.querySelector("#renew-selected-button");
  const withdrawButton = document.querySelector("#withdraw-selected-button");
  if (!renewButton || !withdrawButton) return;

  const selected = state.selectedDepositIds
    .map((id) => state.deposits.find((deposit) => Number(deposit.id) === id))
    .filter(Boolean);
  const count = selected.length;
  renewButton.disabled = count !== 1 ||
    Boolean(selected[0]?.has_withdrawal || selected[0]?.has_partial_withdrawal) ||
    !selected[0]?.["MATURITY DATE"];
  renewButton.textContent = count > 0 ? `Renew selected (${count})` : "Renew selected";

  const open = selected.every((deposit) =>
    !deposit.has_withdrawal && !deposit.has_partial_withdrawal);
  let withdrawalEligible = count === 1 &&
    withdrawalDestinationOptions(selected[0]).accounts.length > 0;
  if (count > 1) {
    const withinCombineLimit = count <= 50;
    const sameAccount = selected.every((deposit) =>
      String(deposit["ACCOUNT ID"]) === String(selected[0]["ACCOUNT ID"]));
    const certificateNumbers = selected.map((deposit) =>
      String(deposit["CERTIFICATE NUMBER"] || "").trim());
    const distinctCertificates = new Set(certificateNumbers).size === certificateNumbers.length;
    const destinations = withinCombineLimit && sameAccount && distinctCertificates
      ? combinedWithdrawalDestinations(selected).accounts
      : [];
    withdrawalEligible = withinCombineLimit && sameAccount &&
      distinctCertificates && destinations.length > 0;
  }
  withdrawButton.disabled = count === 0 || !open || !withdrawalEligible;
  withdrawButton.textContent = count > 0 ? `Withdraw selected (${count})` : "Withdraw selected";
}

function clearTableFilters(config) {
  config.head.querySelectorAll("[data-filter-key]").forEach((control) => {
    control.value = "";
  });
  renderTable(config);
}

function renderExpenseAnalysis() {
  const months = [...new Set(state.receipts
    .filter((receipt) => receipt.STATUS === "Reviewed" && receipt["RECEIPT DATE"])
    .map((receipt) => String(receipt["RECEIPT DATE"]).slice(0, 7)))]
    .sort((left, right) => right.localeCompare(left));
  const previous = elements.expenseMonth.value;
  elements.expenseMonth.replaceChildren(new Option("All months", ""));
  months.forEach((month) => {
    const date = new Date(`${month}-01T00:00:00.000Z`);
    const label = new Intl.DateTimeFormat(undefined, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
    elements.expenseMonth.add(new Option(label, month));
  });
  if (months.includes(previous) || (state.expenseMonthInitialized && previous === "")) {
    elements.expenseMonth.value = previous;
  } else {
    const currentMonth = localDateInput().slice(0, 7);
    elements.expenseMonth.value = months.includes(currentMonth) ? currentMonth : "";
  }
  state.expenseMonthInitialized = true;

  const month = elements.expenseMonth.value;
  const includedReceipts = state.receipts.filter((receipt) =>
    receipt.STATUS === "Reviewed" && receipt["RECEIPT DATE"] &&
    (!month || String(receipt["RECEIPT DATE"]).slice(0, 7) === month));
  const includedReceiptIds = new Set(includedReceipts.map((receipt) => Number(receipt.id)));
  const includedExpenses = state.expenses.filter((expense) =>
    includedReceiptIds.has(Number(expense["RECEIPT ID"])));
  const receiptTotal = includedReceipts.reduce((sum, receipt) =>
    sum + (Number(receipt.TOTAL) || 0), 0);
  const categorizedTotal = includedExpenses.reduce((sum, expense) =>
    sum + (Number(expense.AMOUNT) || 0), 0);
  const categories = new Map();
  includedExpenses.forEach((expense) => {
    const category = expense.CATEGORY || "Other";
    const aggregate = categories.get(category) || { count: 0, total: 0 };
    aggregate.count += 1;
    aggregate.total += Number(expense.AMOUNT) || 0;
    categories.set(category, aggregate);
  });

  elements.expenseTotal.textContent = amount(receiptTotal);
  elements.expenseItemTotal.textContent = `${amount(categorizedTotal)} across reviewed line items`;
  elements.expenseItemCount.textContent = String(includedExpenses.length);
  elements.receiptReviewCount.textContent = String(state.receipts
    .filter((receipt) => receipt.STATUS !== "Reviewed").length);
  elements.receiptMeta.textContent = `${state.receipts.length} uploaded`;
  const categoryRows = [...categories.entries()]
    .sort((left, right) => right[1].total - left[1].total);
  elements.expenseCategoriesBody.innerHTML = categoryRows.length
    ? categoryRows.map(([category, aggregate]) => `
      <tr><td>${escapeHtml(category)}</td><td>${aggregate.count}</td><td>${amount(aggregate.total)}</td></tr>
    `).join("")
    : '<tr><td colspan="3" class="empty-cell">Review receipts to see spending by category.</td></tr>';
}

function renderRates() {
  const rates = [...new Set(state.deposits.map((deposit) => deposit["INTEREST RATE"]).filter((rate) => rate !== null && rate !== undefined))];
  document.querySelector("#rate-suggestions").innerHTML = rates.map((rate) => `<option value="${escapeHtml(rate)}"></option>`).join("");
  document.querySelector('[name="interestRate"]').setAttribute("list", "rate-suggestions");
}

function render() {
  renderMetrics();
  renderExpenseAnalysis();
  Object.values(tableConfigs).forEach(renderTable);
  renderRates();
}

async function loadData() {
  const refreshButton = document.querySelector("#refresh-button");
  refreshButton.disabled = true;
  elements.error.hidden = true;
  try {
    const [response, receiptResponse] = await Promise.all([
      fetch(API_URL),
      fetch(RECEIPTS_API_URL),
    ]);
    const [data, receiptData] = await Promise.all([
      readApiResponse(response),
      readApiResponse(receiptResponse),
    ]);
    if (response.status === 401 || receiptResponse.status === 401) {
      showLogin();
      return;
    }
    if (!response.ok) throw new Error(data.error || "Could not load finance data.");
    if (!receiptResponse.ok) throw new Error(receiptData.error || "Could not load receipt data.");
    state.accounts = data.accounts;
    state.deposits = data.deposits;
    state.withdrawals = data.withdrawals;
    state.transactions = data.transactions;
    state.transactionLinks = data.transactionLinks || [];
    const transactionIds = new Set(state.transactions.map((transaction) => Number(transaction.id)));
    state.selectedTransactionIds = state.selectedTransactionIds
      .filter((id) => transactionIds.has(id));
    state.receipts = receiptData.receipts;
    state.expenses = receiptData.expenses;
    const depositIds = new Set(state.deposits.map((deposit) => Number(deposit.id)));
    state.selectedDepositIds = state.selectedDepositIds
      .filter((id) => depositIds.has(id));
    populateTransactionCategoryOptions();
    Object.values(tableConfigs).forEach(updateTableFilterOptions);
    render();
  } catch (error) {
    elements.error.textContent = `${error.message} Make sure the app is running with Netlify Dev and DATABASE_URL is set.`;
    elements.error.hidden = false;
    elements.accountsBody.innerHTML = '<tr><td colspan="8" class="empty-cell">Account data is unavailable.</td></tr>';
    elements.depositBody.innerHTML = '<tr><td colspan="9" class="empty-cell">Deposit data is unavailable.</td></tr>';
    elements.withdrawalBody.innerHTML = '<tr><td colspan="8" class="empty-cell">Withdrawal data is unavailable.</td></tr>';
    elements.transactionsBody.innerHTML = '<tr><td colspan="13" class="empty-cell">Transaction data is unavailable.</td></tr>';
    elements.receiptsBody.innerHTML = '<tr><td colspan="7" class="empty-cell">Receipt data is unavailable.</td></tr>';
    elements.totalPrincipal.textContent = "—";
    elements.openDepositCount.textContent = "Data unavailable";
    elements.accountCount.textContent = "—";
    elements.nextMaturity.textContent = "—";
  } finally {
    refreshButton.disabled = false;
  }
}

function showLogin() {
  state.accounts = [];
  state.deposits = [];
  state.withdrawals = [];
  state.transactions = [];
  state.transactionLinks = [];
  state.selectedTransactionIds = [];
  state.pendingTransactionLinkIds = [];
  state.receipts = [];
  state.expenses = [];
  state.selectedDepositIds = [];
  elements.error.hidden = true;
  loginError.hidden = true;
  loginForm.reset();
  Object.values(tableConfigs).forEach(updateTableFilterOptions);
  populateTransactionCategoryOptions();
  loginScreen.hidden = false;
  render();
}

async function signIn(event) {
  event.preventDefault();
  loginError.hidden = true;
  const submitButton = document.querySelector("#login-submit");
  submitButton.disabled = true;
  submitButton.textContent = "Checking password…";

  try {
    const response = await fetch(AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: new FormData(loginForm).get("password") }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "Sign-in failed.");
    loginScreen.hidden = true;
    loginForm.reset();
    await loadData();
  } catch (error) {
    loginError.textContent = error.message;
    loginError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Unlock dashboard <span aria-hidden="true">→</span>';
  }
}

async function lockDashboard() {
  try {
    const response = await fetch(AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    if (!response.ok) throw new Error("The server could not end this session.");
    showLogin();
  } catch (error) {
    console.error("Could not end the finance session", error);
    showToast("Could not lock the dashboard. Please try again.", true);
  }
}

function openRenewal(deposit) {
  state.selectedDeposit = deposit;
  elements.form.reset();
  elements.formError.hidden = true;
  const form = elements.form.elements;
  form.namedItem("certificateNumber").value = "";
  form.namedItem("interestRate").value = deposit["INTEREST RATE"] ?? "";
  form.namedItem("maturityDate").value = addOneYear(deposit["MATURITY DATE"]);
  form.namedItem("principalValue").value = deposit["PROJECTED MATURITY VALUE"] ?? deposit["PRINCIPAL VALUE"] ?? "";
  form.namedItem("projectedMaturityValue").value = "";
  elements.form.elements.namedItem("certificateNumber").placeholder = deposit["CERTIFICATE NUMBER"]
    ? `Current: ${deposit["CERTIFICATE NUMBER"]} (leave blank to keep)`
    : "Enter a certificate number";
  document.querySelector("#renew-description").textContent =
    `${deposit["GIC TYPE"] || "Deposit"} · Certificate ${deposit["CERTIFICATE NUMBER"] || "—"} · ${accountLabel(deposit)}.`;
  elements.dialog.showModal();
  form.namedItem("interestRate").focus();
}

function showToast(message, isError = false) {
  elements.toast.textContent = message;
  elements.toast.classList.toggle("toast-error", isError);
  elements.toast.classList.add("visible");
  window.setTimeout(() => elements.toast.classList.remove("visible"), 3600);
}

async function submitRenewal(event) {
  event.preventDefault();
  if (!state.selectedDeposit) return;
  elements.formError.hidden = true;
  const form = new FormData(elements.form);
  const submitButton = document.querySelector("#submit-renewal");
  submitButton.disabled = true;
  submitButton.textContent = "Saving renewal…";

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: state.selectedDeposit.id,
        certificateNumber: form.get("certificateNumber"),
        interestRate: form.get("interestRate"),
        maturityDate: form.get("maturityDate"),
        principalValue: form.get("principalValue"),
        projectedMaturityValue: form.get("projectedMaturityValue"),
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The renewal could not be completed.");
    elements.dialog.close();
    showToast("Renewal saved. Deposit and withdrawal are recorded.");
    await loadData();
  } catch (error) {
    elements.formError.textContent = error.message;
    elements.formError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Confirm renewal <span aria-hidden="true">→</span>';
  }
}

function eligibleTransactionAccounts() {
  return state.accounts.filter((account) =>
    /\bchequing\b|\bchecking\b|\bsavings?\b|\bcredit card\b/i.test(String(account.TYPE || "")));
}

function populateAccountOptions(select) {
  select.replaceChildren(new Option("Choose an account…", ""));
  eligibleTransactionAccounts().forEach((account) => {
    select.add(new Option(depositAccountOptionLabel(account), String(account.id)));
  });
}

function openTransactionImport() {
  elements.transactionImportForm.reset();
  elements.transactionImportError.hidden = true;
  elements.transactionMapping.hidden = true;
  elements.transactionImportPreview.replaceChildren();
  elements.transactionImportSubmit.disabled = true;
  state.pendingCsv = null;
  populateAccountOptions(elements.transactionImportAccount);
  elements.transactionImportDialog.showModal();
  elements.transactionImportAccount.focus();
}

function parseCsvDate(value) {
  const text = String(value || "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) {
    const date = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
    return date.toISOString().slice(0, 10) ===
      `${iso[1]}-${String(Number(iso[2])).padStart(2, "0")}-${String(Number(iso[3])).padStart(2, "0")}`
      ? date.toISOString().slice(0, 10)
      : "";
  }
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    const year = Number(slash[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? date.toISOString().slice(0, 10)
      : "";
  }
  return "";
}

function parseCsvAmount(value) {
  let text = String(value || "").trim();
  if (!text) return null;
  const negative = text.startsWith("(") && text.endsWith(")");
  if (negative) text = text.slice(1, -1);
  text = text.replace(/[$,\s]/g, "");
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const amountValue = Number(text) * (negative ? -1 : 1);
  return Number.isFinite(amountValue) ? amountValue : null;
}

function parseCsvDirection(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (/debit|outcome|withdraw|payment|purchase|charge|expense/.test(normalized)) return "Outcome";
  if (/credit|income|deposit|refund|salary/.test(normalized)) return "Income";
  return null;
}

function autoMapCsvColumn(field, headers) {
  const patterns = {
    date: /\b(transaction )?date\b|\bposted\b/i,
    description: /transactions|description|details|merchant|payee|memo|narrative/i,
    amount: /^amount$|transaction amount|value/i,
    direction: /type|debit\/credit|direction/i,
    debit: /debit|withdrawal|outflow/i,
    credit: /credit|deposit|inflow/i,
    category: /category|transaction type/i,
    sourceId: /transaction id|reference|confirmation|trace number/i,
  };
  return headers.findIndex((header) => patterns[field].test(header));
}

function setCsvMappingOptions(headers) {
  elements.transactionMapping.querySelectorAll("[data-csv-map]").forEach((select) => {
    const field = select.dataset.csvMap;
    select.replaceChildren(new Option(field === "date" || field === "description"
      ? "Choose a column…" : "Not mapped", ""));
    headers.forEach((header, index) => {
      select.add(new Option(`${header || "(blank header)"} · column ${index + 1}`, String(index)));
    });
    const mappedIndex = autoMapCsvColumn(field, headers);
    if (mappedIndex >= 0) select.value = String(mappedIndex);
  });
}

function csvAmountCell(value) {
  const text = String(value || "").trim();
  return /^(not applicable|n\/a|-+)$/i.test(text) ? "" : text;
}

function normalizeCsvRows() {
  if (!state.pendingCsv) return { rows: [], errors: ["Choose a CSV file."] };
  const selectedAccount = state.accounts.find((account) =>
    String(account.id) === elements.transactionImportAccount.value);
  const isCreditCardAccount = /\bcredit card\b/i.test(String(selectedAccount?.TYPE || ""));
  const mapping = {};
  elements.transactionMapping.querySelectorAll("[data-csv-map]").forEach((select) => {
    mapping[select.dataset.csvMap] = select.value === "" ? null : Number(select.value);
  });
  const { rows: csvRows } = state.pendingCsv;
  const errors = [];
  const rows = [];

  if (mapping.date === null || mapping.description === null) {
    errors.push("Map both a date and description column.");
  }
  const hasDebitCredit = mapping.debit !== null || mapping.credit !== null;
  if (!hasDebitCredit && mapping.amount === null) {
    errors.push("Map an amount column or at least one of debit/credit.");
  }

  csvRows.slice(1).forEach((cells, index) => {
    const lineNumber = index + 2;
    if (cells.every((cell) => !String(cell || "").trim())) return;
    const transactionDate = mapping.date === null ? "" : parseCsvDate(cells[mapping.date]);
    const description = mapping.description === null
      ? ""
      : String(cells[mapping.description] || "").trim();
    let amountValue;
    let direction;

    if (hasDebitCredit) {
      const debitText = mapping.debit === null ? "" : csvAmountCell(cells[mapping.debit]);
      const creditText = mapping.credit === null ? "" : csvAmountCell(cells[mapping.credit]);
      if (debitText && creditText) {
        errors.push(`Row ${lineNumber}: both debit and credit columns contain an amount.`);
        return;
      }
      const debit = debitText ? parseCsvAmount(debitText) : null;
      const credit = creditText ? parseCsvAmount(creditText) : null;
      if (!debitText && !creditText) {
        errors.push(`Row ${lineNumber}: no debit or credit amount was found.`);
        return;
      }
      amountValue = Math.abs(debit ?? credit);
      direction = debitText ? "Outcome" : "Income";
    } else {
      const signedAmount = parseCsvAmount(cells[mapping.amount]);
      if (signedAmount === null) {
        errors.push(`Row ${lineNumber}: the amount is invalid.`);
        return;
      }
      const mappedDirection = mapping.direction === null
        ? null
        : parseCsvDirection(cells[mapping.direction]);
      if (mapping.direction !== null && !mappedDirection) {
        errors.push(`Row ${lineNumber}: the direction could not be recognized.`);
        return;
      }
      amountValue = Math.abs(signedAmount);
      direction = mappedDirection ||
        window.FinanceCsv.directionFromSignedAmount(signedAmount, isCreditCardAccount);
    }

    if (!transactionDate || !description || amountValue <= 0) {
      errors.push(`Row ${lineNumber}: date, description, and a positive amount are required.`);
      return;
    }
    rows.push({
      transactionDate,
      description: description.slice(0, 500),
      amount: amountValue.toFixed(2),
      direction,
      category: mapping.category === null
        ? "Uncategorized"
        : String(cells[mapping.category] || "").trim() || "Uncategorized",
      sourceId: mapping.sourceId === null
        ? ""
        : String(cells[mapping.sourceId] || "").trim(),
    });
  });

  if (rows.length > 2000) errors.push("This file contains more than 2,000 transactions.");
  return { rows, errors };
}

function refreshCsvPreview() {
  const { rows, errors } = normalizeCsvRows();
  const previewRows = rows.slice(0, 5);
  const errorSummary = errors.length
    ? `<p class="import-preview-error">${errors.length} issue${errors.length === 1 ? "" : "s"} need fixing. ${escapeHtml(errors.slice(0, 3).join(" "))}</p>`
    : "";
  const table = previewRows.length
    ? `<div class="table-frame"><table><thead><tr><th>DATE</th><th>DESCRIPTION</th><th>AMOUNT</th><th>DIRECTION</th></tr></thead><tbody>${previewRows.map((row) => `<tr><td>${escapeHtml(row.transactionDate)}</td><td>${escapeHtml(row.description)}</td><td>${amount(row.amount)}</td><td>${escapeHtml(row.direction)}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  elements.transactionImportPreview.innerHTML =
    `<p>${rows.length} valid transaction${rows.length === 1 ? "" : "s"} found${rows.length > 5 ? " (showing first 5)" : ""}.</p>${errorSummary}${table}`;
  elements.transactionImportSubmit.disabled = !rows.length || errors.length > 0 ||
    !elements.transactionImportAccount.value;
}

async function readTransactionCsv() {
  elements.transactionImportError.hidden = true;
  const file = elements.transactionCsvFile.files[0];
  state.pendingCsv = null;
  if (!file) {
    elements.transactionMapping.hidden = true;
    elements.transactionImportSubmit.disabled = true;
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    elements.transactionImportError.textContent = "CSV files must be no larger than 2 MB.";
    elements.transactionImportError.hidden = false;
    elements.transactionMapping.hidden = true;
    elements.transactionImportSubmit.disabled = true;
    return;
  }
  try {
    const parsed = window.FinanceCsv.parseCSV(await file.text());
    if (parsed.length - 1 > 2000) {
      throw new Error("Import no more than 2,000 transaction rows at a time.");
    }
    state.pendingCsv = {
      fileName: file.name,
      headers: parsed[0].map((header) => header.trim()),
      rows: parsed,
    };
    setCsvMappingOptions(state.pendingCsv.headers);
    elements.transactionMapping.hidden = false;
    refreshCsvPreview();
  } catch (error) {
    elements.transactionImportError.textContent = error.message;
    elements.transactionImportError.hidden = false;
    elements.transactionMapping.hidden = true;
    elements.transactionImportSubmit.disabled = true;
  }
}

async function submitTransactionImport(event) {
  event.preventDefault();
  elements.transactionImportError.hidden = true;
  const { rows, errors } = normalizeCsvRows();
  if (errors.length || !rows.length) {
    elements.transactionImportError.textContent = errors.join(" ") || "No transaction rows were found.";
    elements.transactionImportError.hidden = false;
    return;
  }
  elements.transactionImportSubmit.disabled = true;
  elements.transactionImportSubmit.textContent = "Importing transactions…";
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "importTransactions",
        accountId: elements.transactionImportAccount.value,
        fileName: state.pendingCsv.fileName,
        rows,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The transactions could not be imported.");
    elements.transactionImportDialog.close();
    showToast(`${result.insertedRows} imported; ${result.duplicateRows} duplicates skipped.`);
    await loadData();
  } catch (error) {
    elements.transactionImportError.textContent = error.message;
    elements.transactionImportError.hidden = false;
  } finally {
    elements.transactionImportSubmit.disabled = false;
    elements.transactionImportSubmit.innerHTML = 'Import transactions <span aria-hidden="true">→</span>';
  }
}

async function submitTransactionCategoryUpdate() {
  const ids = [...new Set(state.selectedTransactionIds)];
  const category = elements.transactionBulkCategory.value;
  if (!ids.length || !category) return;
  elements.transactionCategoryUpdate.disabled = true;
  elements.transactionCategoryUpdate.textContent = "Updating…";
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "updateTransactionCategories",
        transactionIds: ids,
        category,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "Transaction categories could not be updated.");
    state.selectedTransactionIds = [];
    showToast(`Category updated for ${result.updatedCount} transaction${result.updatedCount === 1 ? "" : "s"}.`);
    await loadData();
  } catch (error) {
    showToast(error.message, true);
  } finally {
    elements.transactionCategoryUpdate.textContent = "Update selected";
    updateTransactionBulkControls();
  }
}

async function submitTransactionLinks(event) {
  event.preventDefault();
  const transaction = state.selectedTransaction;
  if (!transaction) return;
  const button = document.querySelector("#save-transaction-links");
  const isDepositMatch = transaction.DIRECTION === "Outcome";
  const selectedIds = [...new Set(state.pendingTransactionLinkIds)];
  button.disabled = true;
  button.textContent = "Saving matches…";
  elements.transactionLinkError.hidden = true;
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "saveTransactionLinks",
        transactionId: transaction.id,
        depositIds: isDepositMatch ? selectedIds : [],
        withdrawalIds: isDepositMatch ? [] : selectedIds,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "Transaction matches could not be saved.");
    elements.transactionLinkDialog.close();
    state.selectedTransaction = null;
    state.pendingTransactionLinkIds = [];
    showToast(result.linkedCount
      ? `Matched ${result.linkedCount} record${result.linkedCount === 1 ? "" : "s"}.`
      : "Transaction matches cleared.");
    await loadData();
  } catch (error) {
    elements.transactionLinkError.textContent = error.message;
    elements.transactionLinkError.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Save matches";
  }
}

async function submitTransactionReceiptMatch(event) {
  event.preventDefault();
  const transaction = state.selectedReceiptMatchTransaction;
  if (!transaction) return;
  const isClearing = state.pendingReceiptMatchId === null;
  const button = document.querySelector("#save-transaction-receipt");
  button.disabled = true;
  button.textContent = "Saving receipt match…";
  elements.transactionReceiptError.hidden = true;
  try {
    const response = await fetch(RECEIPTS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "matchReceipt",
        receiptId: state.pendingReceiptMatchId,
        transactionId: transaction.id,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The receipt match could not be saved.");
    elements.transactionReceiptDialog.close();
    state.selectedReceiptMatchTransaction = null;
    state.pendingReceiptMatchId = null;
    showToast(isClearing ? "Receipt match cleared." : "Receipt match saved.");
    await loadData();
  } catch (error) {
    elements.transactionReceiptError.textContent = error.message;
    elements.transactionReceiptError.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Save receipt match";
  }
}

function openReceiptCapture() {
  elements.receiptUploadForm.reset();
  elements.receiptUploadError.hidden = true;
  elements.receiptQrResult.hidden = true;
  populateAccountOptions(elements.receiptUploadAccount);
  state.receiptUploadSessionId = null;
  if (state.receiptPollTimer) window.clearInterval(state.receiptPollTimer);
  elements.receiptUploadDialog.showModal();
  elements.receiptUploadAccount.focus();
}

async function refreshReceiptData() {
  const response = await fetch(RECEIPTS_API_URL);
  const data = await readApiResponse(response);
  if (response.status === 401) {
    showLogin();
    throw new Error("Your session expired. Sign in again to manage receipts.");
  }
  if (!response.ok) throw new Error(data.error || "Could not refresh receipt data.");
  state.receipts = data.receipts;
  state.expenses = data.expenses;
  Object.values(tableConfigs).forEach(updateTableFilterOptions);
  renderExpenseAnalysis();
  renderTable(tableConfigs.receipts);
  renderTable(tableConfigs.expenseItems);
}

async function pollReceiptUpload() {
  try {
    await refreshReceiptData();
    const uploaded = state.receipts.find((receipt) =>
      Number(receipt["UPLOAD SESSION ID"]) === Number(state.receiptUploadSessionId));
    if (uploaded) {
      window.clearInterval(state.receiptPollTimer);
      state.receiptPollTimer = null;
      elements.receiptQrExpiration.textContent = "Receipt uploaded. Close this window and review it in the Expenses section.";
      showToast("Receipt uploaded and ready for review.");
    }
  } catch (error) {
    console.error("Could not check for the phone receipt upload", error);
  }
}

async function submitReceiptUpload(event) {
  event.preventDefault();
  elements.receiptUploadError.hidden = true;
  const button = document.querySelector("#create-receipt-qr");
  button.disabled = true;
  button.textContent = "Creating secure link…";
  try {
    const response = await fetch(RECEIPTS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "createUploadSession",
        accountId: elements.receiptUploadAccount.value,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The receipt upload link could not be created.");
    state.receiptUploadSessionId = result.sessionId;
    elements.receiptQrImage.src = result.qrCode;
    elements.receiptUploadLink.href = result.uploadUrl;
    elements.receiptUploadLink.textContent = "Open upload page";
    elements.receiptQrExpiration.textContent =
      `This one-time link expires ${new Date(result.expiresAt).toLocaleTimeString()}.`;
    elements.receiptQrResult.hidden = false;
    if (state.receiptPollTimer) window.clearInterval(state.receiptPollTimer);
    state.receiptPollTimer = window.setInterval(pollReceiptUpload, 5000);
  } catch (error) {
    elements.receiptUploadError.textContent = error.message;
    elements.receiptUploadError.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Create new QR code";
  }
}

function matchingTransactions(receipt) {
  const receiptDate = receipt["RECEIPT DATE"]
    ? new Date(`${String(receipt["RECEIPT DATE"]).slice(0, 10)}T00:00:00.000Z`).getTime()
    : null;
  const receiptTotal = Number(receipt.TOTAL);
  const linkedElsewhere = new Set(state.receipts
    .filter((entry) => Number(entry.id) !== Number(receipt.id))
    .map((entry) => Number(entry["TRANSACTION ID"]))
    .filter(Boolean));
  return state.transactions
    .filter((transaction) =>
      String(transaction["ACCOUNT ID"]) === String(receipt["ACCOUNT ID"]) &&
      (!linkedElsewhere.has(Number(transaction.id)) ||
        Number(transaction.id) === Number(receipt["TRANSACTION ID"])))
    .map((transaction) => {
      const date = new Date(`${String(transaction["TRANSACTION DATE"]).slice(0, 10)}T00:00:00.000Z`).getTime();
      const dayDifference = receiptDate === null
        ? 0
        : Math.abs(date - receiptDate) / (24 * 60 * 60 * 1000);
      const amountDifference = Number.isFinite(receiptTotal)
        ? Math.abs(Number(transaction.AMOUNT) - receiptTotal)
        : 0;
      return { transaction, dayDifference, amountDifference };
    })
    .filter(({ dayDifference, amountDifference }) =>
      receiptDate === null || (dayDifference <= 14 && amountDifference <= 5))
    .sort((left, right) =>
      left.dayDifference - right.dayDifference ||
      left.amountDifference - right.amountDifference)
    .slice(0, 30)
    .map(({ transaction, dayDifference, amountDifference }) => ({
      transaction,
      suggested: dayDifference <= 3 && amountDifference <= 0.01,
    }));
}

function addReceiptExpenseLine(expense = {}) {
  const line = document.createElement("div");
  line.className = "receipt-expense-line";
  const legacyPricing = expense.id !== undefined &&
    (expense["UNIT PRICE"] === null || expense["UNIT PRICE"] === undefined) &&
    (expense["TAX RATE"] === null || expense["TAX RATE"] === undefined);
  line.dataset.legacyPricing = legacyPricing ? "true" : "false";
  const taxRate = expense["TAX RATE"] === null || expense["TAX RATE"] === undefined
    ? ""
    : String(Number(expense["TAX RATE"]));
  line.innerHTML = `
    <div class="receipt-expense-fields">
      <input class="receipt-expense-description" data-expense-description type="text" maxlength="300" placeholder="Item" aria-label="Expense item description" value="${escapeHtml(expense.DESCRIPTION || "")}" required>
      <input data-expense-unit-price type="number" step="0.01" placeholder="Unit price" aria-label="Unit price before tax" value="${escapeHtml(expense["UNIT PRICE"] ?? "")}" ${legacyPricing ? "" : "required"}>
      <input data-expense-quantity type="number" min="0.01" step="0.01" placeholder="Qty" aria-label="Quantity" value="${escapeHtml(expense.QUANTITY ?? "1.00")}" required>
      <select data-expense-tax-rate aria-label="Tax rate" ${legacyPricing ? "" : "required"}>
        <option value="" ${taxRate === "" ? "selected" : ""}>Tax rate</option>
        <option value="0" ${taxRate === "0" ? "selected" : ""}>0%</option>
        <option value="5" ${taxRate === "5" ? "selected" : ""}>5%</option>
        <option value="13" ${taxRate === "13" ? "selected" : ""}>13%</option>
      </select>
      <input data-expense-total type="number" step="0.01" placeholder="Total" aria-label="Editable line total" value="${escapeHtml(expense.AMOUNT ?? "")}" required>
      <input data-expense-category type="text" maxlength="100" list="expense-category-options" placeholder="Category" aria-label="Expense item category" value="${escapeHtml(expense.CATEGORY || "")}" required>
    </div>
    <input class="receipt-expense-comments" data-expense-comments type="text" maxlength="500" placeholder="Optional comment" aria-label="Optional line item comment" value="${escapeHtml(expense.COMMENTS || "")}">
    <button type="button" class="line-remove-button" aria-label="Remove expense line">×</button>
  `;
  elements.receiptExpenseLines.append(line);
}

function updateCalculatedExpenseLineTotal(line) {
  const unitPriceInput = line.querySelector("[data-expense-unit-price]");
  const quantityInput = line.querySelector("[data-expense-quantity]");
  const taxRateInput = line.querySelector("[data-expense-tax-rate]");
  const unitPrice = unitPriceInput.value;
  const quantity = quantityInput.value;
  const taxRate = taxRateInput.value;
  const requiresPricing = line.dataset.legacyPricing !== "true" ||
    unitPrice !== "" || taxRate !== "";
  unitPriceInput.required = requiresPricing;
  taxRateInput.required = requiresPricing;
  if (unitPrice === "" || quantity === "" || taxRate === "") return;
  const total = Number(unitPrice) * Number(quantity) * (1 + Number(taxRate) / 100);
  if (Number.isFinite(total)) {
    line.querySelector("[data-expense-total]").value =
      (Math.sign(total) * Math.round((Math.abs(total) + Number.EPSILON) * 100) / 100).toFixed(2);
  }
}

function updateReceiptLineTotal() {
  const total = [...elements.receiptExpenseLines.querySelectorAll("[data-expense-total]")]
    .reduce((sum, input) => sum + (Number(input.value) || 0), 0);
  const receiptTotal = Number(elements.receiptReviewForm.elements.namedItem("total").value);
  const note = document.querySelector("#receipt-line-total-note");
  if (!Number.isFinite(receiptTotal) || !elements.receiptExpenseLines.children.length) {
    note.textContent = "";
    return;
  }
  const difference = receiptTotal - total;
  note.textContent = Math.abs(difference) <= 0.01
    ? `Line items match the receipt total (${amount(total)}).`
    : `Line totals add up to ${amount(total)}, which differs from the receipt total by ${amount(difference)}. Adjust a line total for rounding, tips, or discounts if needed.`;
}

function openReceiptReview(receipt) {
  state.selectedReceipt = receipt;
  elements.receiptReviewForm.reset();
  elements.receiptReviewError.hidden = true;
  const form = elements.receiptReviewForm.elements;
  form.namedItem("merchant").value = receipt.MERCHANT || "";
  form.namedItem("receiptDate").value = receipt["RECEIPT DATE"]
    ? String(receipt["RECEIPT DATE"]).slice(0, 10)
    : "";
  form.namedItem("total").value = receipt.TOTAL ?? "";
  document.querySelector("#receipt-review-account").textContent =
    `${receipt.bank_name} · ${receipt.account_holder} · ${withdrawalAccountLabel(state.accounts.find((account) => String(account.id) === String(receipt["ACCOUNT ID"])) || {})}`;

  const fileUrl = `/.netlify/functions/receipt-file?id=${encodeURIComponent(receipt.id)}`;
  elements.receiptReviewFileLink.href = fileUrl;
  if (String(receipt["CONTENT TYPE"]).startsWith("image/")) {
    elements.receiptReviewImage.src = fileUrl;
    elements.receiptReviewImage.hidden = false;
    elements.receiptReviewPdf.hidden = true;
  } else {
    elements.receiptReviewImage.removeAttribute("src");
    elements.receiptReviewImage.hidden = true;
    elements.receiptReviewPdf.hidden = false;
  }

  elements.receiptTransactionMatch.replaceChildren(new Option("Do not match yet", ""));
  matchingTransactions(receipt).forEach(({ transaction, suggested }) => {
    const description = transaction.DESCRIPTION || transaction.CATEGORY || transaction.DIRECTION;
    const label = `${dateText(transaction["TRANSACTION DATE"])} · ${amount(transaction.AMOUNT)} · ${description}${suggested ? " · suggested" : ""}`;
    elements.receiptTransactionMatch.add(new Option(label, String(transaction.id)));
  });
  elements.receiptTransactionMatch.value = receipt["TRANSACTION ID"]
    ? String(receipt["TRANSACTION ID"])
    : "";
  elements.receiptExpenseLines.replaceChildren();
  state.expenses
    .filter((expense) => Number(expense["RECEIPT ID"]) === Number(receipt.id))
    .forEach(addReceiptExpenseLine);
  if (!elements.receiptExpenseLines.children.length) addReceiptExpenseLine();
  updateReceiptLineTotal();
  elements.receiptReviewDialog.showModal();
}

async function submitReceiptReview(event) {
  event.preventDefault();
  if (!state.selectedReceipt) return;
  elements.receiptReviewError.hidden = true;
  const submitButton = document.querySelector("#save-receipt-review");
  const form = new FormData(elements.receiptReviewForm);
  const expenses = [...elements.receiptExpenseLines.querySelectorAll(".receipt-expense-line")]
    .map((line) => ({
      description: line.querySelector("[data-expense-description]").value,
      unitPrice: line.querySelector("[data-expense-unit-price]").value,
      quantity: line.querySelector("[data-expense-quantity]").value,
      taxRate: line.querySelector("[data-expense-tax-rate]").value,
      amount: line.querySelector("[data-expense-total]").value,
      category: line.querySelector("[data-expense-category]").value,
      comments: line.querySelector("[data-expense-comments]").value,
      legacy: line.dataset.legacyPricing === "true",
    }));
  submitButton.disabled = true;
  submitButton.textContent = "Saving receipt review…";
  try {
    const response = await fetch(RECEIPTS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "saveReceiptReview",
        receiptId: state.selectedReceipt.id,
        merchant: form.get("merchant"),
        receiptDate: form.get("receiptDate"),
        total: form.get("total"),
        transactionId: form.get("transactionId"),
        expenses,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The receipt review could not be saved.");
    elements.receiptReviewDialog.close();
    showToast("Receipt details and categorized items saved.");
    await loadData();
  } catch (error) {
    elements.receiptReviewError.textContent = error.message;
    elements.receiptReviewError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Save reviewed receipt";
  }
}

function selectedWithdrawalType() {
  return [...elements.withdrawalType].find((input) => input.checked)?.value || "partial";
}

function withdrawalAccountLabel(account) {
  const bank = account["BANK NAME"] || "Bank";
  const type = account.TYPE || "Account";
  const number = String(account["ACCOUNT NUMBER"] || "");
  const maskedNumber = number ? ` · ••${number.slice(-4)}` : "";
  return `${bank} · ${type}${maskedNumber}`;
}

function withdrawalDestinationOptions(deposit) {
  const depositedTo = deposit["DEPOSITED TO BANK ACCOUNT"];
  if (depositedTo !== null && depositedTo !== undefined && depositedTo !== "") {
    const account = state.accounts.find((candidate) => String(candidate.id) === String(depositedTo));
    const eligible = account && /\bchequing\b|\bchecking\b|\bsavings?\b|\bcredit card\b/i.test(String(account.TYPE || ""));
    let note = "Using the account specified by this deposit.";
    if (!account) {
      note = "This deposit's destination account is not in ACCOUNT. Update the account reference before withdrawing.";
    } else if (!eligible) {
      note = "The specified destination is not a chequing, savings, or credit-card account.";
    }
    return {
      accounts: eligible ? [account] : [],
      note,
    };
  }

  const source = state.accounts.find((account) => String(account.id) === String(deposit["ACCOUNT ID"]));
  if (!source) {
    return {
      accounts: [],
      note: "The deposit's account holder and bank could not be matched. Verify its ACCOUNT ID.",
    };
  }
  if (!String(source["ACCOUNT HOLDER"] || "").trim() || !String(source["BANK NAME"] || "").trim()) {
    return {
      accounts: [],
      note: "The deposit's account holder or bank name is missing. Update the account details before withdrawing.",
    };
  }

  const normalize = (value) => String(value || "").trim().toLowerCase();
  const accounts = state.accounts.filter((account) =>
    /\bchequing\b|\bchecking\b|\bsavings?\b/i.test(String(account.TYPE || "")) &&
    normalize(account["ACCOUNT HOLDER"]) === normalize(source["ACCOUNT HOLDER"]) &&
    normalize(account["BANK NAME"]) === normalize(source["BANK NAME"]),
  );
  return {
    accounts,
    note: accounts.length > 1
      ? "Choose the matching chequing or savings account for this account holder and bank."
      : accounts.length === 1
        ? "Using the same holder's chequing or savings account at this bank."
        : "No matching chequing or savings account was found for this holder and bank. Add the account before withdrawing.",
  };
}

function updateWithdrawalDestination(deposit) {
  const select = elements.withdrawalDestinationSelect;
  const { accounts, note } = withdrawalDestinationOptions(deposit);
  select.replaceChildren();

  if (accounts.length !== 1) {
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = accounts.length ? "Choose an account…" : "No destination account available";
    placeholder.selected = true;
    select.append(placeholder);
  }

  accounts.forEach((account) => {
    const option = document.createElement("option");
    option.value = String(account.id);
    option.textContent = withdrawalAccountLabel(account);
    select.append(option);
  });

  if (accounts.length === 1) select.value = String(accounts[0].id);
  select.disabled = accounts.length === 0;
  elements.withdrawalDestinationNote.textContent = note;
  if (!accounts.length) {
    elements.withdrawFormError.textContent = note;
    elements.withdrawFormError.hidden = false;
  }
}

function updateWithdrawalForm() {
  const deposit = state.selectedWithdrawalDeposit;
  if (!deposit) return;

  const partial = selectedWithdrawalType() === "partial";
  const principalInput = elements.withdrawForm.elements.namedItem("principalWithdrawn");
  principalInput.readOnly = !partial;
  principalInput.value = partial ? "" : String(deposit["PRINCIPAL VALUE"]);
  principalInput.max = partial
    ? String(Math.max(0, Number(deposit["PRINCIPAL VALUE"]) - 0.01))
    : String(deposit["PRINCIPAL VALUE"]);
  elements.withdrawalTotalInput.value = partial ? "" : (deposit["PROJECTED MATURITY VALUE"] ?? "");
  const planRequired = depositNeedsWithdrawalPlan(deposit);
  elements.withdrawalPlanField.hidden = !planRequired;
  elements.withdrawalPlanInput.required = planRequired;
}

function openWithdrawal(deposit) {
  state.selectedWithdrawalDeposit = deposit;
  elements.withdrawForm.reset();
  elements.withdrawFormError.hidden = true;
  elements.withdrawForm.elements.namedItem("transactionDate").value =
    new Date().toISOString().slice(0, 10);
  document.querySelector("#withdraw-description").textContent =
    `${deposit["GIC TYPE"] || "Deposit"} · Certificate ${deposit["CERTIFICATE NUMBER"] || "—"} · ${accountLabel(deposit)}. Current principal ${amount(deposit["PRINCIPAL VALUE"])}.`;
  updateWithdrawalDestination(deposit);
  updateWithdrawalForm();
  elements.withdrawDialog.showModal();
  elements.withdrawForm.elements.namedItem("principalWithdrawn").focus();
}

async function submitWithdrawal(event) {
  event.preventDefault();
  const deposit = state.selectedWithdrawalDeposit;
  if (!deposit) return;

  elements.withdrawFormError.hidden = true;
  const form = new FormData(elements.withdrawForm);
  const submitButton = document.querySelector("#submit-withdrawal");
  submitButton.disabled = true;
  submitButton.textContent = "Saving withdrawal…";

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "withdrawDeposit",
        id: deposit.id,
        withdrawalType: form.get("withdrawalType"),
        principalWithdrawn: form.get("principalWithdrawn"),
        totalWithdrawn: form.get("totalWithdrawn"),
        transactionDate: form.get("transactionDate"),
        withdrawalPlan: form.get("withdrawalPlan"),
        destinationAccountId: form.get("destinationAccountId"),
        redeemable: deposit.REDEEMABLE,
        accountType: deposit.account_type,
        gicType: deposit["GIC TYPE"],
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The withdrawal could not be completed.");
    elements.withdrawDialog.close();
    showToast(result.remainingDepositId
      ? "Partial withdrawal saved. Match the bank transaction in Transactions."
      : "Full withdrawal saved. Match the bank transaction in Transactions.");
    await loadData();
  } catch (error) {
    elements.withdrawFormError.textContent = error.message;
    elements.withdrawFormError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Confirm withdrawal <span aria-hidden="true">→</span>';
  }
}

function combinedWithdrawalDestinations(deposits) {
  const source = state.accounts.find((account) =>
    String(account.id) === String(deposits[0]["ACCOUNT ID"]));
  const explicitIds = [...new Set(deposits
    .map((deposit) => deposit["DEPOSITED TO BANK ACCOUNT"])
    .filter((id) => id !== null && id !== undefined && id !== "")
    .map(String))];
  if (explicitIds.length > 1) {
    return {
      accounts: [],
      forced: true,
      note: "These deposits specify different payout accounts and cannot be combined.",
    };
  }
  if (explicitIds.length === 1) {
    const account = state.accounts.find((candidate) => String(candidate.id) === explicitIds[0]);
    const eligible = account &&
      /\bchequing\b|\bchecking\b|\bsavings?\b/i.test(String(account.TYPE || "")) &&
      String(account["ACCOUNT HOLDER"] || "").trim().toLowerCase() ===
        String(source?.["ACCOUNT HOLDER"] || "").trim().toLowerCase() &&
      String(account["BANK NAME"] || "").trim().toLowerCase() ===
        String(source?.["BANK NAME"] || "").trim().toLowerCase();
    return {
      accounts: eligible ? [account] : [],
      forced: true,
      note: eligible
        ? "Using the payout account specified by the selected deposits."
        : "A specified payout account is missing or is not the same holder's chequing or savings account at this bank.",
    };
  }
  const accounts = eligibleMaturityAccounts(source);
  return {
    accounts,
    forced: false,
    note: accounts.length > 1
      ? "Choose one chequing or savings account for the combined proceeds."
      : accounts.length === 1
        ? "Using the same holder's chequing or savings account at this bank."
        : "No matching chequing or savings account was found for this holder and bank.",
  };
}

function openCombinedWithdrawal() {
  const selected = state.selectedDepositIds
    .map((id) => state.deposits.find((deposit) => Number(deposit.id) === id))
    .filter(Boolean);
  if (selected.length < 2 || selected.length > 50) {
    showToast("Select between 2 and 50 open deposits to combine.", true);
    return;
  }
  if (selected.some((deposit) =>
    String(deposit["ACCOUNT ID"]) !== String(selected[0]["ACCOUNT ID"]))) {
    showToast("Combined withdrawals must use deposits under the same account.", true);
    return;
  }
  const certificateNumbers = selected.map((deposit) =>
    String(deposit["CERTIFICATE NUMBER"] || "").trim());
  if (new Set(certificateNumbers).size !== certificateNumbers.length) {
    showToast("Combined withdrawals need different certificate numbers.", true);
    return;
  }

  elements.combineWithdrawForm.reset();
  elements.combineWithdrawError.hidden = true;
  elements.combineWithdrawForm.elements.namedItem("transactionDate").value = localDateInput();
  elements.combineWithdrawItems.innerHTML = selected.map((deposit) => `
    <label class="combined-withdraw-item">
      <span><strong>${escapeHtml(deposit["GIC TYPE"] || "Deposit")}</strong><small>Certificate ${escapeHtml(deposit["CERTIFICATE NUMBER"] || "—")} · Principal ${escapeHtml(amount(deposit["PRINCIPAL VALUE"]))}</small></span>
      <span class="combined-total-field"><small>Total withdrawn</small><input data-combined-total-id="${escapeHtml(deposit.id)}" type="number" min="0.01" step="0.01" value="${escapeHtml(deposit["PROJECTED MATURITY VALUE"] ?? "")}" required></span>
    </label>
  `).join("");
  document.querySelector("#combine-withdraw-description").textContent =
    `${selected.length} full withdrawals from ${accountLabel(selected[0])}. Adjust each total if needed; one transaction will record their sum.`;

  const { accounts, forced, note } = combinedWithdrawalDestinations(selected);
  elements.combineWithdrawDestination.replaceChildren();
  if (accounts.length !== 1 || !forced) {
    elements.combineWithdrawDestination.add(new Option(
      accounts.length ? "Choose an account…" : "No destination account available",
      "",
    ));
  }
  accounts.forEach((account) => {
    elements.combineWithdrawDestination.add(
      new Option(withdrawalAccountLabel(account), String(account.id)),
    );
  });
  if (accounts.length === 1) {
    elements.combineWithdrawDestination.value = String(accounts[0].id);
  }
  elements.combineWithdrawDestination.disabled = !accounts.length || forced;
  elements.combineWithdrawDestination.required = true;
  elements.combineWithdrawDestinationNote.textContent = note;
  elements.combineWithdrawError.hidden = accounts.length > 0;
  if (!accounts.length) elements.combineWithdrawError.textContent = note;

  const planRequired = selected.some(depositNeedsWithdrawalPlan);
  elements.combineWithdrawPlanField.hidden = !planRequired;
  elements.combineWithdrawPlanInput.required = planRequired;
  elements.combineWithdrawDialog.showModal();
  const firstTotalInput = elements.combineWithdrawItems.querySelector("[data-combined-total-id]");
  firstTotalInput?.focus();
}

async function submitCombinedWithdrawal(event) {
  event.preventDefault();
  elements.combineWithdrawError.hidden = true;
  if (!elements.combineWithdrawDestination.value) {
    elements.combineWithdrawError.textContent = "Choose an eligible chequing or savings destination account.";
    elements.combineWithdrawError.hidden = false;
    return;
  }
  const submitButton = document.querySelector("#submit-combine-withdrawal");
  const form = new FormData(elements.combineWithdrawForm);
  const deposits = [...elements.combineWithdrawItems.querySelectorAll("[data-combined-total-id]")]
    .map((input) => ({
      id: Number(input.dataset.combinedTotalId),
      totalWithdrawn: input.value,
    }));
  submitButton.disabled = true;
  submitButton.textContent = "Saving combined withdrawal…";
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "withdrawCombinedDeposits",
        deposits,
        transactionDate: form.get("transactionDate"),
        withdrawalPlan: form.get("withdrawalPlan"),
        destinationAccountId: elements.combineWithdrawDestination.value,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The combined withdrawal could not be completed.");
    state.selectedDepositIds = [];
    elements.combineWithdrawDialog.close();
    showToast(`${result.withdrawalCount} withdrawals saved. Match them to the bank transaction in Transactions.`);
    await loadData();
  } catch (error) {
    elements.combineWithdrawError.textContent = error.message;
    elements.combineWithdrawError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Confirm combined withdrawal <span aria-hidden="true">→</span>';
  }
}

function depositAccountOptionLabel(account) {
  const parts = [
    account["BANK NAME"],
    account["ACCOUNT HOLDER"],
    account.TYPE,
    account["ACCOUNT NUMBER"] ? `#${account["ACCOUNT NUMBER"]}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

function eligibleMaturityAccounts(sourceAccount) {
  if (!sourceAccount) return [];
  const normalize = (value) => String(value || "").trim().toLowerCase();
  if (!normalize(sourceAccount["ACCOUNT HOLDER"]) || !normalize(sourceAccount["BANK NAME"])) {
    return [];
  }
  return state.accounts.filter((account) =>
    /\bchequing\b|\bchecking\b|\bsavings?\b/i.test(String(account.TYPE || "")) &&
    normalize(account["ACCOUNT HOLDER"]) === normalize(sourceAccount["ACCOUNT HOLDER"]) &&
    normalize(account["BANK NAME"]) === normalize(sourceAccount["BANK NAME"]),
  );
}

function updateDepositFundingChoices(sourceAccount) {
  const destinations = eligibleMaturityAccounts(sourceAccount);
  const previous = elements.depositFundingSelect.value;
  elements.depositFundingSelect.replaceChildren(
    new Option(destinations.length ? "Choose an account…" : "No matching chequing or savings account", ""),
  );
  destinations.forEach((account) => {
    elements.depositFundingSelect.add(
      new Option(depositAccountOptionLabel(account), String(account.id)),
    );
  });
  if (destinations.some((account) => String(account.id) === previous)) {
    elements.depositFundingSelect.value = previous;
  }
  elements.depositFundingNote.textContent = sourceAccount
    ? destinations.length
      ? "Only this holder's chequing or savings accounts at the selected bank are listed."
      : "No eligible account was found for this holder and bank."
    : "Choose the deposit account first.";
}

function updateDepositPayoutChoices(sourceAccount) {
  const destinations = eligibleMaturityAccounts(sourceAccount);
  const previous = elements.depositDestinationSelect.value;
  elements.depositDestinationSelect.replaceChildren(
    new Option(destinations.length ? "Choose an account…" : "No matching chequing or savings account", ""),
  );
  destinations.forEach((account) => {
    elements.depositDestinationSelect.add(
      new Option(depositAccountOptionLabel(account), String(account.id)),
    );
  });
  if (destinations.some((account) => String(account.id) === previous)) {
    elements.depositDestinationSelect.value = previous;
  }
  elements.depositDestinationNote.textContent = sourceAccount
    ? destinations.length
      ? "Only this holder's chequing or savings accounts at the selected bank are listed."
      : "No eligible account was found for this holder and bank."
    : "Choose the deposit account first.";
}

function updateDepositAssetFields() {
  const sourceAccount = state.accounts.find((account) =>
    String(account.id) === elements.depositAccountSelect.value);
  const isSecurity = isSecurityStockAccount(sourceAccount);
  const maturityFields = [
    [elements.depositInterestRateField, elements.depositForm.elements.namedItem("interestRate")],
    [elements.depositMaturityDateField, elements.depositForm.elements.namedItem("maturityDate")],
    [elements.depositProjectedValueField, elements.depositForm.elements.namedItem("projectedMaturityValue")],
    [elements.depositMaturityInstructionField, elements.depositMaturityInstruction],
  ];
  maturityFields.forEach(([field, input]) => {
    field.hidden = isSecurity;
    input.required = !isSecurity;
  });
  if (isSecurity) {
    elements.depositMaturityInstruction.value = "";
    elements.depositDestinationField.hidden = true;
    elements.depositDestinationSelect.required = false;
    elements.depositDestinationSelect.value = "";
    elements.depositDestinationNote.textContent = "";
  }
}

function updateDepositMaturityFields() {
  const needsDestination = elements.depositMaturityInstruction.value ===
    "Deposit both Principal and Interest into my CIBC account";
  elements.depositDestinationField.hidden = !needsDestination;
  elements.depositDestinationSelect.required = needsDestination;
  if (needsDestination) {
    const sourceAccount = state.accounts.find((account) =>
      String(account.id) === elements.depositAccountSelect.value);
    updateDepositPayoutChoices(sourceAccount);
  } else {
    elements.depositDestinationSelect.value = "";
  }
}

function updateDepositFrequencyField() {
  const isOther = elements.depositFrequencySelect.value === "Other";
  elements.depositFrequencyOtherField.hidden = !isOther;
  elements.depositFrequencyOtherInput.required = isOther;
}

function localDateInput() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function openDepositForm() {
  elements.depositForm.reset();
  elements.depositFormError.hidden = true;
  elements.depositAccountSelect.replaceChildren(new Option("Choose an account…", ""));
  state.accounts.forEach((account) => {
    elements.depositAccountSelect.add(
      new Option(depositAccountOptionLabel(account), String(account.id)),
    );
  });
  elements.depositForm.elements.namedItem("issueDate").value = localDateInput();
  updateDepositFrequencyField();
  updateDepositFundingChoices(null);
  updateDepositAssetFields();
  updateDepositMaturityFields();
  if (!state.accounts.length) {
    elements.depositFormError.textContent = "Add a bank account before adding a deposit.";
    elements.depositFormError.hidden = false;
  }
  elements.depositDialog.showModal();
  elements.depositAccountSelect.focus();
}

async function submitDeposit(event) {
  event.preventDefault();
  elements.depositFormError.hidden = true;
  const form = new FormData(elements.depositForm);
  const submitButton = document.querySelector("#submit-deposit");
  const maturityInstructions = form.get("currentMaturityInstructions");
  const paymentFrequency = form.get("paymentFrequency") === "Other"
    ? form.get("paymentFrequencyOther")
    : form.get("paymentFrequency");
  submitButton.disabled = true;
  submitButton.textContent = "Saving deposit…";

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "createDeposit",
        certificateNumber: form.get("certificateNumber"),
        gicType: form.get("gicType"),
        paymentFrequency,
        interestRate: form.get("interestRate"),
        issueDate: form.get("issueDate"),
        maturityDate: form.get("maturityDate"),
        principalValue: form.get("principalValue"),
        projectedMaturityValue: form.get("projectedMaturityValue"),
        redeemable: form.get("redeemable") === "true",
        accountId: form.get("accountId"),
        fundingAccountId: form.get("fundingAccountId"),
        currentMaturityInstructions: form.get("currentMaturityInstructions") || null,
        depositedToBankAccount: maturityInstructions ===
          "Deposit both Principal and Interest into my CIBC account"
          ? form.get("depositedToBankAccount")
          : null,
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The deposit could not be saved.");
    elements.depositDialog.close();
    showToast("Deposit added. Match its funding transaction in Transactions.");
    await loadData();
  } catch (error) {
    elements.depositFormError.textContent = error.message;
    elements.depositFormError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Save deposit <span aria-hidden="true">→</span>';
  }
}

function openAccountForm() {
  elements.accountForm.reset();
  elements.accountFormError.hidden = true;
  updateJointAccountFields();
  elements.accountDialog.showModal();
  elements.accountForm.elements.namedItem("accountHolder").focus();
}

function updateJointAccountFields() {
  const isJoint = jointAccountCheckbox.checked;
  jointHolderField.hidden = !isJoint;
  otherAccountHolderInput.required = isJoint;
}

async function submitAccount(event) {
  event.preventDefault();
  elements.accountFormError.hidden = true;
  const form = new FormData(elements.accountForm);
  const submitButton = document.querySelector("#submit-account");
  submitButton.disabled = true;
  submitButton.textContent = "Saving account…";

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "createAccount",
        accountHolder: form.get("accountHolder"),
        otherAccountHolder: form.get("otherAccountHolder"),
        bankName: form.get("bankName"),
        institutionNumber: form.get("institutionNumber"),
        transitNumber: form.get("transitNumber"),
        accountNumber: form.get("accountNumber"),
        type: form.get("type"),
        jointAccount: form.has("jointAccount"),
        initialBalance: form.get("initialBalance"),
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The account could not be saved.");
    elements.accountDialog.close();
    showToast(result.accounts?.length === 2 ? "Both account holders were added." : "Account added.");
    await loadData();
  } catch (error) {
    elements.accountFormError.textContent = error.message;
    elements.accountFormError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Save account <span aria-hidden="true">→</span>';
  }
}

document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short", month: "short", day: "numeric",
}).format(new Date());
const categoryTitles = {
  overview: "Overview",
  deposits: "Deposits",
  withdrawals: "Withdrawals",
  transactions: "Transactions",
  expenses: "Expenses",
};

function showCategory(category) {
  const activeCategory = categoryTitles[category] ? category : "overview";
  document.querySelectorAll("[data-category-page]").forEach((page) => {
    page.hidden = page.dataset.categoryPage !== activeCategory;
  });
  document.querySelectorAll(".nav-link[data-category]").forEach((link) => {
    const active = link.dataset.category === activeCategory;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.querySelector("#current-category").textContent = categoryTitles[activeCategory];
  document.title = `Finance — ${categoryTitles[activeCategory]}`;
}

Object.values(tableConfigs).forEach(initializeTable);
document.querySelector("#expense-category-options").innerHTML =
  EXPENSE_CATEGORIES.map((category) => `<option value="${escapeHtml(category)}"></option>`).join("");
document.querySelectorAll("[data-clear-filters]").forEach((button) => {
  button.addEventListener("click", () => {
    const config = tableConfigs[button.dataset.clearFilters];
    if (config) clearTableFilters(config);
  });
});
showCategory(window.location.hash.slice(1));
window.addEventListener("hashchange", () => showCategory(window.location.hash.slice(1)));
document.querySelector("#refresh-button").addEventListener("click", loadData);
loginForm.addEventListener("submit", signIn);
document.querySelector("#logout-button").addEventListener("click", lockDashboard);
elements.depositBody.addEventListener("change", (event) => {
  const checkbox = event.target.closest("[data-deposit-select-id]");
  if (!checkbox) return;
  const depositId = Number(checkbox.dataset.depositSelectId);
  if (checkbox.checked) {
    if (!state.selectedDepositIds.includes(depositId)) {
      state.selectedDepositIds.push(depositId);
    }
  } else {
    state.selectedDepositIds = state.selectedDepositIds.filter((id) => id !== depositId);
  }
  renderTable(tableConfigs.deposits);
  updateDepositActionButtons();
});
document.querySelector("#renew-selected-button").addEventListener("click", () => {
  if (state.selectedDepositIds.length !== 1) return;
  const deposit = state.deposits.find((entry) =>
    Number(entry.id) === state.selectedDepositIds[0]);
  if (deposit) openRenewal(deposit);
});
document.querySelector("#withdraw-selected-button").addEventListener("click", () => {
  const selected = state.selectedDepositIds
    .map((id) => state.deposits.find((deposit) => Number(deposit.id) === id))
    .filter(Boolean);
  if (selected.length === 1) {
    openWithdrawal(selected[0]);
  } else if (selected.length > 1) {
    openCombinedWithdrawal();
  }
});
elements.withdrawForm.addEventListener("submit", submitWithdrawal);
elements.withdrawalType.forEach((input) => input.addEventListener("change", updateWithdrawalForm));
document.querySelector("#close-withdraw-dialog").addEventListener("click", () => elements.withdrawDialog.close());
document.querySelector("#cancel-withdrawal").addEventListener("click", () => elements.withdrawDialog.close());
elements.withdrawDialog.addEventListener("click", (event) => {
  if (event.target === elements.withdrawDialog) elements.withdrawDialog.close();
});
elements.combineWithdrawForm.addEventListener("submit", submitCombinedWithdrawal);
document.querySelector("#close-combine-withdraw-dialog").addEventListener("click", () => elements.combineWithdrawDialog.close());
document.querySelector("#cancel-combine-withdrawal").addEventListener("click", () => elements.combineWithdrawDialog.close());
elements.combineWithdrawDialog.addEventListener("click", (event) => {
  if (event.target === elements.combineWithdrawDialog) elements.combineWithdrawDialog.close();
});
elements.form.addEventListener("submit", submitRenewal);
document.querySelector("#add-account-button").addEventListener("click", openAccountForm);
elements.accountForm.addEventListener("submit", submitAccount);
jointAccountCheckbox.addEventListener("change", updateJointAccountFields);
document.querySelector("#close-account-dialog").addEventListener("click", () => elements.accountDialog.close());
document.querySelector("#cancel-account").addEventListener("click", () => elements.accountDialog.close());
elements.accountDialog.addEventListener("click", (event) => {
  if (event.target === elements.accountDialog) elements.accountDialog.close();
});
document.querySelector("#close-dialog").addEventListener("click", () => elements.dialog.close());
document.querySelector("#cancel-renewal").addEventListener("click", () => elements.dialog.close());
elements.dialog.addEventListener("click", (event) => {
  if (event.target === elements.dialog) elements.dialog.close();
});
document.querySelectorAll(".nav-link[data-category]").forEach((link) => {
  link.addEventListener("click", () => showCategory(link.dataset.category));
});

document.querySelector("#add-deposit-button").addEventListener("click", openDepositForm);
elements.depositForm.addEventListener("submit", submitDeposit);
elements.depositAccountSelect.addEventListener("change", () => {
  const sourceAccount = state.accounts.find((account) =>
    String(account.id) === elements.depositAccountSelect.value);
  updateDepositFundingChoices(sourceAccount);
  updateDepositAssetFields();
  updateDepositMaturityFields();
});
elements.depositMaturityInstruction.addEventListener("change", updateDepositMaturityFields);
elements.depositFrequencySelect.addEventListener("change", updateDepositFrequencyField);
document.querySelector("#close-deposit-dialog").addEventListener("click", () => elements.depositDialog.close());
document.querySelector("#cancel-deposit").addEventListener("click", () => elements.depositDialog.close());
elements.depositDialog.addEventListener("click", (event) => {
  if (event.target === elements.depositDialog) elements.depositDialog.close();
});

document.querySelector("#import-transactions-button").addEventListener("click", openTransactionImport);
elements.transactionImportForm.addEventListener("submit", submitTransactionImport);
elements.transactionCsvFile.addEventListener("change", readTransactionCsv);
elements.transactionBulkCategory.addEventListener("change", updateTransactionBulkControls);
elements.transactionCategoryUpdate.addEventListener("click", submitTransactionCategoryUpdate);
elements.transactionSelectVisible.addEventListener("click", () => {
  const visibleIds = [...elements.transactionsBody.querySelectorAll("[data-transaction-select-id]")]
    .map((checkbox) => Number(checkbox.dataset.transactionSelectId));
  const allSelected = visibleIds.length > 0 &&
    visibleIds.every((id) => state.selectedTransactionIds.includes(id));
  const selected = new Set(state.selectedTransactionIds);
  visibleIds.forEach((id) => {
    if (allSelected) selected.delete(id);
    else selected.add(id);
  });
  state.selectedTransactionIds = [...selected];
  renderTable(tableConfigs.transactions);
});
elements.transactionsBody.addEventListener("change", (event) => {
  const checkbox = event.target.closest("[data-transaction-select-id]");
  if (!checkbox) return;
  const id = Number(checkbox.dataset.transactionSelectId);
  const selected = new Set(state.selectedTransactionIds);
  if (checkbox.checked) selected.add(id);
  else selected.delete(id);
  state.selectedTransactionIds = [...selected];
  renderTable(tableConfigs.transactions);
});
elements.transactionsBody.addEventListener("click", (event) => {
  const receiptButton = event.target.closest("[data-match-receipt-transaction]");
  if (receiptButton) {
    const transaction = state.transactions.find((entry) =>
      Number(entry.id) === Number(receiptButton.dataset.matchReceiptTransaction));
    if (transaction) openTransactionReceiptMatch(transaction);
    return;
  }
  const button = event.target.closest("[data-match-transaction]");
  if (!button) return;
  const transaction = state.transactions.find((entry) =>
    Number(entry.id) === Number(button.dataset.matchTransaction));
  if (transaction) openTransactionLink(transaction);
});
elements.transactionReceiptForm.addEventListener("submit", submitTransactionReceiptMatch);
elements.transactionReceiptSearch.addEventListener("input", renderTransactionReceiptOptions);
elements.transactionReceiptOptions.addEventListener("change", (event) => {
  const choice = event.target.closest('input[name="receipt-match-choice"]');
  if (!choice) return;
  state.pendingReceiptMatchId = choice.value ? Number(choice.value) : null;
  updateTransactionReceiptSummary();
});
document.querySelector("#clear-transaction-receipt").addEventListener("click", () => {
  state.pendingReceiptMatchId = null;
  renderTransactionReceiptOptions();
});
document.querySelector("#close-transaction-receipt").addEventListener("click", () =>
  elements.transactionReceiptDialog.close());
document.querySelector("#cancel-transaction-receipt").addEventListener("click", () =>
  elements.transactionReceiptDialog.close());
elements.transactionReceiptDialog.addEventListener("click", (event) => {
  if (event.target === elements.transactionReceiptDialog) elements.transactionReceiptDialog.close();
});
elements.transactionLinkForm.addEventListener("submit", submitTransactionLinks);
elements.transactionLinkSearch.addEventListener("input", renderTransactionLinkOptions);
elements.transactionLinkOptions.addEventListener("change", (event) => {
  const checkbox = event.target.closest("[data-link-record-id]");
  if (!checkbox) return;
  const id = Number(checkbox.dataset.linkRecordId);
  const selected = new Set(state.pendingTransactionLinkIds);
  if (checkbox.checked) selected.add(id);
  else selected.delete(id);
  state.pendingTransactionLinkIds = [...selected];
  updateTransactionLinkSummary();
});
document.querySelector("#clear-transaction-links").addEventListener("click", () => {
  state.pendingTransactionLinkIds = [];
  renderTransactionLinkOptions();
});
document.querySelector("#close-transaction-link").addEventListener("click", () =>
  elements.transactionLinkDialog.close());
document.querySelector("#cancel-transaction-link").addEventListener("click", () =>
  elements.transactionLinkDialog.close());
elements.transactionLinkDialog.addEventListener("click", (event) => {
  if (event.target === elements.transactionLinkDialog) elements.transactionLinkDialog.close();
});
elements.transactionImportAccount.addEventListener("change", refreshCsvPreview);
elements.transactionMapping.addEventListener("change", (event) => {
  if (event.target.matches("[data-csv-map]")) refreshCsvPreview();
});
document.querySelector("#close-transaction-import").addEventListener("click", () =>
  elements.transactionImportDialog.close());
document.querySelector("#cancel-transaction-import").addEventListener("click", () =>
  elements.transactionImportDialog.close());
elements.transactionImportDialog.addEventListener("click", (event) => {
  if (event.target === elements.transactionImportDialog) elements.transactionImportDialog.close();
});

document.querySelector("#capture-receipt-button").addEventListener("click", openReceiptCapture);
elements.receiptUploadForm.addEventListener("submit", submitReceiptUpload);
document.querySelector("#close-receipt-upload").addEventListener("click", () =>
  elements.receiptUploadDialog.close());
document.querySelector("#cancel-receipt-upload").addEventListener("click", () =>
  elements.receiptUploadDialog.close());
elements.receiptUploadDialog.addEventListener("close", () => {
  if (state.receiptPollTimer) window.clearInterval(state.receiptPollTimer);
  state.receiptPollTimer = null;
});
elements.receiptUploadDialog.addEventListener("click", (event) => {
  if (event.target === elements.receiptUploadDialog) elements.receiptUploadDialog.close();
});

elements.receiptsBody.addEventListener("click", (event) => {
  const button = event.target.closest("[data-review-receipt]");
  if (!button) return;
  const receipt = state.receipts.find((entry) =>
    String(entry.id) === button.dataset.reviewReceipt);
  if (receipt) openReceiptReview(receipt);
});
elements.receiptReviewForm.addEventListener("submit", submitReceiptReview);
document.querySelector("#add-expense-line").addEventListener("click", () => addReceiptExpenseLine());
elements.receiptExpenseLines.addEventListener("click", (event) => {
  const removeButton = event.target.closest(".line-remove-button");
  if (!removeButton) return;
  removeButton.closest(".receipt-expense-line").remove();
  updateReceiptLineTotal();
});
function handleReceiptExpenseInput(event) {
  if (event.target.matches(
    "[data-expense-unit-price], [data-expense-quantity], [data-expense-tax-rate]",
  )) {
    updateCalculatedExpenseLineTotal(event.target.closest(".receipt-expense-line"));
  }
  updateReceiptLineTotal();
}

elements.receiptExpenseLines.addEventListener("input", handleReceiptExpenseInput);
elements.receiptExpenseLines.addEventListener("change", handleReceiptExpenseInput);
elements.receiptReviewForm.elements.namedItem("total").addEventListener("input", updateReceiptLineTotal);
document.querySelector("#close-receipt-review").addEventListener("click", () =>
  elements.receiptReviewDialog.close());
document.querySelector("#cancel-receipt-review").addEventListener("click", () =>
  elements.receiptReviewDialog.close());
elements.receiptReviewDialog.addEventListener("click", (event) => {
  if (event.target === elements.receiptReviewDialog) elements.receiptReviewDialog.close();
});
elements.expenseMonth.addEventListener("change", () => {
  renderExpenseAnalysis();
  renderTable(tableConfigs.expenseItems);
});

loadData();
