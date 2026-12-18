export type PylifeErrorCode = 'API' | 'HTTP' | 'RATE_LIMIT' | 'ONLINE_UNAVAILABLE'
  | 'INVALID_RESPONSE' | 'TIMEOUT' | 'NETWORK';

/** Endpoint names, credentials and response bodies are deliberately omitted. */
export class PylifeAPIError extends Error {
  constructor(
    public readonly code: PylifeErrorCode,
    message: string,
    public readonly status: number | null,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class PylifeOnlineUnavailableError extends PylifeAPIError {
  constructor() {
    super('ONLINE_UNAVAILABLE', 'The game has not supplied a current player list.', 200);
  }
}

export class PylifeTimeoutError extends PylifeAPIError {
  constructor(public readonly timeoutMs: number) {
    super('TIMEOUT', `The request exceeded ${timeoutMs} ms.`, null);
  }
}

function delaySeconds(header: string | null): number | null {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d{1,10}$/.test(value)) return Number(value);
  // Exclude numeric strings that Date.parse might interpret as calendar years.
  if (!/^[a-z]{3}, \d{2} [a-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/i.test(value)) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : Math.max(0, Math.ceil((time - Date.now()) / 1000));
}

export class PylifeRateLimitError extends PylifeAPIError {
  /** Retry-After expressed in seconds, or null if absent or invalid. */
  readonly retryAfter: number | null;

  constructor(header: string | null) {
    super('RATE_LIMIT', 'The API rate limit has been reached.', 429);
    this.retryAfter = delaySeconds(header);
  }
}
