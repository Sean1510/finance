const API_URL = "/.netlify/functions/finance";
const AUTH_URL = "/.netlify/functions/auth";
const state = { accounts: [], deposits: [], withdrawals: [], selectedDeposit: null, selectedWithdrawalDeposit: null };

const elements = {
  accountsList: document.querySelector("#accounts-list"),
  accountsMeta: document.querySelector("#accounts-meta"),
  depositBody: document.querySelector("#deposits-body"),
  depositMeta: document.querySelector("#deposit-meta"),
  depositSearch: document.querySelector("#deposit-search"),
  withdrawalBody: document.querySelector("#withdrawals-body"),
  withdrawalMeta: document.querySelector("#withdrawal-meta"),
  totalPrincipal: document.querySelector("#total-principal"),
  openDepositCount: document.querySelector("#open-deposit-count"),
  accountCount: document.querySelector("#account-count"),
  nextMaturity: document.querySelector("#next-maturity"),
  nextMaturityNote: document.querySelector("#next-maturity-note"),
  error: document.querySelector("#page-error"),
  dialog: document.querySelector("#renew-dialog"),
  form: document.querySelector("#renew-form"),
  formError: document.querySelector("#form-error"),
  withdrawDialog: document.querySelector("#withdraw-dialog"),
  withdrawForm: document.querySelector("#withdraw-form"),
  withdrawFormError: document.querySelector("#withdraw-form-error"),
  withdrawalDestinationSelect: document.querySelector('[name="destinationAccountId"]'),
  withdrawalDestinationNote: document.querySelector("#withdrawal-destination-note"),
  withdrawalType: document.querySelectorAll('[name="withdrawalType"]'),
  withdrawalPlanField: document.querySelector("#withdrawal-plan-field"),
  withdrawalPlanInput: document.querySelector('[name="withdrawalPlan"]'),
  partialWithdrawalNote: document.querySelector("#partial-withdrawal-note"),
  accountDialog: document.querySelector("#account-dialog"),
  accountForm: document.querySelector("#account-form"),
  accountFormError: document.querySelector("#account-form-error"),
  toast: document.querySelector("#toast"),
};
const loginScreen = document.querySelector("#login-screen");
const loginForm = document.querySelector("#login-form");
const loginError = document.querySelector("#login-error");
const jointAccountCheckbox = elements.accountForm.elements.namedItem("jointAccount");
const jointHolderField = document.querySelector("#joint-holder-field");
const otherAccountHolderInput = elements.accountForm.elements.namedItem("otherAccountHolder");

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

function renderAccounts() {
  elements.accountsMeta.textContent = `${state.accounts.length} ${state.accounts.length === 1 ? "account" : "accounts"}`;
  if (!state.accounts.length) {
    elements.accountsList.innerHTML = '<div class="empty-accounts">No bank accounts found.</div>';
    return;
  }
  elements.accountsList.innerHTML = state.accounts.map((account) => `
    <article class="account-card">
      <div class="account-top">
        ${bankLogo(account["BANK NAME"])}
        <span class="account-type">${escapeHtml(account.TYPE || "Account")}</span>
      </div>
      <strong>${escapeHtml(account["BANK NAME"] || "Financial institution")}</strong>
      <p>${escapeHtml(account["ACCOUNT HOLDER"] || "Account holder unavailable")}${account["JOINT ACCOUNT"] ? " · Joint" : ""}</p>
      <div class="account-details">
        <span>•• ${escapeHtml(String(account["ACCOUNT NUMBER"] || "—").slice(-4))}</span>
        <span>Initial balance <strong>${amount(account["INITIAL BALANCE"])}</strong></span>
      </div>
    </article>
  `).join("");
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
}

