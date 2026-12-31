const userService = require('./user.service');

async function getMe(req, res, next) {
  try {
    const user = await userService.getMe(req.user.id);
    res.set('Cache-Control', 'private, no-store');
    res.status(200).json(user);
  } catch (err) {
    next(err);
  }
}

module.exports = { getMe };
