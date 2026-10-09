import * as React from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { moveMock, sprintMock, createMock, commentMock, refreshMock } = vi.hoisted(() => ({
  moveMock: vi.fn(),
  sprintMock: vi.fn(),
  createMock: vi.fn(),
  commentMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("@/app/actions", () => ({
  actionMoveIssueToNeighbours: moveMock,
  actionQuickAdd: createMock,
  actionAddComment: commentMock,
}));
vi.mock("@/app/actions/stage3", () => ({ actionSetIssueSprint: sprintMock }));
// Стабильный роутер: новый объект на каждый рендер пересобрал бы эффект
// провайдера и сам запустил бы повторную отправку — это заслонило бы сценарий.
vi.mock("next/navigation", () => {
  const router = { refresh: refreshMock, push: vi.fn(), back: vi.fn() };
  return { useRouter: () => router };
});

import { OfflineProvider, useOfflineQueue } from "@/components/offline/offline-provider";
import { OFFLINE_QUEUE_KEY } from "@/lib/offline-store";
import { ToastProvider } from "@/components/ui/toast";

type Offline = ReturnType<typeof useOfflineQueue>;

let offline: Offline | null = null;

function Probe() {
  offline = useOfflineQueue();
  return <div data-testid="pending">{offline.pending}</div>;
}

function renderProvider() {
  return render(
    <ToastProvider>
      <OfflineProvider>
        <Probe />
      </OfflineProvider>
    </ToastProvider>,
  );
}

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    get: () => value,
  });
}

/** Переход в онлайн: подменяем флаг и дёргаем событие, как это делает браузер. */
function bringOnline() {
  setOnline(true);
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
}

const MOVE = { issueKey: "ACM-1", status: "DONE", beforeId: null, afterId: null };

beforeEach(() => {
  window.localStorage.clear();
  offline = null;
  setOnline(true);
  // reset, а не clear: сбрасываем и очереди mockResolvedValueOnce между тестами.
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  setOnline(true);
});

