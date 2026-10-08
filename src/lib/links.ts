/**
 * Граф блокировок (SPEC 7.2.3): «блокирует/заблокирована» — ориентированные
 * рёбра, циклы между ними запрещены (критерий приёмки этапа 2, №4: попытка
 * создать цикл отклоняется с 422 и не создаёт связь). Дружеские типы
 * (RELATES_TO, DUPLICATES) в циклы не превращаются.
 *
 * Чистая логика без обращений к базе — покрыта юнит-тестами
 * (tests/links-graph.test.ts).
 */

export type LinkType = "BLOCKS" | "BLOCKED_BY" | "RELATES_TO" | "DUPLICATES";

export type LinkLike = { fromId: string; toId: string; type: string };

/**
 * Каноничное ребро «from блокирует to»: BLOCKS смотрит от from к to,
 * BLOCKED_BY — наоборот. Для дружеских типов рёбра нет.
 */
export function blockingEdge(link: LinkLike): { from: string; to: string } | null {
  if (link.type === "BLOCKS") return { from: link.fromId, to: link.toId };
  if (link.type === "BLOCKED_BY") return { from: link.toId, to: link.fromId };
  return null;
}

/** Смежность графа блокировок: id задачи → id тех, кого она блокирует. */
export function blockingGraph(links: LinkLike[]): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  for (const link of links) {
    const edge = blockingEdge(link);
    if (!edge) continue;
    const neighbors = graph.get(edge.from) ?? new Set<string>();
    neighbors.add(edge.to);
    graph.set(edge.from, neighbors);
  }
  return graph;
}

/** Есть ли путь из `start` в `target` (пустой путь: start === target). */
export function hasBlockingPath(
  graph: Map<string, Set<string>>,
  start: string,
  target: string,
): boolean {
  const queue = [start];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const current = queue.pop() as string;
    if (current === target) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of graph.get(current) ?? []) {
      if (!seen.has(next)) queue.push(next);
    }
  }
  return false;
}

/**
 * Создаст ли новая связь цикл: ребро from → to циклично тогда, когда to уже
 * (пусть косвенно) блокирует from. Передавать все существующие связи проекта
 * и саму новую — функция добавляет её в граф сама.
 */
export function wouldCreateBlockCycle(links: LinkLike[], next: LinkLike): boolean {
  const edge = blockingEdge(next);
  if (!edge) return false;
  const graph = blockingGraph([...links, next]);
  // Из хвоста нового ребра должен вести путь назад в его голову.
  return hasBlockingPath(graph, edge.to, edge.from);
}
