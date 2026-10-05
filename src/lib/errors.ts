export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INVALID_TRANSITION"
  | "PROJECT_ARCHIVED"
  | "RATE_LIMITED"
  | "INTERNAL";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_TRANSITION: 422,
  PROJECT_ARCHIVED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** Ошибка предметной области: превращается в ответ API или в тост в UI. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields?: Record<string, string>;

  constructor(code: ErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.fields = fields;
  }

  static validation(message: string, fields?: Record<string, string>) {
    return new AppError("VALIDATION_FAILED", message, fields);
  }
  static notFound(message = "Не найдено") {
    return new AppError("NOT_FOUND", message);
  }
  static conflict(message: string) {
    return new AppError("CONFLICT", message);
  }
  static transition(from: string, to: string) {
    return new AppError(
      "INVALID_TRANSITION",
      `Недопустимый переход статуса: ${from} → ${to}`,
    );
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** Единый формат ошибки (SPEC 6.3). */
export function toErrorPayload(e: unknown): {
  status: number;
  body: { error: { code: ErrorCode; message: string; fields?: Record<string, string> } };
} {
  if (isAppError(e)) {
    return {
      status: e.status,
      body: {
        error: {
          code: e.code,
          message: e.message,
          ...(e.fields ? { fields: e.fields } : {}),
        },
      },
    };
  }
  return {
    status: 500,
    body: { error: { code: "INTERNAL", message: "Внутренняя ошибка сервера" } },
  };
}

/** Человеческие сообщения для тостов. */
export function errorMessage(e: unknown): string {
  if (isAppError(e)) return e.message;
  if (e instanceof Error && e.message) return e.message;
  return "Что-то пошло не так";
}