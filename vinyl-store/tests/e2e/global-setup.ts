import fs from 'node:fs';
import { api, register, token, setStock, FX_FILE, STAFF, Fixtures } from './helpers';

// Creates fresh per-run test data through the app's own API:
// customers A and B (signup) and products with stock 50, 1, 0 (product manager API).
export default async function globalSetup() {
  // Reuse fixtures within one session so single-file runs keep the same accounts.
  if (fs.existsSync(FX_FILE) && !process.env.E2E_FRESH) {
    const f = JSON.parse(fs.readFileSync(FX_FILE, 'utf8'));
    const ok = await api('GET', `/products/${f.normal}`);
    if (ok.status === 200) return;
  }
  const run = Date.now().toString(36);
  const customerA = `e2e.a.${run}@test.local`;
  const customerB = `e2e.b.${run}@test.local`;
  for (const e of [customerA, customerB]) {
    const r = await register(e, e.includes('.a.') ? 'Alice' : 'Bob');
    if (r.status >= 300) throw new Error(`register ${e}: ${r.status} ${JSON.stringify(r.data)}`);
  }
  const pm = await token(STAFF.pm);
  const opts = await api('GET', '/products/options', pm);
  const categoryId = opts.data.categories.find((c: any) => c.name === 'Vinyl').id;
  const keyword = `zephyrquartz${run}`;
  const mk = async (name: string, quantity: number, extra = '') => {
    const r = await api('POST', '/products', pm, {
      name,
      model: '180g E2E Pressing',
      serialNumber: `E2E-${run}-${name.replace(/\W/g, '')}`,
      distributor: 'E2E Distribution Ltd',
      warrantyStatus: '1-year warranty',
      description: `Test record for automated checks. ${extra}`,
      quantity: Math.max(quantity, 1),
      price: 123.45,
      categoryId,
    });
    if (r.status >= 300) throw new Error(`create ${name}: ${r.status} ${JSON.stringify(r.data)}`);
    // quantity 0 is set via the stock endpoint so the create path is exercised with a valid value
    if (quantity === 0) await setStock(pm, r.data.id, 0);
    return r.data.id as number;
  };
  const normalName = `E2E Normal ${run}`;
  const fx: Fixtures = {
    run,
    customerA,
    customerB,
    normal: await mk(normalName, 50, keyword),
    lastUnit: await mk(`E2E Last Unit ${run}`, 1),
    soldOut: await mk(`E2E Sold Out ${run}`, 0),
    race: await mk(`E2E Race ${run}`, 1),
    keyword,
    normalName,
    categoryId,
  };
  fs.writeFileSync(FX_FILE, JSON.stringify(fx, null, 2));
  console.log(`[setup] run=${run} A=${customerA} B=${customerB} products=${fx.normal},${fx.lastUnit},${fx.soldOut},${fx.race}`);
}
