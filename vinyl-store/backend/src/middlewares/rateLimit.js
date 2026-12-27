//a small in-memory rate limit, so nobody can guess passwords by trying thousands of times
//it counts requests per ip address in a fixed time window, no extra package is needed
//the counts live in this server process only, which is enough for one backend instance
//skipSuccessful: only failed requests count, e.g. wrong passwords, so normal logins are never blocked
//set RATE_LIMIT=off in .env to turn it off, e.g. for the playwright tests that log in many times
function rateLimit({ windowMs, max, message, skipSuccessful = false }) {
  const hits = new Map();

  //old windows are removed now and then so the map does not keep growing
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  //the timer must not keep node (or jest) running on its own
  sweep.unref();

  function limiter(req, res, next) {
    if (process.env.RATE_LIMIT === 'off') return next();

    const key = req.ip;
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: message });
    }

    //a request that worked is taken off the count again
    if (skipSuccessful) {
      res.on('finish', () => {
        if (res.statusCode < 400) entry.count -= 1;
      });
    }
    next();
  }

  //tests use this to start from zero
  limiter.reset = () => hits.clear();
  return limiter;
}

module.exports = rateLimit;