describe("Офлайн-очередь изменений (SPEC, этап 4)", () => {
  it("офлайн: мутация складывается в очередь, а не уходит на сервер", async () => {
    setOnline(false);
    renderProvider();

    await act(async () => {
      offline!.enqueueMove(MOVE);
    });

    expect(offline!.pending).toBe(1);
    expect(offline!.online).toBe(false);
    expect(moveMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).not.toBeNull();
  });

  it("очередь переживает перезагрузку страницы", async () => {
    setOnline(false);
    const first = renderProvider();
    await act(async () => {
      offline!.enqueueMove(MOVE);
    });
    first.unmount();

    renderProvider();

    expect(offline!.pending).toBe(1);
    expect(moveMock).not.toHaveBeenCalled();
  });

  it("слияние при повторном переносе не раздувает очередь", async () => {
    setOnline(false);
    renderProvider();

    await act(async () => {
      offline!.enqueueMove(MOVE);
      offline!.enqueueMove({ ...MOVE, status: "IN_PROGRESS" });
    });

    expect(offline!.pending).toBe(1);
  });

  it("появление сети воспроизводит очередь по порядку", async () => {
    setOnline(false);
    renderProvider();

    await act(async () => {
      offline!.enqueueMove(MOVE);
      offline!.enqueueSprint({ issueKey: "ACM-1", sprintId: "sprint-1" });
      offline!.enqueueCreate({ input: "Баг падения @ACM", projectId: "p1" });
    });
    expect(offline!.pending).toBe(3);

    moveMock.mockResolvedValueOnce({ ok: true });
    sprintMock.mockResolvedValueOnce({ ok: true });
    createMock.mockResolvedValueOnce({ ok: true });

    bringOnline();

    await waitFor(() => expect(offline!.pending).toBe(0));
    expect(moveMock).toHaveBeenCalledWith("ACM-1", "DONE", null, null);
    expect(sprintMock).toHaveBeenCalledWith("ACM-1", "sprint-1");
    expect(createMock).toHaveBeenCalledWith({ input: "Баг падения @ACM", projectId: "p1" });

    // Порядок воспроизведения — порядок действий пользователя.
    expect(moveMock.mock.invocationCallOrder[0]).toBeLessThan(sprintMock.mock.invocationCallOrder[0]);
    expect(sprintMock.mock.invocationCallOrder[0]).toBeLessThan(createMock.mock.invocationCallOrder[0]);
    expect(refreshMock).toHaveBeenCalled();
  });

  it("офлайн-комментарий уходит в очередь и отправляется при подключении", async () => {
    setOnline(false);
    renderProvider();

    await act(async () => {
      offline!.enqueueComment({ issueKey: "ACM-1", body: "Проверил, всё ок" });
    });

    expect(offline!.pending).toBe(1);
    expect(commentMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).not.toBeNull();

    commentMock.mockResolvedValueOnce({ ok: true });
    bringOnline();

    await waitFor(() => expect(offline!.pending).toBe(0));
    expect(commentMock).toHaveBeenCalledWith("ACM-1", "Проверил, всё ок");
    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).toBeNull();
  });

  it("без сети flush не трогает очередь", async () => {
    setOnline(false);
    renderProvider();
    await act(async () => {
      offline!.enqueueMove(MOVE);
    });

    await act(async () => {
      await offline!.flush();
    });

    expect(moveMock).not.toHaveBeenCalled();
    expect(offline!.pending).toBe(1);
  });

  it("временный сбой транспорта оставляет операцию в очереди", async () => {
    setOnline(false);
    renderProvider();
    await act(async () => {
      offline!.enqueueMove(MOVE);
    });

    moveMock.mockRejectedValueOnce(new Error("fetch failed"));
    bringOnline();

    await waitFor(() => expect(moveMock).toHaveBeenCalledTimes(1));
    expect(offline!.pending).toBe(1);
  });

  it("ошибка сервера снимает операцию и не блокирует остальную очередь", async () => {
    setOnline(false);
    renderProvider();
    await act(async () => {
      offline!.enqueueMove(MOVE);
      offline!.enqueueMove({ ...MOVE, issueKey: "ACM-2" });
    });

    moveMock
      .mockResolvedValueOnce({ ok: false, error: "Спринт закрыт" })
      .mockResolvedValueOnce({ ok: false, error: "Задача не найдена" });

    bringOnline();

    await waitFor(() => expect(offline!.pending).toBe(0));
    // Постоянные ошибки не застревают: очередь проходится до конца.
    expect(moveMock).toHaveBeenCalledTimes(2);
    // Ни одной удачной операции — обновлять страницу нечего.
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("операция, добавленная во время отправки, не теряется", async () => {
    setOnline(false);
    renderProvider();
    await act(async () => {
      offline!.enqueueMove(MOVE);
    });

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    moveMock.mockImplementationOnce(async () => {
      await gate;
      return { ok: true };
    });
    createMock.mockResolvedValue({ ok: true });

    bringOnline();
    await waitFor(() => expect(moveMock).toHaveBeenCalledTimes(1));

    // Пока первый перенос в полёте, пользователь создаёт задачу.
    await act(async () => {
      offline!.enqueueCreate({ input: "Вторая задача" });
    });
    expect(offline!.pending).toBe(2);

    release();
    // Перенос ушёл, но новая операция осталась в очереди — не съедена снимком.
    await waitFor(() => expect(offline!.pending).toBe(1));
    expect(createMock).not.toHaveBeenCalled();

    await act(async () => {
      await offline!.flush();
    });
    await waitFor(() => expect(offline!.pending).toBe(0));
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("возвращаемся в исходное состояние: очередь пуста, всё отправлено", async () => {
    setOnline(false);
    renderProvider();
    await act(async () => {
      offline!.enqueueCreate({ input: "Новая @ACM" });
    });

    createMock.mockResolvedValueOnce({ ok: true });
    bringOnline();

    await waitFor(() => expect(offline!.pending).toBe(0));
    expect(window.localStorage.getItem(OFFLINE_QUEUE_KEY)).toBeNull();
  });
});
