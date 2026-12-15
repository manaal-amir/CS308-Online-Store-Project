//checks who can see the revenue report and which input is accepted
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/prisma', () => ({}));
jest.mock('../src/modules/reports/report.service', () => ({
  getRevenueReport: jest.fn(),
}));

const app = require('../src/app');
const reportService = require('../src/modules/reports/report.service');

process.env.JWT_SECRET = 'test-secret';

const URL = '/api/reports/revenue?from=2026-12-01&to=2026-12-31';

function get(url = URL, role = 'SALES_MANAGER') {
  const token = jwt.sign({ id: 1, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return request(app).get(url).set('Authorization', `Bearer ${token}`);
}

beforeEach(() => jest.resetAllMocks());

//test 1: guests cannot see the report
it('returns 401 without a token', async () => {
  expect((await request(app).get(URL)).status).toBe(401);
});

//test 2: no other role can either
it.each(['CUSTOMER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT'])('returns 403 for %s', async (role) => {
  expect((await get(URL, role)).status).toBe(403);
  expect(reportService.getRevenueReport).not.toHaveBeenCalled();
});

//test 3: the dates are passed to the service
it('returns the report to a sales manager', async () => {
  reportService.getRevenueReport.mockResolvedValue({ days: [] });
  const res = await get();
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ days: [] });
  expect(reportService.getRevenueReport).toHaveBeenCalledWith({
    from: '2026-12-01',
    to: '2026-12-31',
  });
});

//test 4: both dates are needed
it('returns 400 when a date is missing', async () => {
  expect((await get('/api/reports/revenue?from=2026-12-01')).status).toBe(400);
  expect(reportService.getRevenueReport).not.toHaveBeenCalled();
});
