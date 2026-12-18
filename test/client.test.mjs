import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  PylifeClient, PylifeAPIError, PylifeOnlineUnavailableError, PylifeRateLimitError, PylifeTimeoutError,
} from '@pylife-rpg/api';

const apiKey = 'pyl_' + '_-A' + 'z'.repeat(40);

async function local(t, handle, options) {
  const server = createServer(handle).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return new PylifeClient({ baseUrl: 'http://127.0.0.1:' + server.address().port, ...options });
}

function send(res, status, data, extra = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...extra });
  res.end(JSON.stringify(data));
}

test('ESM and CommonJS expose the same constructors', () => {
  const cjs = createRequire(import.meta.url)('@pylife-rpg/api');
  assert.equal(cjs.PylifeClient, PylifeClient);
  assert.equal(cjs.PylifeRateLimitError, PylifeRateLimitError);
});

test('rejects invalid client configuration', () => {
  for (const baseUrl of ['ftp://example.org', 'https://x@y.test', 'https://example.org/api',
    'https://example.org?x=1', 'https://example.org/#path']) {
    assert.throws(() => new PylifeClient({baseUrl}), TypeError);
  }
  for (const timeoutMs of [0, -50, 0.1, Infinity, NaN, 2 ** 31]) {
    assert.throws(() => new PylifeClient({ timeoutMs }), RangeError);
  }
  assert.throws(() => new PylifeClient({ discordApiKey: 'bad\nkey' }), TypeError);
});

test('personal keys must match the expected format and use a secure origin', () => {
  for (const bad of [false, null, '', 'secret', apiKey + 'x', apiKey.slice(1), apiKey + '\n', 'Bearer ' + apiKey]) {
    assert.throws(() => new PylifeClient({ apiKey: bad }), TypeError);
  }
  assert.throws(() => new PylifeClient({ discordApiKey: apiKey }), TypeError);
  for (const baseUrl of ['http://example.org', 'http://127.0.0.1.example.org', 'http://localhost.example.org']) {
    assert.throws(() => new PylifeClient({ baseUrl, apiKey }), TypeError);
  }
  for (const baseUrl of ['http://127.0.0.1', 'http://[::1]', 'http://localhost', 'https://example.org']) {
    assert.equal(JSON.stringify(new PylifeClient({ baseUrl, apiKey })).includes(apiKey), false);
  }
});

test('personal reads use only Bearer authorization and preserve JSON including cursors', async t => {
  const requests = [];
  const identity = { id: 42, login: 'Nova' };
  const history = { items: [{ id: 83, kind: 'transfer', amount: 125.5 }], nextCursor: 83 };
  const responses = {
    '/api/me': identity,
    '/api/me/overview': { cashCents: 12550, vehicleSlots: 5, bankCents: 30000 },
    '/api/me/houses': [{ id: 15, mine: true, shared: false, base: false }],
    '/api/me/achievements': { totalPlayers: null, items: [] },
    '/api/me/earnings': { uid: 42, rows: [] },
    '/api/me/earnings?from=2024-01-01&to=2024-03-30': { uid: 42, rows: [{ cents: 100 }] },
    '/api/me/notifications?page=0': { unread: 2, items: [], hasMore: true },
    '/api/me/notifications?page=999': { unread: 0, items: [], hasMore: false },
    '/api/me/history/transfers': history,
    '/api/me/history/transfers?before=83': { items: [], nextCursor: null },
    '/api/me/vehicles/551/history/drivers?before=32': { items: [{ id: 30, driver: identity }], nextCursor: null },
  };
  const api = await local(t, (req, res) => {
    const { authorization, cookie, 'x-api-key': key } = req.headers;
    requests.push([req.method, req.url, authorization, cookie, key]);
    send(res, responses[req.url] ? 200 : 404, responses[req.url] ?? {});
  }, { apiKey, discordApiKey: 'synthetic-discord' });
  const results = [
    await api.getMe(), await api.getMyOverview(), await api.getMyHouses(), await api.getMyAchievements(),
    await api.getMyEarnings(), await api.getMyEarnings({ from: '2024-01-01', to: '2024-03-30' }),
    await api.getMyNotifications(), await api.getMyNotifications({ page: 999 }),
    await api.getMyHistory('transfers'), await api.getMyHistory('transfers', { before: history.nextCursor }),
    await api.getMyVehicleHistory(551, 'drivers', { before: 32 }),
  ];
  assert.deepEqual(results, Object.values(responses));
  assert.deepEqual(requests, Object.keys(responses).map(path => ['GET', path, 'Bearer ' + apiKey, undefined, undefined]));
});

