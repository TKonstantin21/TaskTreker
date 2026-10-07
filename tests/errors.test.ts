import { describe, expect, it } from "vitest";

import { AppError, errorMessage, isAppError, toErrorPayload, type ErrorCode } from "@/lib/errors";

describe("AppError и статусы по кодам (SPEC 6.3)", () => {
  it("фабрики присваивают код и HTTP-статус", () => {
    const v = AppError.validation("Некорректные данные", { title: "Обязательно" });
    expect(v.code).toBe("VALIDATION_FAILED");
    expect(v.status).toBe(400);
    expect(v.fields).toEqual({ title: "Обязательно" });

    const n = AppError.notFound();
    expect(n.code).toBe("NOT_FOUND");
    expect(n.status).toBe(404);
    expect(n.message).toBe("Не найдено");

    const c = AppError.conflict("Такой ключ уже есть");
    expect(c.code).toBe("CONFLICT");
    expect(c.status).toBe(409);

    const t = AppError.transition("DONE", "TODO");
    expect(t.code).toBe("INVALID_TRANSITION");
    expect(t.status).toBe(422);
    expect(t.message).toContain("DONE → TODO");
  });

  it("все коды ErrorCode имеют статус", () => {
    const codes: ErrorCode[] = [
      "VALIDATION_FAILED",
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "INVALID_TRANSITION",
      "PROJECT_ARCHIVED",
      "RATE_LIMITED",
      "INTERNAL",
    ];
    for (const code of codes) {
      const error = new AppError(code, "x");
      expect(error.status).toBeGreaterThanOrEqual(400);
      expect(error.status).toBeLessThan(600);
    }
  });

  it("isAppError отличает AppError от обычной ошибки", () => {
    expect(isAppError(AppError.notFound())).toBe(true);
    expect(isAppError(new Error("boom"))).toBe(false);
    expect(isAppError("boom")).toBe(false);
    expect(isAppError(null)).toBe(false);
  });
});

describe("toErrorPayload — единый формат ответа", () => {
  it("с AppError отдаёт его код, статус и поля", () => {
    const payload = toErrorPayload(AppError.validation("Плохо", { a: "b" }));
    expect(payload.status).toBe(400);
    expect(payload.body.error.code).toBe("VALIDATION_FAILED");
    expect(payload.body.error.message).toBe("Плохо");
    expect(payload.body.error.fields).toEqual({ a: "b" });
  });

  it("без полей ключ fields отсутствует", () => {
    const payload = toErrorPayload(AppError.notFound("нет"));
    expect(payload.status).toBe(404);
    expect(payload.body.error.fields).toBeUndefined();
    expect("fields" in payload.body.error).toBe(false);
  });

  it("любая другая ошибка превращается в 500 INTERNAL без деталей", () => {
    const payload = toErrorPayload(new Error("пароль из БД в логе"));
    expect(payload.status).toBe(500);
    expect(payload.body.error.code).toBe("INTERNAL");
    expect(payload.body.error.message).toBe("Внутренняя ошибка сервера");
    expect(JSON.stringify(payload)).not.toContain("пароль");
  });
});

describe("errorMessage — тексты для тостов", () => {
  it("берёт сообщение AppError и обычной ошибки", () => {
    expect(errorMessage(AppError.conflict("Ключ занят"))).toBe("Ключ занят");
    expect(errorMessage(new Error("просто ошибка"))).toBe("просто ошибка");
  });

  it("для неизвестных значений отдаёт общий текст", () => {
    expect(errorMessage(undefined)).toBe("Что-то пошло не так");
    expect(errorMessage({})).toBe("Что-то пошло не так");
    expect(errorMessage(new Error(""))).toBe("Что-то пошло не так");
  });
});
