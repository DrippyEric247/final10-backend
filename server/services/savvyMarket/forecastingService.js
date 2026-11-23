/**
 * Forecasting interface for a later validated model.
 * V0.1 always returns unavailable and never emits a number.
 */

function getMarketForecast() {
  return {
    available: false,
    prediction: null,
    horizon: null,
    method: null,
    reason:
      'Predictions are unavailable until a validated forecasting model and adequate historical data exist.',
  };
}

module.exports = {
  getMarketForecast,
};
