const API_URL = "/.netlify/functions/finance";
const AUTH_URL = "/.netlify/functions/auth";
const state = { accounts: [], deposits: [], withdrawals: [], selectedDeposit: null };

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
  toast: document.querySelector("#toast"),
};
const loginScreen = document.querySelector("#login-screen");
const loginForm = document.querySelector("#login-form");
const loginError = document.querySelector("#login-error");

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
  const parts = [deposit.institution_number, deposit.account_number].filter(Boolean);
  return parts.length ? parts.join(" · ") : (deposit.account_type || "Account unavailable");
}

function openDeposits() {
  return state.deposits.filter((deposit) => !deposit.has_withdrawal);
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
        <span class="bank-mark" aria-hidden="true">${escapeHtml(String(account["INSTITUTION NUMBER"] || "B").slice(0, 1))}</span>
        <span class="account-type">${escapeHtml(account.TYPE || "Account")}</span>
      </div>
      <strong>${escapeHtml(account["INSTITUTION NUMBER"] || "Financial institution")}</strong>
      <p>Account ${escapeHtml(account["ACCOUNT NUMBER"] || "—")}${account["TRANSIT NUMBER"] ? ` · Transit ${escapeHtml(account["TRANSIT NUMBER"])}` : ""}</p>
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
    const eligible = !closed && Boolean(deposit["MATURITY DATE"]);
    const label = deposit["GIC TYPE"] || "Deposit";
    return `
      <tr>
        <td><div class="deposit-cell"><span class="deposit-symbol" aria-hidden="true">▤</span><span><strong>${escapeHtml(label)}</strong><small>GIC ${escapeHtml(deposit.GIC || "—")} · #${escapeHtml(deposit.id)}</small></span></div></td>
        <td>${escapeHtml(accountLabel(deposit))}</td>
        <td class="money-cell">${amount(deposit["PRINCIPAL VALUE"])}</td>
        <td><span class="rate-pill">${escapeHtml(deposit["INTEREST RATE"] ?? "—")}%</span></td>
        <td>${dateText(deposit["MATURITY DATE"])}</td>
        <td class="money-cell">${amount(deposit["PROJECTED MATURITY VALUE"])}</td>
        <td><span class="status-pill ${closed ? "closed" : ""}">${closed ? "Renewed" : "Open"}</span></td>
        <td><button class="renew-button" type="button" data-renew-id="${escapeHtml(deposit.id)}" ${eligible ? "" : "disabled"}>${closed ? "Renewed" : eligible ? "Renew" : "No maturity date"}</button></td>
      </tr>
    `;
  }).join("");
}

function renderWithdrawals() {
  elements.withdrawalMeta.textContent = `${state.withdrawals.length} ${state.withdrawals.length === 1 ? "transaction" : "transactions"}`;
  if (!state.withdrawals.length) {
    elements.withdrawalBody.innerHTML = '<tr><td colspan="4" class="empty-cell">No withdrawals recorded yet.</td></tr>';
    return;
  }
  elements.withdrawalBody.innerHTML = state.withdrawals.slice(0, 8).map((withdrawal) => `
    <tr>
      <td><span class="withdrawal-label">${escapeHtml(withdrawal.certificate_type || "Deposit withdrawal")}</span><br><small>GIC ${escapeHtml(withdrawal.certificate_number || "—")} · #${escapeHtml(withdrawal.GIC)}</small></td>
      <td>${escapeHtml(accountLabel(withdrawal))}</td>
      <td class="withdrawal-date">${dateText(withdrawal["TRANSACTION DATE"])}</td>
      <td class="withdrawal-amount">${amount(withdrawal.AMOUNT)}</td>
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
    const data = await response.json();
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
    elements.withdrawalBody.innerHTML = '<tr><td colspan="4" class="empty-cell">Withdrawal data is unavailable.</td></tr>';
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
    const result = await response.json();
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
    const result = await response.json();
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

document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short", month: "short", day: "numeric",
}).format(new Date());
document.querySelector("#refresh-button").addEventListener("click", loadData);
loginForm.addEventListener("submit", signIn);
document.querySelector("#logout-button").addEventListener("click", lockDashboard);
elements.depositSearch.addEventListener("input", renderDeposits);
elements.depositBody.addEventListener("click", (event) => {
  const button = event.target.closest("[data-renew-id]");
  if (!button || button.disabled) return;
  const deposit = state.deposits.find((entry) => String(entry.id) === button.dataset.renewId);
  if (deposit) openRenewal(deposit);
});
elements.form.addEventListener("submit", submitRenewal);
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
