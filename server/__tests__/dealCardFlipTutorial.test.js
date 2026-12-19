const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const users = require('../routes/users');

test('only the authenticated account can claim its automatic Deal Card tutorial, once across devices', async () => {
  const completed = new Set();
  const verify = jest.spyOn(jwt, 'verify').mockImplementation((token) => ({ sub: token.split(':')[0] }));
  const findUser = jest.spyOn(User, 'findById').mockImplementation((id) => ({
    select: async () => ({ id }),
  }));
  const update = jest.spyOn(User, 'updateOne').mockImplementation(async (filter, patch) => {
    expect(filter.dealCardFlipTutorialSeen).toEqual({ $ne: true });
    expect(patch).toEqual({ $set: { dealCardFlipTutorialSeen: true } });
    if (completed.has(filter._id)) return { modifiedCount: 0 };
    completed.add(filter._id);
    return { modifiedCount: 1 };
  });
  const app = express();
  app.use(express.json());
  app.use('/api/users', users);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const claim = (token) => fetch(`http://127.0.0.1:${server.address().port}/api/users/me/deal-card-flip-tutorial`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ userId: 'unrelated-account' }),
  });
  try {
    expect((await claim()).status).toBe(401);
    expect(update).not.toHaveBeenCalled();
    const both = await Promise.all(['one:phone', 'one:desktop'].map(async (token) => (await claim(token)).json()));
    expect(both.map((data) => data.play).sort()).toEqual([false, true]);
    expect(await (await claim('two:desktop')).json()).toEqual({ play: true });
    expect([...completed]).toEqual(['one', 'two']);
  } finally {
    verify.mockRestore();
    findUser.mockRestore();
    update.mockRestore();
    await new Promise((resolve) => server.close(resolve));
  }
});