function renderDeposits() {
  const query = elements.depositSearch.value.trim().toLowerCase();
  const filtered = state.deposits.filter((deposit) => {
    const searchable = [
      deposit.GIC, deposit["GIC TYPE"], deposit.institution_number,
      deposit.account_number, deposit["ACCOUNT ID"],
    ].join(" ").toLowerCase();
    return searchable.includes(query);
  });
  elements.depositMeta.textContent = `${filtered.length} ${filtered.length === 1 ? "deposit" : "deposits"}`;
  if (!filtered.length) {
    elements.depositBody.innerHTML = `<tr><td colspan="8" class="empty-cell">${state.deposits.length ? "No deposits match your search." : "No deposits found."}</td></tr>`;
    return;
  }
  elements.depositBody.innerHTML = filtered.map((deposit) => {
    const closed = Boolean(deposit.has_withdrawal);
    const partiallyWithdrawn = Boolean(deposit.has_partial_withdrawal);
    const eligible = !closed && !partiallyWithdrawn && Boolean(deposit["MATURITY DATE"]);
    const label = deposit["GIC TYPE"] || "Deposit";
    const status = closed
      ? (deposit.has_automatic_renewal ? "Renewed" : "Withdrawn")
      : partiallyWithdrawn ? "Partially withdrawn" : "Open";
    return `
      <tr>
        <td><div class="deposit-cell"><span class="deposit-symbol" aria-hidden="true">▤</span><span><strong>${escapeHtml(label)}</strong><small>GIC ${escapeHtml(deposit.GIC || "—")} · #${escapeHtml(deposit.id)}</small></span></div></td>
        <td><span class="bank-account-cell">${bankLogo(deposit.bank_name)}<span>${escapeHtml(accountLabel(deposit))}</span></span></td>
        <td class="money-cell">${amount(deposit["PRINCIPAL VALUE"])}</td>
        <td><span class="rate-pill">${escapeHtml(deposit["INTEREST RATE"] ?? "—")}%</span></td>
        <td>${dateText(deposit["MATURITY DATE"])}</td>
        <td class="money-cell">${amount(deposit["PROJECTED MATURITY VALUE"])}</td>
        <td><span class="status-pill ${closed || partiallyWithdrawn ? "closed" : ""}">${status}</span></td>
        <td><div class="deposit-actions">
          <button class="renew-button" type="button" data-renew-id="${escapeHtml(deposit.id)}" ${eligible ? "" : "disabled"}>${closed ? status : partiallyWithdrawn ? status : eligible ? "Renew" : "No maturity date"}</button>
          <button class="withdraw-button" type="button" data-withdraw-id="${escapeHtml(deposit.id)}" ${closed || partiallyWithdrawn ? "disabled" : ""}>${closed ? "Closed" : partiallyWithdrawn ? "Partial recorded" : "Withdraw"}</button>
        </div></td>
      </tr>
    `;
  }).join("");
}

function renderWithdrawals() {
  elements.withdrawalMeta.textContent = `${state.withdrawals.length} ${state.withdrawals.length === 1 ? "transaction" : "transactions"}`;
  if (!state.withdrawals.length) {
    elements.withdrawalBody.innerHTML = '<tr><td colspan="7" class="empty-cell">No withdrawals recorded yet.</td></tr>';
    return;
  }
  elements.withdrawalBody.innerHTML = state.withdrawals.slice(0, 8).map((withdrawal) => `
    <tr>
      <td><span class="withdrawal-label">${escapeHtml(withdrawal.certificate_type || "Deposit withdrawal")}</span><br><small>GIC ${escapeHtml(withdrawal.certificate_number || "—")} · #${escapeHtml(withdrawal.GIC)}</small></td>
      <td><span class="bank-account-cell">${bankLogo(withdrawal.bank_name)}<span>${escapeHtml(accountLabel(withdrawal))}</span></span></td>
      <td class="withdrawal-date">${dateText(withdrawal["TRANSACTION DATE"])}</td>
      <td><span class="status-pill ${withdrawal["PARTIAL REDEEM INDICATOR"] ? "" : "closed"}">${withdrawal["PARTIAL REDEEM INDICATOR"] ? "Yes" : "No"}</span></td>
      <td class="money-cell">${amount(withdrawal["PRINCIPAL WITHDRAWN"])}</td>
      <td class="withdrawal-amount">${amount(withdrawal["TOTAL WITHDRAWN"])}</td>
      <td>${escapeHtml(withdrawal["WITHDRAWAL PLAN"] || "—")}</td>
    </tr>
  `).join("");
}

function renderRates() {
  const rates = [...new Set(state.deposits.map((deposit) => deposit["INTEREST RATE"]).filter((rate) => rate !== null && rate !== undefined))];
  document.querySelector("#rate-suggestions").innerHTML = rates.map((rate) => `<option value="${escapeHtml(rate)}"></option>`).join("");
  document.querySelector('[name="interestRate"]').setAttribute("list", "rate-suggestions");
}

function render() {
  renderAccounts();
  renderMetrics();
  renderDeposits();
  renderWithdrawals();
  renderRates();
}

