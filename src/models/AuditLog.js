import Model from './Model.js';

class AuditLogModel extends Model {
  constructor() { super('audit_logs', 'aud'); }

  /**
   * Details are cloned before storage — an audit line that shares a reference
   * with a live record would silently rewrite itself on the next update.
   */
  async record({ actorId, actorName, action, entity, entityId, details = {} }) {
    return this.create({
      actorId: actorId || null,
      actorName: actorName || 'system',
      action,
      entity,
      entityId: entityId || null,
      details: structuredClone(details),
      at: new Date().toISOString()
    });
  }

  async recent(limit = 100) {
    const rows = await this.all();
    return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }
}

export const AuditLog = new AuditLogModel();
export default AuditLog;
