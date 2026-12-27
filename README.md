# Finance

A Netlify-hosted finance dashboard for viewing bank accounts, deposits, and withdrawals, with a deposit renewal workflow backed by Neon.

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` to your Neon connection string.
3. Set `FINANCE_APP_PASSWORD` to a unique password (at least 12 characters) and `SESSION_SECRET` to a random secret of at least 32 characters. For example, generate one with `openssl rand -base64 32`.
4. Run `npm run dev`.

The app expects the case-sensitive `FINANCE` schema and the `ACCOUNT`, `DEPOSIT`, and `WITHDRAWL` tables shown in the provided schema screenshots. Set all three environment variables in the Netlify site settings when deploying. The dashboard and API require the configured password; a successful sign-in is kept in an HTTP-only session cookie for 12 hours.

## Renewing a deposit

Choose an open deposit and enter its new rate, maturity date, principal, and projected maturity value. The form also allows an optional replacement certificate number; leaving it blank keeps the existing `GIC` value. The new deposit copies the other fields from the original. Its issue date and the linked `WITHDRAWL` transaction date are the original deposit's maturity date, and the withdrawal amount is always taken from the new deposit's principal.

Deposits with an existing withdrawal are treated as already renewed and cannot be renewed again.
