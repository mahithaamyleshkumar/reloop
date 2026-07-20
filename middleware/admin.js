function adminRequired(req, res, next) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Administrator access is required.' });
  }
  next();
}

module.exports = adminRequired;