test('personal arguments, missing credentials and cancellation are handled locally', async t => {
  let count = 0;
  const handler = (_, res) => { count++; send(res, 500, {}); };
  const anon = await local(t, handler, { discordApiKey: 'synthetic' });
  for (const call of [anon.getMe(), anon.getMyOverview(), anon.getMyHouses(), anon.getMyAchievements(),
    anon.getMyEarnings(), anon.getMyNotifications(), anon.getMyHistory('active'), anon.getMyVehicleHistory(1, 'owners')]) {
    await assert.rejects(call, TypeError);
  }
  const api = await local(t, handler, { apiKey });
  await assert.rejects(api.getPlayerByDiscordId('1'), TypeError);
  await assert.rejects(api.getUserInfo(apiKey), TypeError);
  for (const options of [{from:'2026-03-01'}, {to:'2026-03-31'}, {from:'2026-02-29', to:'2026-03-01'},
    {from:'2026-01-01', to:'2026-04-01'}, {from:'2026-03-02', to:'2026-03-01'}, {from:'a', to:'b'}]) {
    await assert.rejects(api.getMyEarnings(options), e => e instanceof RangeError || e instanceof TypeError);
  }
  for (const page of [1000, -1, 0.1, null, '1']) await assert.rejects(api.getMyNotifications({ page }), RangeError);
  for (const before of [0, -1, '3', 2 ** 53, null]) {
    await assert.rejects(api.getMyHistory('jobs', { before }), RangeError);
    await assert.rejects(api.getMyVehicleHistory(1, 'tuning', { before }), RangeError);
    await assert.rejects(api.getMyVehicleHistory(before, 'drivers'), RangeError);
  }
  for (const section of ['logins', 'invalid', '../other', 'jobs?before=1', '__proto__']) {
    await assert.rejects(api.getMyHistory(section), TypeError);
    await assert.rejects(api.getMyVehicleHistory(1, section), TypeError);
  }
  const stop = new Error('test abort');
  const signal = AbortSignal.abort(stop);
  for (const section of ['active', 'penalties', 'transfers', 'jobs', 'vehicles', 'premium']) {
    await assert.rejects(api.getMyHistory(section, { signal }), e => e === stop);
  }
  for (const section of ['drivers', 'tuning', 'owners']) {
    await assert.rejects(api.getMyVehicleHistory(1, section, { signal }), e => e === stop);
  }
  assert.equal(count, 0);
});

test('rejected keys, scope errors, redirects and rate limits never retry or expose credentials', async t => {
  const statuses = [401, 403, 302, 429];
  const api = await local(t, (_, res) => {
    send(res, statuses.shift() ?? 500, { error: 'denied' }, { location: '/api/me', 'retry-after': '12' });
  }, { apiKey });
  for (const status of [...statuses]) {
    await assert.rejects(api.getMyOverview(), e => {
      assert.equal(e.status, status);
      assert.ok(!JSON.stringify(e).includes(apiKey) && !String(e).includes(apiKey));
      if (status === 429) assert.equal(e.retryAfter, 12);
      return true;
    });
  }
  assert.deepEqual(statuses, []);
});

test('invalid inputs never trigger network requests', async t => {
  let count = 0;
  const api = await local(t, (_, res) => { count++; send(res, 400, {}); });
  for (const invalid of [-1, 0, '2', '1/3', 1.1, NaN, 2 ** 53, undefined]) {
    await assert.rejects(api.getVehicle(invalid), RangeError);
  }
  for (const bad of ['.', '..', '  ', 'a', 'aa\0', 'b'.repeat(65)]) {
    await assert.rejects(api.searchPlayers(bad), TypeError);
  }
  for (const bad of ['../SAPD', '!', '2FA', ' ']) await assert.rejects(api.getFaction(bad), TypeError);
  await assert.rejects(api.getUserInfo('bad'), TypeError);
  await assert.rejects(api.getPlayerByDiscordId('123'), TypeError);
  assert.equal(count, 0);
});

test('an error payload is rejected even with HTTP 200', async t => {
  const api = await local(t, (_, res) => send(res, 200, { error: true }));
  await assert.rejects(api.getPlayer(42), e => e instanceof PylifeAPIError && e.code === 'API' && e.status === 200);
});

test('invalid JSON, primitives and incorrect result shapes are rejected', async t => {
  const responses = ['<html>Bad gateway</html>', 'null', 'true', '[]'];
  const api = await local(t, (_, res) => res.end(responses.shift()));
  for (let i=0; i<4; i++) await assert.rejects(api.getHouse(15), {code:'INVALID_RESPONSE'});
});

test('a stale online roster is different from an empty one', async t => {
  let index = 0;
  const api = await local(t, (_, res) => {
    index++;
    send(res, 200, index === 3 ? {} : [], { 'X-PYL-Online': index === 1 ? 'unavailable' : 'available' });
  });
  await assert.rejects(api.getOnlinePlayers(), PylifeOnlineUnavailableError);
  assert.deepEqual(await api.getOnlinePlayers(), []);
  assert.deepEqual(await api.getOnlinePlayers(), []);
});

