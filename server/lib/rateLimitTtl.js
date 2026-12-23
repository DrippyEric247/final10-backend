/**
 * Ensure distributed rate-limit buckets expire automatically.
 * Creating or converting a TTL index does not rewrite customer records.
 */

const mongoose = require('mongoose');

const COLLECTION = 'distributedratelimitbuckets';

async function inspectRateLimitTtl() {
  const db = mongoose.connection.db;
  if (!db) {
    return { ok: false, reason: 'mongo_unavailable' };
  }
  const collections = await db.listCollections({ name: COLLECTION }).toArray();
  if (!collections.length) {
    return { ok: true, collectionPresent: false, ttlPresent: false };
  }
  const indexes = await db.collection(COLLECTION).indexes();
  const expires = indexes.find((idx) => idx.key && idx.key.expiresAt === 1);
  return {
    ok: true,
    collectionPresent: true,
    indexName: expires ? expires.name : null,
    expireAfterSeconds: expires && expires.expireAfterSeconds != null ? expires.expireAfterSeconds : null,
    ttlPresent: Boolean(expires && expires.expireAfterSeconds === 0),
    indexes: indexes.map((idx) => ({
      name: idx.name,
      key: idx.key,
      expireAfterSeconds: idx.expireAfterSeconds ?? null,
    })),
  };
}

async function ensureRateLimitTtl({ apply = false } = {}) {
  const before = await inspectRateLimitTtl();
  if (!before.collectionPresent) {
    if (!apply) return { ...before, applied: false, pending: true };
    await mongoose.connection.db.createCollection(COLLECTION).catch(() => {});
  }

  const current = await inspectRateLimitTtl();
  if (current.ttlPresent) {
    return { ...current, applied: false, alreadyCorrect: true };
  }

  if (!apply) {
    return { ...current, applied: false, pending: true };
  }

  const collection = mongoose.connection.db.collection(COLLECTION);
  if (current.indexName) {
    try {
      await mongoose.connection.db.command({
        collMod: COLLECTION,
        index: {
          name: current.indexName,
          expireAfterSeconds: 0,
        },
      });
    } catch (collModErr) {
      // Atlas app users often cannot collMod. Recreating the TTL index is
      // non-destructive to documents and is enough for MongoDB to expire rows.
      await collection.dropIndex(current.indexName);
      await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'expiresAt_1' });
    }
  } else {
    await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'expiresAt_1' });
  }

  const after = await inspectRateLimitTtl();
  return { ...after, applied: true, alreadyCorrect: false };
}

module.exports = {
  inspectRateLimitTtl,
  ensureRateLimitTtl,
};
