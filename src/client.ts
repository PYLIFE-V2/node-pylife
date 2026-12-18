import type {
  AccountAchievements, AccountHistory, AccountHouse, AccountIdentity, AccountOverview,
  EarningsReport, HistoryPage, Notifications, VehicleHistory,
} from './account';
import type {
  Avatar, Faction, FactionSummary, GangZone, GeneralLeaderboard, House, HouseListItem,
  JobLeaderboard, MarketListing, OnlinePlayer, Organization, OrganizationSummary, Player,
  PlayerSummary, Vehicle, VehiclePreview,
} from './models';
import {
  PylifeAPIError, PylifeOnlineUnavailableError, PylifeRateLimitError, PylifeTimeoutError,
} from './errors';

export interface PylifeClientOptions {
  /** API origin without /api. Defaults to https://panel.pylife-rpg.pl. */
  baseUrl?: string;
  /** Time limit for receiving headers and reading the response body. Default 30,000. */
  timeoutMs?: number;
  /** Personal Bearer key for the public reads and /api/me methods. */
  apiKey?: string;
  /** Server-side key used exclusively by getPlayerByDiscordId. */
  discordApiKey?: string;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export type EarningsOptions = RequestOptions & (
  { from: string; to: string } | { from?: never; to?: never }
);

export interface NotificationOptions extends RequestOptions {
  /** Zero-based page number. Defaults to 0. */
  page?: number;
}

export interface HistoryOptions extends RequestOptions {
  /** Use nextCursor from the preceding response. */
  before?: number;
}

export interface DiscordPlayer {
  id: number;
  login: string;
}

export interface UserInfo {
  /** Account UID as a string. */
  sub: string;
  preferred_username: string;
}

function positiveId(id: number): number {
  if (!Number.isSafeInteger(id) || id < 1) throw new RangeError('Expected a positive safe integer ID.');
  return id;
}

const personalKey = /^pyl_[A-Za-z0-9_-]{43}$/;
const accountSections: (keyof AccountHistory)[] = ['active', 'penalties', 'transfers', 'jobs', 'vehicles', 'premium'];
const vehicleSections: (keyof VehicleHistory)[] = ['drivers', 'tuning', 'owners'];

function cursor(before?: number): string {
  return before === undefined ? '' : '?before=' + positiveId(before);
}

function calendarDay(day: string): number {
  if (typeof day !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) {
    throw new TypeError('Provide both from and to as YYYY-MM-DD strings.');
  }
  const ms = Date.parse(day);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day) {
    throw new RangeError('Invalid calendar date.');
  }
  return ms;
}

function requireSecureOrigin(origin: string): void {
  if (origin.startsWith('https:')) return;
  const host = new URL(origin).hostname;
  if (host !== 'localhost' && host !== '[::1]' && !/^127\.\d+\.\d+\.\d+$/.test(host)) {
    throw new TypeError('Requests with credentials require HTTPS outside loopback.');
  }
}

function originOf(baseUrl: string): string {
  const url = new URL(baseUrl);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || /[?#]/.test(baseUrl)) {
    throw new TypeError('Expected an HTTP(S) origin without a path, credentials or query.');
  }
  return url.origin;
}

function invalidResponse(status: number): PylifeAPIError {
  return new PylifeAPIError('INVALID_RESPONSE', 'Unexpected API response.', status);
}

/** One client can be shared across concurrent requests. */
export class PylifeClient {
  readonly #origin: string;
  readonly #timeoutMs: number;
  readonly #apiKey: string | undefined;
  readonly #discordApiKey: string | undefined;

  constructor({
    baseUrl = 'https://panel.pylife-rpg.pl', timeoutMs = 30_000, apiKey, discordApiKey,
  }: PylifeClientOptions = {}) {
    this.#origin = originOf(baseUrl);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
      throw new RangeError('timeoutMs must be an integer between 1 and 2147483647.');
    }
    if (apiKey !== undefined) {
      if (typeof apiKey !== 'string' || !personalKey.test(apiKey)) throw new TypeError('Invalid personal API key.');
      requireSecureOrigin(this.#origin);
    }
    if (discordApiKey !== undefined && (typeof discordApiKey !== 'string' ||
        !/^[!-~]+$/.test(discordApiKey) || personalKey.test(discordApiKey))) {
      throw new TypeError('Invalid Discord API key.');
    }
    this.#timeoutMs = timeoutMs;
    this.#apiKey = apiKey;
    this.#discordApiKey = discordApiKey;
  }