test('HTTP 429 parses the suggested delay without additional requests', async t => {
  let count = 0;
  const api = await local(t, (_, res) => {
    count++;
    send(res, 429, { error: 'slow down' }, {'Retry-After':'57'});
  });
  await assert.rejects(api.getMarket(), e =>
    e instanceof PylifeRateLimitError && e.status === 429 && e.retryAfter === 57);
  assert.equal(count, 1);
  for (const value of ['not-a-date', '0.5', '-2', null, '', '99999999999999']) {
    assert.equal(new PylifeRateLimitError(value).retryAfter, null);
  }
  assert.equal(new PylifeRateLimitError('0').retryAfter, 0);
  assert.equal(new PylifeRateLimitError('Mon, 01 Jan 2001 00:00:00 GMT').retryAfter, 0);
  const retry = new PylifeRateLimitError(new Date(Date.now()+60_000).toUTCString());
  assert.ok(retry.retryAfter >= 58 && retry.retryAfter <= 60);
});

test('request timeout also covers an unfinished response body', async t => {
  const api = await local(t, (_, res) => res.write('['), { timeoutMs: 100 });
  await assert.rejects(api.getOnlinePlayers(), PylifeTimeoutError);
});

test('external cancellation keeps its reason and does not cancel other calls', async t => {
  const controller = new AbortController();
  const stopped = new Error('test cancellation');
  const api = await local(t, (req, res) => {
    if (req.url === '/api/online') controller.abort(stopped);
    send(res, 200, []);
  });
  const result = await Promise.all([
    assert.rejects(api.getOnlinePlayers({ signal:controller.signal }), e => e === stopped),
    api.getFactions(),
  ]);
  assert.deepEqual(result[1], []);
  await assert.rejects(api.getHouses({ signal:controller.signal }), e => e === stopped);
});

test('Discord ID, personal key and OAuth credentials stay isolated on parallel requests', async t => {
  const seen = {};
  const identity = {sub:'42', preferred_username:'Nova'};
  const token = 'a'.repeat(64);
  const key = 'synthetic-server-key';
  const api = await local(t, (req, res) => {
    seen[req.url] = [req.headers['x-api-key'], req.headers.authorization];
    if (req.url === '/api/oauth/userinfo') send(res, 200, identity);
    else send(res, 200, {id:42, login:'Nova'});
  }, { discordApiKey:key, apiKey });
  const id = '18446744073709551615';
  const [player, user] = await Promise.all([
    api.getPlayerByDiscordId(id), api.getUserInfo(token), api.getPlayer(42), api.getMe(),
  ]);
  assert.deepEqual(player, {id:42, login:'Nova'});
  assert.deepEqual(user, identity);
  assert.deepEqual(seen, {
    ['/api/discordId/'+id]: [key, undefined],
    '/api/oauth/userinfo': [undefined, 'Bearer '+token],
    '/api/gracz/42': [undefined, 'Bearer ' + apiKey],
    '/api/me': [undefined, 'Bearer ' + apiKey],
  });
  assert.equal(JSON.stringify(api).includes(key), false);
  await api.getPlayerByDiscordId(BigInt(id));
  for (const bad of [12, '0', '-1', '1/2', '18446744073709551616', 2n**64n]) {
    await assert.rejects(api.getPlayerByDiscordId(bad), RangeError);
  }
});

test('API credentials cannot follow a redirect or be sent to a remote HTTP origin', async t => {
  const insecure = new PylifeClient({ baseUrl:'http://example.invalid', discordApiKey:'test' });
  await assert.rejects(insecure.getPlayerByDiscordId('1'), TypeError);
  await assert.rejects(insecure.getUserInfo('a'.repeat(64)), TypeError);
  let count = 0;
  const api = await local(t, (_, res) => {
    count++;
    res.writeHead(302,{ location:'/redirected' }).end();
  }, { discordApiKey:'test' });
  await assert.rejects(api.getPlayerByDiscordId('42'), { status:302, code:'HTTP' });
  assert.equal(count, 1);
});

test('invalid or rejected OAuth identities are never returned as successful data', async t => {
  let first = true;
  const api = await local(t, (_,res) => {
    if (first) send(res, 200, {sub:3, preferred_username:'Nova'});
    else send(res, 401, {error:'invalid_token'});
    first = false;
  });
  const token = 'b'.repeat(64);
  await assert.rejects(api.getUserInfo(token), {code:'INVALID_RESPONSE'});
  await assert.rejects(api.getUserInfo(token), {code:'HTTP', status:401});
});
