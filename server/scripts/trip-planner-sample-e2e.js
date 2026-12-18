/**
 * Runs one Chicago sample trip through the shared planner service and prints evidence.
 * Does not connect to MongoDB, Booking.com, or Savvy Core wallets.
 */
const { runSampleTripScenario } = require('../services/tripPlanner/sampleTripScenario');

runSampleTripScenario()
  .then((result) => {
    const evidence = {
      label: result.pass ? 'EYESPYSAVVY × FINAL10 SAMPLE TRIP: PASS' : 'EYESPYSAVVY × FINAL10 SAMPLE TRIP: FAIL',
      ranAt: new Date().toISOString(),
      functions: {
        tripIdAndHandoff: 'real',
        authorization: 'real',
        final10CatalogDiscovery: 'real_curated_catalog',
        lodging: 'mock',
        transportation: 'mock',
        foodSamples: 'mock',
        aigoRoutes: 'mock',
        bookingComDemandApi: 'blocked_external',
        savvyEarnOnThisFlow: 'not_awarded',
      },
      ...result,
    };
    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
    process.exit(result.pass ? 0 : 1);
  })
  .catch((err) => {
    process.stderr.write(`${err.stack || err.message}\n`);
    process.exit(1);
  });