  async #get<T>(
    path: string, shape: 'array' | 'object', { signal }: RequestOptions = {}, auth?: Record<string, string>,
  ): Promise<T> {
    if (auth) requireSecureOrigin(this.#origin);
    signal?.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => controller.abort(new PylifeTimeoutError(this.#timeoutMs)), this.#timeoutMs);
    try {
      const response = await fetch(this.#origin + '/api' + path, {
        method: 'GET', credentials: 'omit', redirect: 'manual', signal: controller.signal,
        headers: { accept: 'application/json', 'user-agent': 'pylife-api-node', ...auth },
      });
      const { status, headers } = response;
      if (!response.ok || (path === '/online' && headers.get('x-pyl-online') === 'unavailable')) {
        await response.body?.cancel().catch(() => undefined);
        if (status === 429) throw new PylifeRateLimitError(headers.get('retry-after'));
        if (!response.ok) throw new PylifeAPIError('HTTP', `API returned HTTP ${status}.`, status);
        throw new PylifeOnlineUnavailableError();
      }

      const data: unknown = await response.json().catch((error: unknown) => {
        if (error instanceof SyntaxError) throw invalidResponse(status);
        throw error;
      });
      if (!data || typeof data !== 'object') throw invalidResponse(status);
      if ('error' in data && data.error) {
        throw new PylifeAPIError('API', 'The API could not return the requested data.', status);
      }
      // Some older versions of the game serialize an empty Lua table as {}.
      if (path === '/online' && !Array.isArray(data) && !Object.keys(data).length) return [] as T;
      if (Array.isArray(data) !== (shape === 'array')) throw invalidResponse(status);
      return data as T;
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason;
      if (error instanceof PylifeAPIError) throw error;
      throw new PylifeAPIError('NETWORK', 'Unable to reach the API or read its response.', null);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  // Only public and personal methods call this helper. OAuth and Discord supply their own headers.
  async #read<T>(path: string, shape: 'array' | 'object', options?: RequestOptions): Promise<T> {
    if (!this.#apiKey && (path === '/me' || path.startsWith('/me/'))) {
      throw new TypeError('A personal API key is required.');
    }
    const auth = this.#apiKey ? { authorization: 'Bearer ' + this.#apiKey } : undefined;
    return this.#get<T>(path, shape, options, auth);
  }

  /** id is the in-game session number, uid is the account ID or null for a guest. */
  getOnlinePlayers(options?: RequestOptions): Promise<OnlinePlayer[]> {
    return this.#read('/online', 'array', options);
  }

  async searchPlayers(login: string, options?: RequestOptions): Promise<PlayerSummary[]> {
    const query = typeof login === 'string' ? login.trim() : '';
    if (query.length < 2 || query.length > 64 || query === '..' || /[\x00-\x1f\x7f]/.test(query)) {
      throw new TypeError('Expected 2–64 characters without control characters or path traversal.');
    }
    return this.#read('/search/' + encodeURIComponent(query), 'array', options);
  }

  async getPlayer(id: number, options?: RequestOptions): Promise<Player> {
    return this.#read('/gracz/' + positiveId(id), 'object', options);
  }

  async getPlayerPreview(id: number, options?: RequestOptions): Promise<PlayerSummary> {
    return this.#read('/podglad/gracz/' + positiveId(id), 'object', options);
  }

  async getAvatar(id: number, options?: RequestOptions): Promise<Avatar> {
    return this.#read('/avatar/' + positiveId(id), 'object', options);
  }

  getOrganizations(options?: RequestOptions): Promise<OrganizationSummary[]> {
    return this.#read('/organizacje', 'array', options);
  }

  async getOrganization(id: number, options?: RequestOptions): Promise<Organization> {
    return this.#read('/organizacje/' + positiveId(id), 'object', options);
  }

  getFactions(options?: RequestOptions): Promise<FactionSummary[]> {
    return this.#read('/frakcje', 'array', options);
  }

  async getFaction(tag: string, options?: RequestOptions): Promise<Faction> {
    if (typeof tag !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(tag)) {
      throw new TypeError('Invalid faction tag.');
    }
    return this.#read('/frakcje/' + tag.toUpperCase(), 'object', options);
  }

  getMarket(options?: RequestOptions): Promise<MarketListing[]> {
    return this.#read('/gielda', 'array', options);
  }

  async getVehicle(id: number, options?: RequestOptions): Promise<Vehicle> {
    return this.#read('/pojazd/' + positiveId(id), 'object', options);
  }

  async getVehiclePreview(id: number, options?: RequestOptions): Promise<VehiclePreview> {
    return this.#read('/podglad/pojazd/' + positiveId(id), 'object', options);
  }

  getHouses(options?: RequestOptions): Promise<HouseListItem[]> {
    return this.#read('/domy', 'array', options);
  }

  async getHouse(id: number, options?: RequestOptions): Promise<House> {
    return this.#read('/domy/' + positiveId(id), 'object', options);
  }

  getGangZones(options?: RequestOptions): Promise<GangZone[]> {
    return this.#read('/strefy', 'array', options);
  }

  getGeneralLeaderboard(options?: RequestOptions): Promise<GeneralLeaderboard> {
    return this.#read('/ranking', 'object', options);
  }

  getJobLeaderboard(options?: RequestOptions): Promise<JobLeaderboard> {
    return this.#read('/rankingPracy', 'object', options);
  }

  /** Identify the key owner. No additional read scope is needed. */
  async getMe(options?: RequestOptions): Promise<AccountIdentity> {
    const identity = await this.#read<AccountIdentity>('/me', 'object', options);
    if (!Number.isSafeInteger(identity.id) || identity.id < 1 || typeof identity.login !== 'string') {
      throw invalidResponse(200);
    }
    return identity;
  }

  /** Requires overview:read. */
  getMyOverview(options?: RequestOptions): Promise<AccountOverview> {
    return this.#read('/me/overview', 'object', options);
  }

  /** Requires houses:read. Includes rentals shared through an organization. */
  getMyHouses(options?: RequestOptions): Promise<AccountHouse[]> {
    return this.#read('/me/houses', 'array', options);
  }

  /** Requires achievements:read. */
  getMyAchievements(options?: RequestOptions): Promise<AccountAchievements> {
    return this.#read('/me/achievements', 'object', options);
  }

  /** Requires earnings:read. Omit dates for 30 days or pass both dates as YYYY-MM-DD. */
  async getMyEarnings(options: EarningsOptions = {}): Promise<EarningsReport> {
    const { from, to } = options;
    let path = '/me/earnings';
    if (from !== undefined || to !== undefined) {
      const span = calendarDay(to) - calendarDay(from);
      if (span < 0 || span >= 90 * 86_400_000) throw new RangeError('Expected 1 to 90 days inclusive.');
      path += '?from=' + from + '&to=' + to;
    }
    return this.#read(path, 'object', options);
  }

  /** Requires notifications:read. Retrieving the page leaves unread flags intact. */
  async getMyNotifications(options: NotificationOptions = {}): Promise<Notifications> {
    const { page = 0 } = options;
    if (!Number.isInteger(page) || page < 0 || page > 999) throw new RangeError('Expected a page from 0 to 999.');
    return this.#read('/me/notifications?page=' + page, 'object', options);
  }

  /** Requires history:read. Login history is excluded. */
  async getMyHistory<S extends keyof AccountHistory>(
    section: S, options: HistoryOptions = {},
  ): Promise<HistoryPage<AccountHistory[S]>> {
    if (!accountSections.includes(section)) throw new TypeError('Invalid account history section.');
    return this.#read('/me/history/' + section + cursor(options.before), 'object', options);
  }

  /** Requires vehicles:read and current ownership. Drivers cover the last 30 days. */
  async getMyVehicleHistory<S extends keyof VehicleHistory>(
    id: number, section: S, options: HistoryOptions = {},
  ): Promise<HistoryPage<VehicleHistory[S]>> {
    if (!vehicleSections.includes(section)) throw new TypeError('Invalid vehicle history section.');
    const path = '/me/vehicles/' + positiveId(id) + '/history/' + section + cursor(options.before);
    return this.#read(path, 'object', options);
  }

  /** Resolve the identity of the player who authorized a registered OAuth client. */
  async getUserInfo(accessToken: string, options?: RequestOptions): Promise<UserInfo> {
    if (typeof accessToken !== 'string' || !/^[a-f0-9]{64}$/i.test(accessToken)) {
      throw new TypeError('Invalid OAuth access token.');
    }
    const data = await this.#get<UserInfo>('/oauth/userinfo', 'object', options, {
      authorization: 'Bearer ' + accessToken,
    });
    if (typeof data.sub !== 'string' || !/^[1-9]\d{0,15}$/.test(data.sub) ||
        !Number.isSafeInteger(Number(data.sub)) || typeof data.preferred_username !== 'string') {
      throw invalidResponse(200);
    }
    return data;
  }

  /** Restricted to integrations with a dedicated Discord lookup key. */
  async getPlayerByDiscordId(id: string | bigint, options?: RequestOptions): Promise<DiscordPlayer> {
    if (!this.#discordApiKey) throw new TypeError('A Discord API key is required.');
    if ((typeof id !== 'string' && typeof id !== 'bigint') ||
        !/^[1-9]\d{0,19}$/.test(String(id)) || BigInt(id) > 18446744073709551615n) {
      throw new RangeError('Expected an unsigned 64-bit Discord ID as a string or bigint.');
    }
    return this.#get('/discordId/' + id, 'object', options, { 'x-api-key': this.#discordApiKey });
  }
}
