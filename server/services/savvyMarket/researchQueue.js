/**
 * Bounded in-process worker. Production should run this inside the server
 * process only when SAVVY_MARKET_DISCOVERY_WORKER=true, behind the job lease
 * used by the scheduler. The interface is the queue object below.
 */

const { runResearchJob } = require('./researchOrchestrator');

function createResearchQueue({ store, getProvider, limits, allowFixtures = false }) {
  let started = false;
  let busy = false;
  const waiting = [];

  async function pump() {
    if (!started || busy) return;
    busy = true;
    let claimed = null;
    try {
      claimed = await store.claimNextQueued();
      if (!claimed) return;
      await runResearchJob(claimed.id, {
        store,
        provider: getProvider(),
        limits,
        allowFixtures,
      });
    } finally {
      busy = false;
      if (started && claimed) setImmediate(pump);
    }
  }

  let timer = null;

  return {
    start() {
      started = true;
      if (!timer) timer = setInterval(() => { void pump(); }, 1000);
      setImmediate(pump);
    },
    stop() {
      started = false;
      if (timer) clearInterval(timer);
      timer = null;
    },
    isStarted() {
      return started;
    },
    enqueue(jobId) {
      waiting.push(jobId);
      if (started) setImmediate(pump);
    },
    pump,
  };
}

module.exports = { createResearchQueue };