async function loadData() {
  const refreshButton = document.querySelector("#refresh-button");
  refreshButton.disabled = true;
  elements.error.hidden = true;
  try {
    const response = await fetch(API_URL);
    const data = await readApiResponse(response);
    if (response.status === 401) {
      showLogin();
      return;
    }
    if (!response.ok) throw new Error(data.error || "Could not load finance data.");
    state.accounts = data.accounts;
    state.deposits = data.deposits;
    state.withdrawals = data.withdrawals;
    render();
  } catch (error) {
    elements.error.textContent = `${error.message} Make sure the app is running with Netlify Dev and DATABASE_URL is set.`;
    elements.error.hidden = false;
    elements.accountsList.innerHTML = '<div class="empty-accounts">Account data is unavailable.</div>';
    elements.depositBody.innerHTML = '<tr><td colspan="8" class="empty-cell">Deposit data is unavailable.</td></tr>';
    elements.withdrawalBody.innerHTML = '<tr><td colspan="7" class="empty-cell">Withdrawal data is unavailable.</td></tr>';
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
  elements.error.hidden = true;
  loginError.hidden = true;
  loginForm.reset();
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
  elements.form.elements.namedItem("certificateNumber").placeholder = deposit.GIC
    ? `Current: ${deposit.GIC} (leave blank to keep)`
    : "Enter a certificate number";
  document.querySelector("#renew-description").textContent =
    `${deposit["GIC TYPE"] || "Deposit"} · GIC ${deposit.GIC || "—"} · ${accountLabel(deposit)}.`;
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
    /\bchequing\b|\bchecking\b/i.test(String(account.TYPE || "")) &&
    normalize(account["ACCOUNT HOLDER"]) === normalize(source["ACCOUNT HOLDER"]) &&
    normalize(account["BANK NAME"]) === normalize(source["BANK NAME"]),
  );
  return {
    accounts,
    note: accounts.length > 1
      ? "Choose the matching chequing account for this account holder and bank."
      : accounts.length === 1
        ? "Using the same holder's chequing account at this bank."
        : "No matching chequing account was found for this holder and bank. Add the account before withdrawing.",
  };
}

function updateWithdrawalDestination(deposit) {
  const select = elements.withdrawalDestinationSelect;
  const { accounts, note } = withdrawalDestinationOptions(deposit);
  select.replaceChildren();

  if (accounts.length !== 1) {
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = accounts.length ? "Choose a chequing account…" : "No destination account available";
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
  elements.partialWithdrawalNote.hidden = !partial;
  const planRequired = deposit.REDEEMABLE !== true;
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
    `${deposit["GIC TYPE"] || "Deposit"} · GIC ${deposit.GIC || "—"} · ${accountLabel(deposit)}. Current principal ${amount(deposit["PRINCIPAL VALUE"])}.`;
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
      }),
    });
    const result = await readApiResponse(response);
    if (!response.ok) throw new Error(result.error || "The withdrawal could not be completed.");
    elements.withdrawDialog.close();
    showToast(result.remainingDepositId
      ? "Partial withdrawal saved. The remaining deposit is ready."
      : "Full withdrawal saved.");
    await loadData();
  } catch (error) {
    elements.withdrawFormError.textContent = error.message;
    elements.withdrawFormError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Confirm withdrawal <span aria-hidden="true">→</span>';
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
document.querySelector("#refresh-button").addEventListener("click", loadData);
loginForm.addEventListener("submit", signIn);
document.querySelector("#logout-button").addEventListener("click", lockDashboard);
elements.depositSearch.addEventListener("input", renderDeposits);
elements.depositBody.addEventListener("click", (event) => {
  const button = event.target.closest("[data-renew-id]");
  const withdrawButton = event.target.closest("[data-withdraw-id]");
  if (button && !button.disabled) {
    const deposit = state.deposits.find((entry) => String(entry.id) === button.dataset.renewId);
    if (deposit) openRenewal(deposit);
    return;
  }
  if (!withdrawButton || withdrawButton.disabled) return;
  const deposit = state.deposits.find((entry) => String(entry.id) === withdrawButton.dataset.withdrawId);
  if (deposit) openWithdrawal(deposit);
});
elements.withdrawForm.addEventListener("submit", submitWithdrawal);
elements.withdrawalType.forEach((input) => input.addEventListener("change", updateWithdrawalForm));
document.querySelector("#close-withdraw-dialog").addEventListener("click", () => elements.withdrawDialog.close());
document.querySelector("#cancel-withdrawal").addEventListener("click", () => elements.withdrawDialog.close());
elements.withdrawDialog.addEventListener("click", (event) => {
  if (event.target === elements.withdrawDialog) elements.withdrawDialog.close();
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
document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".nav-link").forEach((item) => item.classList.remove("active"));
    link.classList.add("active");
  });
});

loadData();
