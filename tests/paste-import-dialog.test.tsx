import * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PasteImportDialog } from "@/components/settings/paste-import-dialog";
import { ToastProvider } from "@/components/ui/toast";

// Диалог на Radix в jsdom замедляется от теста к тесту (см. project-form-key.test.tsx).
vi.setConfig({ testTimeout: 20000 });

function setup(onApply = vi.fn()) {
  const onOpenChange = vi.fn();
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <PasteImportDialog open onOpenChange={onOpenChange} onApply={onApply} />
    </ToastProvider>,
  );
  return { user, onApply, onOpenChange };
}

describe("диалог вставки списка из буфера", () => {
  it("показывает три формата, JSON выбран по умолчанию", async () => {
    setup();

    expect(screen.getByRole("radio", { name: "JSON" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Markdown" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: "CSV" })).toHaveAttribute("aria-checked", "false");
  });

  it("«Предпросмотр» передаёт File с расширением выбранного формата", async () => {
    const { user, onApply } = setup();

    await user.click(screen.getByRole("radio", { name: "CSV" }));
    await user.type(screen.getByLabelText("Список задач"), "key;title\nLGENKI-1;Задача");
    await user.click(screen.getByRole("button", { name: "Предпросмотр" }));

    expect(onApply).toHaveBeenCalledTimes(1);
    const file = onApply.mock.calls[0]?.[0] as File;
    expect(file.name).toBe("paste.csv");
    expect(file.type).toBe("text/csv");
    // jsdom не реализует File.text() — сверяем размер содержимого.
    expect(file.size).toBe(new Blob(["key;title\nLGENKI-1;Задача"]).size);
  });

  it("кнопки «Предпросмотр» и «Скачать файл» пусты при пустом тексте", async () => {
    setup();

    expect(screen.getByRole("button", { name: "Предпросмотр" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Скачать файл/ })).toBeDisabled();
  });

  it("подсказывает при несоответствии текста формату, но не блокирует", async () => {
    const { user, onApply } = setup();

    await user.type(screen.getByLabelText("Список задач"), "## LGENKI-1 Задача");
    expect(screen.getByText(/не начинается с \{ или \[/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Предпросмотр" }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("«Прочитать буфер» подставляет текст из navigator.clipboard", async () => {
    const { user } = setup();
    // user-event подменяет clipboard своим стабом при setup() — определяем после.
    const readText = vi.fn().mockResolvedValue('{ "issues": [] }');
    Object.defineProperty(navigator, "clipboard", {
      value: { readText },
      configurable: true,
    });

    await user.click(screen.getByRole("button", { name: "Прочитать буфер" }));

    expect(readText).toHaveBeenCalledTimes(1);
    expect(await screen.findByDisplayValue('{ "issues": [] }')).toBeInTheDocument();
  });

  it("«Конвертировать список» превращает сырой список в выбранный формат", async () => {
    const { user } = setup();

    await user.type(
      screen.getByLabelText("Список задач"),
      "Колонка 1 (To Do):\n- Задача A: описание\n- Задача B",
    );
    await user.click(screen.getByRole("button", { name: "Конвертировать список" }));

    const textarea = screen.getByLabelText("Список задач") as HTMLTextAreaElement;
    expect(textarea.value).toContain('"issues"');
    expect(textarea.value).toContain("Задача A");
    expect(textarea.value).toContain("описание");
  });

  it("«Конвертировать список» на пустом тексте неактивна", async () => {
    setup();

    expect(screen.getByRole("button", { name: "Конвертировать список" })).toBeDisabled();
  });
});
