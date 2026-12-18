import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import { PylifeClient } from '@pylife-rpg/api';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url), 'utf8'));
const endpoints = [
  ['getOnlinePlayers', '/api/online'],
  ['searchPlayers', '/api/search/Nova', 'Nova'],
  ['getPlayer', '/api/gracz/42', 42],
  ['getPlayerPreview', '/api/podglad/gracz/42', 42],
  ['getAvatar', '/api/avatar/42', 42],
  ['getOrganizations', '/api/organizacje'],
  ['getOrganization', '/api/organizacje/7', 7],
  ['getFactions', '/api/frakcje'],
  ['getFaction', '/api/frakcje/SAPD', 'SAPD'],
  ['getMarket', '/api/gielda'],
  ['getVehicle', '/api/pojazd/551', 551],
  ['getVehiclePreview', '/api/podglad/pojazd/551', 551],
  ['getHouses', '/api/domy'],
  ['getHouse', '/api/domy/15', 15],
  ['getGangZones', '/api/strefy'],
  ['getGeneralLeaderboard', '/api/ranking'],
  ['getJobLeaderboard', '/api/rankingPracy'],
];

test('public methods request the expected paths and preserve the JSON responses', async (t) => {
  assert.deepEqual(endpoints.map(([name]) => name).sort(), Object.keys(fixtures).sort());
  const cases = [
    ...endpoints,
    ['searchPlayers', '/api/search/%5BSAPD%5D%C5%81uk%2Fa%20%25%23%3F', '[SAPD]Łuk/a %#?'],
  ];
  const routes = new Map(cases.map(([name, path]) => [path, name]));
  const requests = [];
  const server = createServer((req, res) => {
    const credentials = [req.headers.authorization, req.headers.cookie, req.headers['x-api-key']];
    requests.push({ method: req.method, path: req.url, credentials });
    const name = routes.get(req.url);
    res.writeHead(name ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(name ? fixtures[name] : { error: 'Unexpected path' }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeIdleConnections();
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const apiKey = 'pyl_' + 't'.repeat(43);
  const anonymous = new PylifeClient({ baseUrl });
  const keyed = new PylifeClient({ baseUrl, apiKey, discordApiKey: 'discord' });

  for (const [name, path, ...args] of cases) {
    await t.test(`${name} GET ${path}`, async () => {
      requests.length = 0;
      assert.deepEqual(await anonymous[name](...args), fixtures[name]);
      assert.deepEqual(await keyed[name](...args), fixtures[name]);
      assert.deepEqual(requests, [
        { method: 'GET', path, credentials: [undefined, undefined, undefined] },
        { method: 'GET', path, credentials: ['Bearer ' + apiKey, undefined, undefined] },
      ]);
    });
  }
});
