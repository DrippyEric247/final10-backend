import {
  isActiveMarketJob,
  recallActiveMarketJob,
  rememberActiveMarketJob,
} from '../savvyMarketJobSession';

describe('savvy market job session', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  test('keeps an active job for the same query and drops it when the job finishes', () => {
    rememberActiveMarketJob('Shure SM7B microphone', { id: 'job_1', status: 'running' });
    expect(recallActiveMarketJob('Shure SM7B microphone').jobId).toBe('job_1');
    expect(recallActiveMarketJob('other query')).toBeNull();
    expect(isActiveMarketJob({ id: 'job_1', status: 'running' })).toBe(true);

    rememberActiveMarketJob('Shure SM7B microphone', { id: 'job_1', status: 'completed' });
    expect(recallActiveMarketJob('Shure SM7B microphone')).toBeNull();
    expect(isActiveMarketJob({ id: 'job_1', status: 'completed' })).toBe(false);
  });
});
