// Route unit tests exercise auth with signed tokens and without a database.
jest.mock('../src/modules/auth/tokenRevocation', () => ({
  isTokenRevoked: async () => false,
}));
