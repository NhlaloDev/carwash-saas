import { User, Branch, AuditLog } from '../models/index.js';
import { signToken, verifyPassword } from '../lib/security.js';
import config from '../config.js';

export async function login(req, res) {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Enter your username and password.' });
  }
  const user = await User.authenticate(username, password);
  if (!user) {
    return res.status(401).json({ error: 'That username and password do not match.' });
  }
  await AuditLog.record({
    actorId: user.id, actorName: user.name, action: 'login', entity: 'user', entityId: user.id
  });
  const token = signToken({ sub: user.id, role: user.role, name: user.name });
  const branch = user.branchId ? await Branch.find(user.branchId) : null;
  return res.json({
    token,
    user: User.safe(user),
    branch,
    settings: { currency: config.currency, locale: config.locale, timezone: config.timezone }
  });
}

export async function me(req, res) {
  const branch = req.user.branchId ? await Branch.find(req.user.branchId) : null;
  res.json({
    user: req.user,
    branch,
    settings: { currency: config.currency, locale: config.locale, timezone: config.timezone }
  });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Choose a new password of at least 6 characters.' });
  }
  const full = await User.find(req.user.id);
  if (!verifyPassword(currentPassword, full.passwordHash)) {
    return res.status(400).json({ error: 'Your current password is not correct.' });
  }
  await User.setPassword(req.user.id, newPassword);
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name, action: 'password.change', entity: 'user', entityId: req.user.id
  });
  res.json({ ok: true });
}

export default { login, me, changePassword };
