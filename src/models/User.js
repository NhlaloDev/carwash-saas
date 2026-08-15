import Model from './Model.js';
import { hashPassword, verifyPassword } from '../lib/security.js';

export const ROLES = ['admin', 'supervisor', 'washer'];

export const ROLE_LABELS = {
  admin: 'Owner / Admin',
  supervisor: 'Supervisor',
  washer: 'Washer'
};

class UserModel extends Model {
  constructor() { super('users', 'usr'); }

  /** Strip the credential before anything leaves the server. */
  safe(user) {
    if (!user) return null;
    const { passwordHash, ...rest } = user;
    return rest;
  }

  async byUsername(username) {
    const wanted = String(username || '').trim().toLowerCase();
    return this.findBy((u) => u.username.toLowerCase() === wanted);
  }

  async washers() {
    const rows = await this.active();
    return rows.filter((u) => u.role === 'washer');
  }

  async createUser({ name, username, password, role, phone, branchId, commissionRate }) {
    return this.create({
      name: String(name).trim(),
      username: String(username).trim().toLowerCase(),
      passwordHash: hashPassword(password),
      role: ROLES.includes(role) ? role : 'washer',
      phone: phone || '',
      branchId: branchId || null,
      commissionRate: Number.isFinite(Number(commissionRate)) ? Number(commissionRate) : 0.3,
      active: true,
      lastLoginAt: null,
      archivedAt: null
    });
  }

  async setPassword(id, password) {
    return this.update(id, { passwordHash: hashPassword(password) });
  }

  async authenticate(username, password) {
    const user = await this.byUsername(username);
    if (!user || user.archivedAt || user.active === false) return null;
    if (!verifyPassword(password, user.passwordHash)) return null;
    await this.update(user.id, { lastLoginAt: new Date().toISOString() });
    return user;
  }
}

export const User = new UserModel();
export default User;
