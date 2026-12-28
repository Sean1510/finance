# Finance

A Netlify-hosted finance dashboard for viewing bank accounts, deposits, and withdrawals, with a deposit renewal workflow backed by Neon.

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` to your Neon connection string.
3. Set `FINANCE_APP_PASSWORD` to a unique password (at least 12 characters) and `SESSION_SECRET` to a random secret of at least 32 characters. For example, generate one with `openssl rand -base64 32`.
4. Run `npm run dev`.

The app expects the case-sensitive `FINANCE` schema and the `ACCOUNT`, `DEPOSIT`, and `WITHDRAWL` tables shown in the provided schema screenshots. Set all three environment variables in the Netlify site settings when deploying. The dashboard and API require the configured password; a successful sign-in is kept in an HTTP-only session cookie for 12 hours.

## Account details

Before using account creation, run [`db/migrations/001_add_account_details.sql`](db/migrations/001_add_account_details.sql) in the Neon SQL Editor. It adds the account holder, bank name, joint-account flag, and initial balance fields. Existing accounts keep their current details; the new joint-account flag and initial balance default to `false` and `0`.

Use **Add account** in the dashboard to create an account. When **Joint account** is selected, enter the second holder's name; the app saves one account row per holder with the same bank, account numbers, type, joint flag, and initial balance in one database statement. Bank cards and deposit/withdrawal account labels display a bank logo-style mark based on the bank name (including common Canadian banks), rather than using the institution number as the bank identity.

Use `npm run dev` or deploy through Netlify so the finance and authentication functions are available. If an API route returns an HTML page instead of JSON, the app reports the HTTP status and reminds you to use Netlify Functions rather than a static-only preview.

## Renewing a deposit

Choose an open deposit and enter its new rate, maturity date, principal, and projected maturity value. The form also allows an optional replacement certificate number; leaving it blank keeps the existing `GIC` value. The new deposit copies the other fields from the original. Its issue date and the linked `WITHDRAWL` transaction date are the original deposit's maturity date, and the withdrawal amount is always taken from the new deposit's principal.

Deposits with an existing withdrawal are treated as already renewed and cannot be renewed again.

## Withdrawals

Before using deposit withdrawals, run [`db/migrations/002_withdrawal_details.sql`](db/migrations/002_withdrawal_details.sql) in the Neon SQL Editor. It renames `WITHDRAWL.AMOUNT` to `TOTAL WITHDRAWN`, adds the partial-redeem indicator, principal-withdrawn amount, and withdrawal plan, and marks existing withdrawal records as automatic renewals.

Each open deposit can be partially or fully withdrawn. Full withdrawals record the entire current principal and close that deposit. Partial withdrawals create a new deposit record for the remaining principal and reduce projected maturity value proportionally; prior deposit details are preserved. Non-redeemable deposits require a withdrawal plan (such as HBP or LLP). Automatic renewals are recorded as non-partial withdrawals with principal and total set to the renewed principal and the plan set to `Automatic renewal`.
