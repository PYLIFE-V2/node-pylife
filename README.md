# Play Your Life API for Node.js

[![npm version](https://img.shields.io/npm/v/@pylife/api.svg?logo=npm)](https://www.npmjs.com/package/@pylife/api)

[`@pylife/api`](https://www.npmjs.com/package/@pylife/api) is a dependency-free client for the Play Your Life API. It supports Node.js 20+, ESM, CommonJS and TypeScript. [Browse the documentation](https://docs.pylife-rpg.pl/nodejs).

## Installation

Install the SDK from npm in your Node.js project.

```sh
npm install @pylife/api
```

For an offline installation, download [the release archive](https://docs.pylife-rpg.pl/downloads/pylife-api-1.0.0.tgz) and run the following command in its directory.

```sh
npm install ./pylife-api-1.0.0.tgz
```

## Example

Save this as `players.mjs` and run `node players.mjs`.

```js
import { PylifeClient, PylifeRateLimitError, PylifeOnlineUnavailableError } from '@pylife/api';

const api = new PylifeClient({ timeoutMs: 10000 });
try {
  const [match] = await api.searchPlayers('Nova');
  if (match) {
    const player = await api.getPlayer(match.id);
    console.log(player.login, player.exp, player.vehicles.length);
  }
  for (const { id, uid, name } of await api.getOnlinePlayers()) {
    if (uid !== null) console.log({ sessionId: id, accountId: uid, name });
  }
} catch (error) {
  if (error instanceof PylifeRateLimitError) {
    console.error('Wait at least this many seconds:', error.retryAfter ?? 60);
  } else if (error instanceof PylifeOnlineUnavailableError) {
    console.error('The online roster is unavailable.');
  } else {
    throw error;
  }
}
```

For CommonJS, use `const { PylifeClient } = require('@pylife/api')`.
All methods return promises and accept a final optional `{ signal }` for cancellation.

```ts
import { PylifeClient, type MarketListing } from '@pylife/api';

const api = new PylifeClient();
export function offers(signal: AbortSignal): Promise<MarketListing[]> {
  return api.getMarket({ signal });
}
```

## Public methods

Public reads require no API key. Model names follow the [OpenAPI document](https://docs.pylife-rpg.pl/openapi.json). The client preserves JSON field names, units and date strings. It checks the response envelope and top-level shape at runtime. The TypeScript declarations describe the nested fields.

| Method | Resolved type |
| --- | --- |
| `getOnlinePlayers()` | `OnlinePlayer[]` |
| `searchPlayers(login)` | `PlayerSummary[]` |
| `getPlayer(uid)` | `Player` |
| `getPlayerPreview(uid)` | `PlayerSummary` |
| `getAvatar(uid)` | `Avatar` with `url` |
| `getOrganizations()` | `OrganizationSummary[]` |
| `getOrganization(id)` | `Organization` |
| `getFactions()` | `FactionSummary[]` |
| `getFaction('SAPD')` | `Faction` |
| `getMarket()` | `MarketListing[]` |
| `getVehicle(id)` | `Vehicle` |
| `getVehiclePreview(id)` | `VehiclePreview` |
| `getHouses()` | `HouseListItem[]` |
| `getHouse(id)` | `House` |
| `getGangZones()` | `GangZone[]` |
| `getGeneralLeaderboard()` | `GeneralLeaderboard` |
| `getJobLeaderboard()` | `JobLeaderboard` |

Use positive safe integers for game IDs. On the online list, `id` identifies a session, `uid` identifies the player account and guests have `uid: null`. Use the UID for account lookups.

## Personal API keys

Create a key in the [developer portal](https://docs.pylife-rpg.pl/panel) with the scopes your integration needs. Save it as a server-side secret. Keep the key and private responses out of browser code, source control and logs.

The following example uses `overview:read`. The client adds the Bearer prefix.

```js
import { PylifeClient } from '@pylife/api';

const api = new PylifeClient({ apiKey: process.env.PYLIFE_API_KEY });
const owner = await api.getMe();
const overview = await api.getMyOverview();
console.log(`${owner.login} uses ${overview.vehicleCount}/${overview.vehicleSlots} vehicle slots.`);
```

| Method | Required scope | Resolved type |
| --- | --- | --- |
| `getMe()` | Valid key | `AccountIdentity` with `id` and `login` |
| `getMyOverview()` | `overview:read` | `AccountOverview` |
| `getMyHouses()` | `houses:read` | `AccountHouse[]` |
| `getMyAchievements()` | `achievements:read` | `AccountAchievements` |
| `getMyEarnings({ from, to })` | `earnings:read` | `EarningsReport` |
| `getMyNotifications({ page })` | `notifications:read` | `Notifications` |
| `getMyHistory(section, { before })` | `history:read` | `HistoryPage<AccountHistory[S]>` |
| `getMyVehicleHistory(id, section, { before })` | `vehicles:read` | `HistoryPage<VehicleHistory[S]>` |

- Overview balances and earnings use EUR cents. Omit dates for the last 30 days or pass two `YYYY-MM-DD` strings spanning up to 90 days inclusive. The server checks the end date against today's date in Warsaw. The report also includes the previous period for comparison.
- Notification pages run from 0 to 999 and default to 0. Check `hasMore` before advancing. Reading a page leaves unread flags intact.
- Account history accepts `active`, `penalties`, `transfers`, `jobs`, `vehicles` and `premium`. Personal keys cannot read login history.
- Vehicle history requires current ownership and accepts `drivers`, `tuning` and `owners`. Driver records cover the last 30 days.
- For both history methods, TypeScript infers the item type from the section. To load older records, pass the previous page's `nextCursor` as `before`. Stop when `nextCursor` is `null`.

The client sends `apiKey` on these eight account reads and all 17 public reads. Use a separate `new PylifeClient()` for anonymous requests. Calling a personal method without a key raises `TypeError` before sending a request. An invalid, expired or revoked key returns HTTP 401. Missing permissions return HTTP 403. Both raise `PylifeAPIError` with the corresponding `status`.

## OAuth and Discord integrations

OAuth and Discord calls use only their own credentials, even when the client has a personal key.

After a registered application completes [OAuth](https://docs.pylife-rpg.pl/oauth), use `await api.getUserInfo(token.access_token)` on your server. It resolves to `{ sub, preferred_username }`. Use the issuer and the string `sub` to identify the player. A player may change their nickname. A profile grant does not authorize private account routes. The client never collects panel passwords or cookies.

For integrations already authorized to resolve a Discord ID, initialize a separate server-side client with `{ discordApiKey: key }` and call `await api.getPlayerByDiscordId(discordId)`. Supply a decimal string or a bigint to preserve all digits. The result contains `id` and `login`. This key is sent only to the restricted Discord lookup. Do not put keys in frontend code.

## Options and errors

- `baseUrl` defaults to `https://panel.pylife-rpg.pl`. Pass an origin without `/api`, such as `http://127.0.0.1:6943`. Only use a trusted origin. Credentialed calls require HTTPS outside loopback and redirects are never followed.
- `timeoutMs` defaults to 30000 and covers reading the response body. A caller's abort signal keeps its original reason.
- `PylifeAPIError` includes `code` and `status`. HTTP 200 with a truthy `error` is an API failure. That response alone does not distinguish an absent resource from unavailable data.
- `PylifeRateLimitError` has `retryAfter` in seconds, or `null` if unavailable. Cache responses and respect this delay. The client never retries automatically.
- `PylifeOnlineUnavailableError` signals a stale roster. A successful empty list means no players are online.
- `PylifeTimeoutError` indicates that the configured deadline passed. Other error codes include `NETWORK`, `HTTP` and `INVALID_RESPONSE`.

## Development

```sh
git clone https://github.com/PYLIFE-V2/node-pylife.git
cd node-pylife
npm ci
npm test
npm pack
```

Tests use local HTTP servers and synthetic response fixtures. No production service or credentials are required.
