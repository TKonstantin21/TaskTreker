import { beforeEach, describe, expect, it } from "vitest";

import { OFFLINE_QUEUE_KEY, readQueue, writeQueue } from "@/lib/offline-store";
import { serializeQueue, type CreateOp, type OfflineOp } from "@/lib/offline-queue";

function create(overrides: Partial<CreateOp> = {}): CreateOp {
  return {
    kind: "create",
    id: "c1",
    input: "Баг падения",
    createdAt: 1,
    ...overrides,
  };
}

/** Хранилище, у которого можно подменить поведение отдельных операций. */
function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("writeQueue / readQueue — резервная копия очереди", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("пишет в localStorage по умолчанию и читает обратно", () => {
    const queue: OfflineOp[] = [create({ id: "c1" }), create({ id: "c2", input: "Вторая" })];
    writeQueue(queue);

    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).toBe(serializeQueue(queue));
    expect(readQueue()).toEqual(queue);
  });

  it("пустая очередь удаляет ключ, чтобы не мусорить", () => {
    writeQueue([create()]);
    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).not.toBeNull();

    writeQueue([]);
    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).toBeNull();
    expect(readQueue()).toEqual([]);
  });

  it("отсутствующий ключ читается как пустая очередь", () => {
    expect(readQueue()).toEqual([]);
  });

  it("повреждённое содержимое не ломает чтение", () => {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, "это не json");
    expect(readQueue()).toEqual([]);
  });

  it("null вместо хранилища — no-op, а не исключение", () => {
    expect(readQueue(null)).toEqual([]);
    expect(() => writeQueue([create()], null)).not.toThrow();
  });

  it("недоступное хранилище не роняет чтение", () => {
    const broken = {
      getItem: () => {
        throw new Error("доступ запрещён");
      },
    } as unknown as Storage;
    expect(readQueue(broken)).toEqual([]);
  });

  it("недоступное хранилище не роняет запись", () => {
    const broken = {
      setItem: () => {
        throw new Error("переполнено");
      },
      removeItem: () => {
        throw new Error("переполнено");
      },
    } as unknown as Storage;
    expect(() => writeQueue([create()], broken)).not.toThrow();
    expect(() => writeQueue([], broken)).not.toThrow();
  });

  it("использует переданное хранилище, а не глобальное", () => {
    const storage = fakeStorage();
    writeQueue([create({ id: "c9" })], storage);
    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).toBeNull();
    expect(readQueue(storage)).toHaveLength(1);
  });
});
