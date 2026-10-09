import { describe, expect, it } from "vitest";

import {
  createOpId,
  enqueue,
  opLabel,
  parseQueue,
  pendingCount,
  removeOp,
  serializeQueue,
  type CommentOp,
  type CreateOp,
  type MoveOp,
  type OfflineOp,
  type SprintOp,
} from "@/lib/offline-queue";

function move(overrides: Partial<MoveOp> = {}): MoveOp {
  return {
    kind: "move",
    id: "m1",
    issueKey: "ACM-1",
    status: "DONE",
    beforeId: null,
    afterId: null,
    createdAt: 1,
    ...overrides,
  };
}

function sprint(overrides: Partial<SprintOp> = {}): SprintOp {
  return {
    kind: "sprint",
    id: "s1",
    issueKey: "ACM-1",
    sprintId: "sprint-1",
    createdAt: 2,
    ...overrides,
  };
}

function create(overrides: Partial<CreateOp> = {}): CreateOp {
  return {
    kind: "create",
    id: "c1",
    input: "Баг падения @ACM",
    createdAt: 3,
    ...overrides,
  };
}

function comment(overrides: Partial<CommentOp> = {}): CommentOp {
  return {
    kind: "comment",
    id: "cm1",
    issueKey: "ACM-1",
    body: "Проверил, всё ок",
    createdAt: 4,
    ...overrides,
  };
}

describe("createOpId", () => {
  it("уникален для разных вызовов", () => {
    const ids = new Set(Array.from({ length: 500 }, () => createOpId()));
    expect(ids.size).toBe(500);
  });

  it("использует переданные now и random (детерминированный вход)", () => {
    const id = createOpId(0, () => 0);
    expect(id).toMatch(/^op-0-[0-9a-z]+-0$/);
  });
});

describe("enqueue — слияние по атому изменения", () => {
  it("пустая очередь просто добавляет операцию", () => {
    const queue = enqueue([], move());
    expect(queue).toHaveLength(1);
    expect(queue[0]).toEqual(move());
  });

  it("создание задачи не сливается и сохраняет порядок", () => {
    let queue: OfflineOp[] = [];
    queue = enqueue(queue, create({ id: "c1", input: "Первая" }));
    queue = enqueue(queue, create({ id: "c2", input: "Вторая" }));
    expect(queue.map((op) => op.id)).toEqual(["c1", "c2"]);
    expect(queue).toHaveLength(2);
  });

  it("повторный перенос одного issue вытесняет прежний — побеждает последний", () => {
    let queue: OfflineOp[] = enqueue([], move({ id: "m1", status: "TODO" }));
    queue = enqueue(queue, move({ id: "m2", status: "IN_PROGRESS", afterId: "x" }));

    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ id: "m2", status: "IN_PROGRESS" });
  });

  it("переносы разных issue сосуществуют", () => {
    let queue: OfflineOp[] = enqueue([], move({ id: "m1", issueKey: "ACM-1" }));
    queue = enqueue(queue, move({ id: "m2", issueKey: "ACM-2" }));
    expect(queue).toHaveLength(2);
  });

  it("перенос и добавление в спринт одного issue — разные атомы", () => {
    let queue: OfflineOp[] = enqueue([], move({ id: "m1", issueKey: "ACM-1" }));
    queue = enqueue(queue, sprint({ id: "s1", issueKey: "ACM-1" }));
    expect(queue).toHaveLength(2);
    expect(queue.map((op) => op.kind).sort()).toEqual(["move", "sprint"]);
  });

  it("порядок воспроизведения совпадает с порядком действий", () => {
    let queue: OfflineOp[] = enqueue([], move({ id: "m1", issueKey: "ACM-1" }));
    queue = enqueue(queue, create({ id: "c1" }));
    queue = enqueue(queue, sprint({ id: "s1", issueKey: "ACM-1" }));
    expect(queue.map((op) => op.id)).toEqual(["m1", "c1", "s1"]);
  });

  it("не мутирует исходную очередь", () => {
    const source: OfflineOp[] = [create({ id: "c1" })];
    const next = enqueue(source, create({ id: "c2" }));
    expect(source).toHaveLength(1);
    expect(next).toHaveLength(2);
  });

  it("комментарии одного issue не сливаются — каждое отдельное действие", () => {
    let queue: OfflineOp[] = enqueue([], comment({ id: "cm1" }));
    queue = enqueue(queue, comment({ id: "cm2", body: "Вторая мысль" }));
    queue = enqueue(queue, move({ id: "m1" }));

    expect(queue.map((op) => op.id)).toEqual(["cm1", "cm2", "m1"]);
  });
});

