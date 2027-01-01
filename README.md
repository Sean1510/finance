# Finance

A Netlify-hosted finance dashboard for viewing bank accounts, deposits, withdrawals, and transactions, with a deposit renewal workflow backed by Neon.

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` to your Neon connection string.
3. Set `FINANCE_APP_PASSWORD` to a unique password (at least 12 characters) and `SESSION_SECRET` to a random secret of at least 32 characters. For example, generate one with `openssl rand -base64 32`.
4. Run `npm run dev`.

The app expects the case-sensitive `FINANCE` schema and the `ACCOUNT`, `DEPOSIT`, and `WITHDRAWL` tables shown in the provided schema screenshots. Set all three environment variables in the Netlify site settings when deploying. The dashboard and API require the configured password; a successful sign-in is kept in an HTTP-only session cookie for 12 hours.

## Account details

Before using account creation, run [`db/migrations/001_add_account_details.sql`](db/migrations/001_add_account_details.sql) in the Neon SQL Editor. It adds the account holder, bank name, joint-account flag, and initial balance fields. Existing accounts keep their current details; the new joint-account flag and initial balance default to `false` and `0`.

Use **Add account** in the dashboard to create an account. When **Joint account** is selected, enter the second holder's name; the app saves one account row per holder with the same bank, account numbers, type, joint flag, and initial balance in one database transaction. A bank and account number already present in `ACCOUNT` cannot be added again. Bank names display with a logo-style mark based on the bank name (including common Canadian banks), rather than using the institution number as the bank identity.

The dashboard has Overview, Deposits, Withdrawals, and Transactions views. Each view is a sortable table with a filter control for every data column; bank and account-holder columns have dropdown filters. Use **Clear filters** to reset a view's column filters.

Use `npm run dev` or deploy through Netlify so the finance and authentication functions are available. If an API route returns an HTML page instead of JSON, the app reports the HTTP status and reminds you to use Netlify Functions rather than a static-only preview.

## Renewing a deposit

Choose an open deposit and enter its new rate, maturity date, principal, and projected maturity value. The form also allows an optional replacement certificate number; leaving it blank keeps the existing `CERTIFICATE NUMBER` value. The new deposit copies the other fields from the original. Its issue date and the linked `WITHDRAWL` transaction date are the original deposit's maturity date. The linked withdrawal records the original principal as `PRINCIPAL WITHDRAWN` and the new deposit's principal as `TOTAL WITHDRAWN`.

Deposits with an existing withdrawal are treated as already renewed and cannot be renewed again.

## Adding a deposit

Use **Add deposit** on the Deposits view to enter the certificate details, issue/maturity dates, values, redeemability, and maturity instructions. The account selector displays account numbers and holder/bank details for selection, but saves the selected `ACCOUNT.id` to `DEPOSIT."ACCOUNT ID"`. Payment frequency defaults to `At Maturity`; choose **Other…** to enter a custom frequency. Select the funding chequing or savings account from the same holder and bank; its `ACCOUNT.id` is stored on the deposit to help suggest an imported `Outcome` transaction. Adding a deposit no longer creates a transaction.

For brokerage holdings, set `ACCOUNT.TYPE` to a value beginning with `Security/Stock`, for example `Security/Stock - FHSA - Investor's Edge`. The add-deposit form then makes interest rate, maturity date, projected maturity value, and maturity instructions optional/not applicable. Use the certificate number field for the ticker or other holding identifier. Securities still require an issue date, principal, payment frequency, redeemability choice, and a same-holder/same-bank funding account.

Selecting **Deposit both Principal and Interest into my CIBC account** reveals the payout-account selector. It only lists chequing or savings accounts for the same holder at the same bank, and saves the selected `ACCOUNT.id` to `DEPOSIT."DEPOSITED TO BANK ACCOUNT"`. The server verifies both account references before inserting the deposit.

## Withdrawals

Before using deposit withdrawals, run [`db/migrations/002_withdrawal_details.sql`](db/migrations/002_withdrawal_details.sql) in the Neon SQL Editor. It renames `WITHDRAWL.AMOUNT` to `TOTAL WITHDRAWN`, adds the partial-redeem indicator, principal-withdrawn amount, and withdrawal plan, and marks existing withdrawal records as automatic renewals.

Run [`db/migrations/004_deposit_certificate_and_securities.sql`](db/migrations/004_deposit_certificate_and_securities.sql) to rename `DEPOSIT.GIC` to `DEPOSIT.CERTIFICATE NUMBER` and allow missing maturity-only values for securities. This migration does not rename `WITHDRAWL.GIC`, which continues to reference the deposit row ID.

Each open deposit can be partially or fully withdrawn. Full withdrawals record the entire current principal and close that deposit; the editable total-withdrawn field defaults to the projected maturity value when available. Partial withdrawals create a new deposit record for the remaining principal and reduce projected maturity value proportionally; prior deposit details are preserved. Non-redeemable deposits and RRSP deposits require a withdrawal plan (such as HBP or LLP), even when redeemable.

