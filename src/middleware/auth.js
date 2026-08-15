import { verifyToken } from '../lib/security.js';
import { User } from '../models/index.js';

/** Attaches req.user, or answers 401. */
export async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    }
    const user = await User.find(payload.sub);
    if (!user || user.archivedAt || user.active === false) {
      return res.status(401).json({ error: 'This account is no longer active.' });
    }
    req.user = User.safe(user);
    return next();
  } catch (err) {
    return next(err);
  }
}

/** Gate a route to specific roles. */
export function allow(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Your role does not have access to this.' });
    }
    return next();
  };
}

export const managers = allow('admin', 'supervisor');

export default { authenticate, allow, managers };