describe("removeOp / pendingCount", () => {
  it("убирает операцию по id", () => {
    const queue: OfflineOp[] = [create({ id: "c1" }), create({ id: "c2" })];
    const rest = removeOp(queue, "c1");
    expect(rest.map((op) => op.id)).toEqual(["c2"]);
    expect(pendingCount(rest)).toBe(1);
  });

  it("неизвестный id не меняет очередь", () => {
    const queue: OfflineOp[] = [create({ id: "c1" })];
    expect(removeOp(queue, "nope")).toEqual(queue);
  });
});

describe("opLabel — что показываем в тостах", () => {
  it("для переноса, спринта и комментария использует ключ задачи", () => {
    expect(opLabel(move())).toBe("ACM-1: смена статуса");
    expect(opLabel(sprint())).toBe("ACM-1: добавление в спринт");
    expect(opLabel(comment())).toBe("ACM-1: комментарий");
  });

  it("для создания берёт первую строку ввода", () => {
    expect(opLabel(create({ input: "Добавить кнопку\n-- детали" }))).toBe(
      "Новая задача: Добавить кнопку",
    );
  });

  it("пустая первая строка деградирует в «Новая задача»", () => {
    expect(opLabel(create({ input: "\nвторая" }))).toBe("Новая задача");
  });
});

describe("serializeQueue / parseQueue", () => {
  it("переживает полный round-trip", () => {
    const queue: OfflineOp[] = [
      move({ id: "m1", beforeId: "a", afterId: "b" }),
      sprint({ id: "s1" }),
      create({ id: "c1", projectId: "p1" }),
      comment({ id: "cm1" }),
    ];
    expect(parseQueue(serializeQueue(queue))).toEqual(queue);
  });

  it("пустые входы дают пустую очередь", () => {
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue(undefined)).toEqual([]);
    expect(parseQueue("")).toEqual([]);
  });

  it("битый JSON не роняет приложение", () => {
    expect(parseQueue("{нет json")).toEqual([]);
    expect(parseQueue("42")).toEqual([]);
    expect(parseQueue('"строка"')).toEqual([]);
    expect(parseQueue('{"kind":"create"}')).toEqual([]);
  });

  it("повреждённая операция отбрасывается, валидные сохраняются", () => {
    const raw = JSON.stringify([
      create({ id: "ok" }),
      { kind: "create", id: "", input: "" },
      { kind: "move", id: "bad" },
      { kind: "неизвестно" },
      sprint({ id: "s-ok" }),
    ]);
    const parsed = parseQueue(raw);
    expect(parsed.map((op) => op.id)).toEqual(["ok", "s-ok"]);
  });

  it("неизвестный kind в разрете не проходит", () => {
    expect(parseQueue('[{"kind":"delete"}]')).toEqual([]);
  });

  it("комментарий без тела отбрасывается, валидный — остаётся", () => {
    const raw = JSON.stringify([
      comment({ id: "ok" }),
      { kind: "comment", id: "bad", issueKey: "ACM-1", body: "" },
      { kind: "comment", id: "bad2", body: "нет ключа" },
    ]);
    expect(parseQueue(raw)).toEqual([comment({ id: "ok" })]);
  });
});
