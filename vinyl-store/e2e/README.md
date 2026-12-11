# End-to-end tests (Playwright)

These tests open a real browser and use the store like a customer would, against the
real frontend, backend and the **seeded** PostgreSQL database.

| Test | What it checks |
|---|---|
| `guest-checkout.spec.js` | Guest adds a record → checkout asks to sign in → cart is kept after sign-in → mock card payment → invoice shown → stock goes down by 1 → order shows as Processing |
| `out-of-stock.spec.js` | An out-of-stock record is found by search, but "Out of Stock" is shown and it can't be added to the cart |
| `order-history.spec.js` | The test customer sees the seeded delivered order in My Orders |
| `cancel-order.spec.js` | Customer cancels a Processing order → refund notice → status becomes Cancelled → stock is given back |
| `comment-approval.spec.js` | Customer comments on a delivered record → hidden from visitors → product manager approves it → visible on the product page |

## First-time setup

```bash
cd vinyl-store/e2e
npm install
npx playwright install chromium
```

## Running

1. Start the database: `docker compose up -d` (from `vinyl-store/`).
2. Make sure `backend/.env` exists and migrations are applied (`npx prisma@5 migrate dev`).
3. Run the tests from `vinyl-store/e2e`:

```bash
npm test              # headless
npm run test:headed   # watch the browser
npm run test:ui       # Playwright's interactive runner
npm run report        # open the HTML report of the last run
```

Before the tests start, Playwright runs `npx prisma@5 db seed` and starts the backend
(`:3000`) and frontend (`:5173`) if they are not already running. If you already have them
running with `npm run dev`, it reuses them.

## Notes

- Tests use the normal dev database and the seeded account `customer@vinylstore.test` / `Test1234!`.
- The checkout test places a real order, so each run lowers one product's stock by 1. It picks
  any product with at least 2 copies left, so it keeps working across runs.
- The checkout and cancel tests empty the test customer's saved cart before they start.
- The comment test uses "L.A. Woman" (the seed gives the customer a delivered order of it) and the
  seeded product manager `product@vinylstore.test`. Each run adds one approved comment with a
  unique text. If an earlier run left a pending comment on that record, it is rejected first,
  because only one pending comment per record is allowed.
- Set `E2E_SKIP_SEED=1` to skip the seed step.
