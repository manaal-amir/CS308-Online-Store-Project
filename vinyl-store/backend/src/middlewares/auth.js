const jwt = require('jsonwebtoken');
const { isTokenRevoked } = require('../modules/auth/tokenRevocation');

async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }
  const token = header.split(' ')[1];
  let user;
  try {
    user = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  if (!Number.isFinite(user?.exp)) {
    return res.status(401).json({ error: 'Invalid token' });
  }
  try {
    if (await isTokenRevoked(token)) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    req.user = user;
    req.authToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}

module.exports = { authenticate, authorize };
