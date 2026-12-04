# End-to-end tests (Playwright)

Tests the whole store (frontend + backend + DB) against a separate test database.

## Run

```bash
# 1. test DB (once): create, migrate, seed. Your normal vinyl_store DB is not touched.
docker exec vinyl-db psql -U vinyl -d postgres -c "CREATE DATABASE vinyl_store_e2e"
cd vinyl-store/backend
DATABASE_URL="postgresql://vinyl:vinyl_dev@127.0.0.1:5432/vinyl_store_e2e?schema=public" npx prisma migrate deploy
DATABASE_URL="postgresql://vinyl:vinyl_dev@127.0.0.1:5432/vinyl_store_e2e?schema=public" node prisma/seed.js

# 2. servers on test ports (separate terminals)
DATABASE_URL="postgresql://vinyl:vinyl_dev@127.0.0.1:5432/vinyl_store_e2e?schema=public" PORT=3100 FRONTEND_URL=http://localhost:5180 node src/server.js > backend.log
cd ../frontend && VITE_API_BASE_URL=http://localhost:3100 npx vite --port 5180 --strictPort

# 3. tests (headed Chrome, slowMo 300; HEADLESS=1 to hide the browser)
cd ../tests/e2e && npm install
E2E_BACKEND_LOG=../../backend/backend.log npx playwright test --reporter=line   # all
npx playwright test specs/demo1-orders.spec.ts                                   # one area
```

Env overrides: `E2E_WEB`, `E2E_API`, `E2E_DATABASE_URL`, `E2E_BACKEND_LOG` (enables the invoice-email log check), `E2E_FRESH=1` (new test accounts/products).

## Files

| File | Covers |
| --- | --- |
| `global-setup.ts` | Signs up customers A and B, creates products with stock 50 / 1 / 0 through the PM API |
| `helpers.ts` | API, login, cart, checkout, DB and reporting helpers |
| `specs/demo1-catalog.spec.ts` | R1, R7, R9 |
| `specs/demo1-orders.spec.ts` | R3, R4, R15, double submit, cart limits, last-unit race |
| `specs/demo1-reviews.spec.ts` | R5 |
| `specs/security.spec.ts` | Roles, tokens, IDOR, order rules, input validation, DB storage, R18 load (API only, one line per check) |
| `specs/later.spec.ts` | R6/R8, R10/R17, R11, R12, R14 |
| `specs/website.spec.ts` | Console/network errors, 404, refresh/back, link crawl, 375px, logout |
