/**
 * Market-database writes cannot carry fixture evidence or a live-discovery label.
 * The in-memory store used by tests and the beta sample may keep fixtures.
 */

function assertCollectorRecordWritable(record, storeKind) {
  if (!record || !record.identityKey) {
    const err = new Error('Collector record is missing an identity.');
    err.code = 'COLLECTOR_RECORD_INVALID';
    throw err;
  }
  if (record.evidenceOrigin === 'mock_fixture' && storeKind !== 'memory') {
    const err = new Error('Mock collector records cannot be written to the market database.');
    err.code = 'MOCK_COLLECTOR_RECORD_BLOCKED';
    throw err;
  }
  if (record.liveMarketDiscovery === true) {
    const err = new Error('Collector records cannot be stored as live market discoveries.');
    err.code = 'LIVE_DISCOVERY_LABEL_BLOCKED';
    throw err;
  }
  return {
    ...record,
    liveMarketDiscovery: false,
  };
}

module.exports = {
  assertCollectorRecordWritable,
};