Select two or more open deposits with different certificate numbers under the same `ACCOUNT ID` and choose **Withdraw selected** to combine full withdrawals. The form records one full-withdrawal row per deposit and stores the selected destination account on each withdrawal; it no longer creates a transaction. The deposits must use one valid same-holder, same-bank chequing or savings destination; conflicting payout-account instructions cannot be combined.

Before using manual withdrawals, run [`db/migrations/003_create_transactions.sql`](db/migrations/003_create_transactions.sql). It creates `FINANCE.TRANSACTIONS`, with an account foreign key, transaction date, positive amount, Income/Outcome direction, and a flexible category text field. Withdrawals store the selected destination account for later matching; they no longer create transactions. Automatic renewals do not create transactions.

Suggested transaction categories include Account-to-account transfer, Housing, Utilities, Groceries, Dining, Transportation, Healthcare, Insurance, Shopping, Education, Childcare, Entertainment, Travel, Personal care, Debt/loan payment, Savings/investments, Fees/interest, Income, and Other. Categories are stored as text so the list can grow as receipt scanning is added. Automatic renewals are recorded as non-partial withdrawals with `PRINCIPAL WITHDRAWN` equal to the original principal, `TOTAL WITHDRAWN` equal to the renewed principal, and the plan set to `Automatic renewal`.

## Importing bank transactions

Run [`db/migrations/005_transactions_receipts_expenses.sql`](db/migrations/005_transactions_receipts_expenses.sql) after the existing account, withdrawal, and transaction migrations. It adds import metadata and the receipt/expense tables. Then run [`db/migrations/006_transaction_links.sql`](db/migrations/006_transaction_links.sql) to store deposit funding accounts, withdrawal destination accounts, and manual transaction links, followed by [`db/migrations/007_expense_comments.sql`](db/migrations/007_expense_comments.sql) to add optional comments to receipt line items and [`db/migrations/008_expense_pricing.sql`](db/migrations/008_expense_pricing.sql) to store unit price, quantity, and tax rate.

In **Transactions**, choose **Import CSV**, select the chequing, savings, or credit-card account, choose the bank's CSV export, then map its columns and review the preview before importing. The importer accepts ISO dates (`YYYY-MM-DD`) and US-style dates (`MM/DD/YYYY`), one signed amount column or separate debit/credit columns, and up to 2,000 rows per import. Mapping the bank's transaction/reference ID is recommended for reliable duplicate detection; without one, the app uses a row fingerprint. Re-imported rows are skipped and reported as duplicates.

For a signed Amount column with no mapped Direction, positive/negative values default to Income/Outcome for bank accounts and Outcome/Income for credit cards. A mapped Direction column or separate Debit/Credit columns determine direction directly.

Select one or more transaction rows, choose a category, and select **Update selected** to change categories in one save. Use **Match activity** on a transaction to link it to a deposit or withdrawal. Outcome transactions suggest deposits with the same issue date and principal; Income transactions suggest withdrawals with the same date and total withdrawn. Recorded funding/destination accounts provide an additional suggestion signal. Receipt review and **Match receipt** on an Outcome transaction use the same matcher: candidates are scoped to the account, then ranked by amount, merchant text, masked card digits, and date. Date is a soft signal because credit-card transaction dates can differ from receipt dates. Suggestions are not automatic, and receipts can also be searched or matched manually. Receipts can be uploaded before their bank transactions arrive; after importing those transactions, refresh the dashboard and reopen the receipt review to see suggestions. A combined withdrawal transaction can be linked to multiple withdrawal records from the same deposit account. A bank transaction can be linked either to a receipt or to deposits/withdrawals, not both.

## Receipt capture and expense reports

In **Expenses**, choose **Capture receipt**, select the account used for the purchase, then scan the generated QR code with a phone. The QR link is single-use and expires after 15 minutes. The phone page accepts JPEG, PNG, WebP, or PDF files up to 4 MB. Receipt files are stored in a private Netlify Blobs store; the database stores their metadata, review information, transaction match, and categorized line items.

Open **Review** for an uploaded receipt to enter the merchant, date, and total; match it to an imported transaction; and add/edit categorized expense lines with optional comments (up to 500 characters per line). Enter each unit price before tax, a quantity (up to two decimal places), and a tax rate of 0%, 5%, or 13%. The line total is calculated from these values but remains editable for rounding or other adjustments. Existing line items without pricing details retain their saved totals and are not assigned an assumed tax rate. **Expenses** summarizes reviewed receipts and categorized line items by month and category, including price, quantity, tax rate, and comments. Receipt contents are not sent to an AI service in this MVP; review and categorization are manual.
