import { describe, expect, it } from "vitest";
import { blockingEdge, blockingGraph, hasBlockingPath, wouldCreateBlockCycle } from "@/lib/links";

const A = "issue-a";
const B = "issue-b";
const C = "issue-c";
const D = "issue-d";

describe("граф блокировок (SPEC 7.2.3)", () => {
  it("BLOCKS и BLOCKED_BY сводятся к одному каноничному ребру", () => {
    expect(blockingEdge({ fromId: A, toId: B, type: "BLOCKS" })).toEqual({ from: A, to: B });
    expect(blockingEdge({ fromId: B, toId: A, type: "BLOCKED_BY" })).toEqual({ from: A, to: B });
    expect(blockingEdge({ fromId: A, toId: B, type: "RELATES_TO" })).toBeNull();
    expect(blockingEdge({ fromId: A, toId: B, type: "DUPLICATES" })).toBeNull();
  });

  it("граф собирается только из блокирующих связей", () => {
    const graph = blockingGraph([
      { fromId: A, toId: B, type: "BLOCKS" },
      { fromId: B, toId: A, type: "BLOCKED_BY" }, // то же ребро A → B
      { fromId: A, toId: C, type: "RELATES_TO" }, // не блокировка
    ]);
    expect([...(graph.get(A) ?? [])]).toEqual([B]);
    expect(graph.has(C)).toBe(false);
  });

  it("hasBlockingPath находит косвенный путь и не зацикливается", () => {
    const graph = blockingGraph([
      { fromId: A, toId: B, type: "BLOCKS" },
      { fromId: B, toId: C, type: "BLOCKS" },
      { fromId: C, toId: A, type: "BLOCKS" },
    ]);
    expect(hasBlockingPath(graph, A, C)).toBe(true);
    expect(hasBlockingPath(graph, C, A)).toBe(true);
    expect(hasBlockingPath(graph, A, D)).toBe(false);
    // Пустой путь: узел достижим из самого себя.
    expect(hasBlockingPath(graph, A, A)).toBe(true);
    // Изолированный узел не даёт ложных срабатываний.
    expect(hasBlockingPath(new Map(), D, D)).toBe(true);
  });

  it("прямой цикл из двух задач отклоняется", () => {
    const existing = [{ fromId: A, toId: B, type: "BLOCKS" }];
    expect(wouldCreateBlockCycle(existing, { fromId: B, toId: A, type: "BLOCKS" })).toBe(true);
    // «A заблокирована B» — ребро B → A, замыкающее цикл A → B.
    expect(wouldCreateBlockCycle(existing, { fromId: A, toId: B, type: "BLOCKED_BY" })).toBe(true);
    // «B заблокирована A» — то же ребро A → B, цикла нет.
    expect(wouldCreateBlockCycle(existing, { fromId: B, toId: A, type: "BLOCKED_BY" })).toBe(false);
  });

  it("косвенный цикл через третью задачу отклоняется", () => {
    const existing = [
      { fromId: A, toId: B, type: "BLOCKS" },
      { fromId: B, toId: C, type: "BLOCKS" },
    ];
    expect(wouldCreateBlockCycle(existing, { fromId: C, toId: A, type: "BLOCKS" })).toBe(true);
    // «A заблокирована C» — ребро C → A, тоже замыкает путь A → B → C.
    expect(
      wouldCreateBlockCycle(existing, { fromId: A, toId: C, type: "BLOCKED_BY" }),
    ).toBe(true);
  });

  it("нормальное (не циклическое) ребро разрешено", () => {
    const existing = [{ fromId: A, toId: B, type: "BLOCKS" }];
    // Новое ребро в ту же сторону — не цикл, а дубль направления.
    expect(wouldCreateBlockCycle(existing, { fromId: A, toId: B, type: "BLOCKS" })).toBe(false);
    expect(wouldCreateBlockCycle(existing, { fromId: B, toId: C, type: "BLOCKS" })).toBe(false);
    expect(wouldCreateBlockCycle([], { fromId: A, toId: B, type: "BLOCKS" })).toBe(false);
  });

  it("дружеские связи никогда не считаются циклом", () => {
    const existing = [
      { fromId: A, toId: B, type: "RELATES_TO" },
      { fromId: B, toId: A, type: "RELATES_TO" },
    ];
    expect(wouldCreateBlockCycle(existing, { fromId: A, toId: B, type: "DUPLICATES" })).toBe(false);
    expect(wouldCreateBlockCycle(existing, { fromId: B, toId: C, type: "RELATES_TO" })).toBe(false);
  });
});
