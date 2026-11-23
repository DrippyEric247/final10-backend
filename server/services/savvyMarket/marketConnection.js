/**
 * Dedicated MongoDB connection for Savvy Market Discovery.
 * This never falls back to the Final10 application connection.
 */

const mongoose = require('mongoose');
const { looksLikePlaceholder } = require('../../config/envValidation');

const MARKET_MODEL_FILES = [
  ['MarketEntity', '../../models/MarketEntity'],
  ['MarketOffer', '../../models/MarketOffer'],
  ['MarketRelationship', '../../models/MarketRelationship'],
  ['MarketObservation', '../../models/MarketObservation'],
  ['MarketValueSnapshot', '../../models/MarketValueSnapshot'],
  ['MarketResearchJob', '../../models/MarketResearchJob'],
  ['MarketSearchDemand', '../../models/MarketSearchDemand'],
  ['MarketResearchIssue', '../../models/MarketResearchIssue'],
  ['MarketCollectorRecord', '../../models/MarketCollectorRecord'],
];

let connectionPromise = null;

function databaseName(uri) {
  const raw = String(uri || '').trim();
  if (!raw) return '';
  try {
    const normalized = raw.replace(/^mongodb(?:\+srv)?:\/\//i, 'http://');
    return decodeURIComponent(new URL(normalized).pathname.replace(/^\//, '').split('/')[0] || '');
  } catch {
    return '';
  }
}

function describeMarketDatabase() {
  const uri = String(process.env.SAVVY_MARKET_MONGODB_URI || '').trim();
  const appUri = String(process.env.MONGODB_URI || '').trim();
  if (!uri || looksLikePlaceholder(uri)) {
    return {
      ok: false,
      code: 'MARKET_DB_MISSING',
      message: 'Savvy Market Discovery database is not configured. Set SAVVY_MARKET_MONGODB_URI to a database that is separate from the Final10 application database.',
      databaseName: null,
    };
  }
  const name = databaseName(uri);
  const appName = databaseName(appUri);
  if (!name) {
    return {
      ok: false,
      code: 'MARKET_DB_INVALID',
      message: 'SAVVY_MARKET_MONGODB_URI does not name a database.',
      databaseName: null,
    };
  }
  const reserved = new Set(['final10', 'admin', 'local', 'config']);
  if (
    reserved.has(name.toLowerCase())
    || (appName && name.toLowerCase() === appName.toLowerCase())
    || uri === appUri
  ) {
    return {
      ok: false,
      code: 'MARKET_DB_NOT_ISOLATED',
      message: 'SAVVY_MARKET_MONGODB_URI must use a different database from the Final10 application database.',
      databaseName: name,
    };
  }
  return { ok: true, code: 'MARKET_DB_CONFIGURED', message: 'Dedicated market database configured.', databaseName: name };
}

function marketDatabaseGuard(req, res, next) {
  const status = describeMarketDatabase();
  if (!status.ok) {
    return res.status(503).json({
      success: false,
      code: status.code,
      message: status.message,
    });
  }
  return next();
}

async function getRegisteredMarketModels() {
  const status = describeMarketDatabase();
  if (!status.ok) {
    const err = new Error(status.message);
    err.code = status.code;
    err.status = 503;
    throw err;
  }
  if (!connectionPromise) {
    const connection = mongoose.createConnection(process.env.SAVVY_MARKET_MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
      bufferCommands: false,
      maxPoolSize: 5,
    });
    connectionPromise = connection.asPromise().then((ready) => {
      const models = {};
      for (const [exportName, file] of MARKET_MODEL_FILES) {
        const { schema, modelName } = require(file);
        models[exportName] = ready.models[modelName] || ready.model(modelName, schema);
      }
      const appDatabase = databaseName(process.env.MONGODB_URI || '').toLowerCase();
      const connectedName = String(ready.name || '').toLowerCase();
      if (connectedName === 'final10' || (appDatabase && connectedName === appDatabase)) {
        throw Object.assign(new Error('Market connection resolved to the application database.'), {
          code: 'MARKET_DB_NOT_ISOLATED',
        });
      }
      return { connection: ready, models };
    }).catch((err) => {
      connectionPromise = null;
      throw err;
    });
  }
  const ready = await connectionPromise;
  return ready.models;
}

function resetMarketConnectionForTests() {
  connectionPromise = null;
}

module.exports = {
  databaseName,
  describeMarketDatabase,
  marketDatabaseGuard,
  getRegisteredMarketModels,
  resetMarketConnectionForTests,
};
