const jwt = require('jsonwebtoken');

function tokenFromRequest(req) {
  const bearer = req.headers.authorization;
  if (bearer && bearer.startsWith('Bearer ')) return bearer.slice(7);
  return req.cookies?.token;
}

function authRequired(req, res, next) {
  const token = tokenFromRequest(req);
  if (!token) return res.status(401).json({ message: 'Please log in to continue.' });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (_error) {
    return res.status(401).json({ message: 'Your session is invalid or has expired.' });
  }
}

function optionalAuth(req, _res, next) {
  const token = tokenFromRequest(req);
  if (token) {
    try { req.user = jwt.verify(token, process.env.JWT_SECRET); } catch (_error) { req.user = null; }
  }
  next();
}

module.exports = { authRequired, optionalAuth };
