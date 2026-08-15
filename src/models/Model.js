/**
 * Model.js — the base every model extends.
 *
 * Models own the shape of a record and the rules for changing it. Controllers
 * are not allowed to reach past a model into the store.
 */
import { read, mutate } from '../lib/store.js';
import { newId } from '../lib/ids.js';

export class Model {
  constructor(collection, idPrefix) {
    this.collection = collection;
    this.idPrefix = idPrefix;
  }

  async all() {
    return read(this.collection);
  }

  /** Everything not archived — the default view for most screens. */
  async active() {
    const rows = await this.all();
    return rows.filter((r) => !r.archivedAt);
  }

  async find(id) {
    if (!id) return null;
    const rows = await this.all();
    return rows.find((r) => r.id === id) || null;
  }

  async findBy(predicate) {
    const rows = await this.all();
    return rows.find(predicate) || null;
  }

  async filter(predicate) {
    const rows = await this.all();
    return rows.filter(predicate);
  }

  async create(attrs) {
    const now = new Date().toISOString();
    const record = {
      id: newId(this.idPrefix),
      ...attrs,
      createdAt: now,
      updatedAt: now
    };
    await mutate(this.collection, (rows) => { rows.push(record); });
    return record;
  }

  async update(id, changes) {
    return mutate(this.collection, (rows) => {
      const row = rows.find((r) => r.id === id);
      if (!row) return null;
      Object.assign(row, changes, { updatedAt: new Date().toISOString() });
      return row;
    });
  }

  /** Archive rather than delete: history in old jobs must stay readable. */
  async archive(id) {
    return this.update(id, { archivedAt: new Date().toISOString() });
  }

  async restore(id) {
    return this.update(id, { archivedAt: null });
  }

  async destroy(id) {
    return mutate(this.collection, (rows) => {
      const index = rows.findIndex((r) => r.id === id);
      if (index === -1) return false;
      rows.splice(index, 1);
      return true;
    });
  }
}

export default Model;
