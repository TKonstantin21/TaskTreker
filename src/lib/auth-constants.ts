/** Константы аутентификации без зависимостей от Node: их читает и Edge middleware. */

/** Имя cookie сессии (SPEC 7.1.1: подписанная httpOnly-cookie). */
export const SESSION_COOKIE = "tt_session";

/** TTL сессии — 30 дней с продлением при активности. */
export const SESSION_TTL_DAYS = 30;
export const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

/** Если до истечения меньше половины TTL, срок продлевается. */
export const SESSION_RENEW_THRESHOLD = 0.5;

export const MIN_PASSWORD_LENGTH = 12;

/** SPEC 10: не больше 5 попыток входа за 10 минут с одного IP. */
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;