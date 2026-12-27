# Vinyl Store Playwright tests

This TypeScript suite comes from PR #97, commit `90ff082`. Run it locally from
`vinyl-store/tests/e2e`. The JavaScript suite under `vinyl-store/e2e` is separate.
CI does not run these tests because they need PostgreSQL, two servers and Chrome.

## Prepare a test database

Install Node.js 22.12+ (tested with Node 24), npm, Google Chrome and Docker Compose.
Use the backend environment setup in the repository README, including a JWT secret
and a stable 64-character hex DATA_ENCRYPTION_KEY in `backend/.env`.

Use a dedicated database. Tests create accounts, orders, messages and products,
change prices and stock, and leave records behind. Never point the servers or
tests at production or your everyday development database.

These PowerShell commands start in the repository root. The credentials below
match the local Compose service. Wait for pg_isready to report accepting connections.
Run CREATE DATABASE only once.

```powershell
cd vinyl-store
docker compose up -d postgres
docker exec vinyl-db pg_isready -U vinyl -d postgres
docker exec vinyl-db psql -U vinyl -d postgres -c "CREATE DATABASE vinyl_store_e2e"
cd backend
npm ci
$env:DATABASE_URL = 'postgresql://vinyl:vinyl_dev@127.0.0.1:5432/vinyl_store_e2e'
$env:INVOICE_EMAIL_MODE = 'capture'
npx prisma generate
npx prisma migrate deploy
node prisma/seed.js
npm run encrypt:existing
```

The seed supplies the Vinyl category and the product, sales and support staff
accounts. The last command encrypts legacy test rows left by earlier versions.
Keep the same encryption key for subsequent runs.
The storage check uses the backend's authenticated decryption helper to verify
every encrypted card suffix. It reads DATA_ENCRYPTION_KEY from the test process
or falls back to `backend/.env`. If the test server overrides that key, use the
same override in the test terminal.

## Start the servers

In the same backend terminal, keep the database and mail settings above.

```powershell
$env:PORT = '3100'
$env:FRONTEND_URL = 'http://localhost:5180'
$env:RATE_LIMIT = 'off'
node src/server.js
```

In a second terminal from the repository root, point Vite at the test backend.

```powershell
cd vinyl-store/frontend
npm ci
$env:VITE_API_BASE_URL = 'http://localhost:3100'
npx vite --port 5180 --strictPort
```

## Run in a third terminal

```powershell
cd vinyl-store/tests/e2e
npm ci
$env:HEADLESS = '1'
$env:E2E_FRESH = '1'
npm test -- --list
npm test -- chat.spec sales-manager.spec refunds.spec
npm test
```

Remove HEADLESS for a visible Chrome window. Keep one worker because tests
share fixtures. E2E_FRESH creates two customers and four products per run.
Unset it to reuse the ignored `.fixtures.json` during debugging. After changing
databases, use fresh fixtures. Failure screenshots go to `test-results/`.
Stop each server with Ctrl+C when finished.

The new specs exercise a guest and agent exchanging live messages, a sales
manager saving and restoring a price, and approval and rejection of returns
with customer-visible results and stock checks. The restored specs cover
catalogue browsing, orders, reviews, staff workflows, security and navigation.

For custom ports, set E2E_WEB (default http://localhost:5180) and E2E_API
(default http://localhost:3100/api) in the test terminal and update both
servers accordingly. E2E_DATABASE_URL must match the backend DATABASE_URL
if you change the database above. Set E2E_BACKEND_LOG to a UTF-8 file capturing
backend stdout to include the optional invoice email log assertion.
