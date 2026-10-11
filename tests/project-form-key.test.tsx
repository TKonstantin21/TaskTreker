import * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { createMock, updateMock, refreshMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  updateMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("@/app/actions", () => ({
  actionCreateProject: createMock,
  actionUpdateProject: updateMock,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn(), back: vi.fn() }),
}));

import { ProjectFormDialog } from "@/components/layout/project-form-dialog";
import { ToastProvider } from "@/components/ui/toast";

// Диалог на Radix в jsdom прогрессивно замедляется от теста к тесту.
vi.setConfig({ testTimeout: 20000 });

async function openDialog() {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ProjectFormDialog />
    </ToastProvider>,
  );
  await user.click(await screen.findByRole("button", { name: "Новый проект" }));
  const keyInput = await screen.findByLabelText(/Ключ/);
  const nameInput = screen.getByLabelText(/Название/);
  return { user, keyInput, nameInput };
}

describe("форма проекта: поле ключа", () => {
  it("ручной ключ переживает правку названия", async () => {
    const { user, keyInput, nameInput } = await openDialog();

    await user.type(keyInput, "ZZ");
    await user.type(nameInput, "Ab");

    expect(keyInput).toHaveValue("ZZ");
  });

  it("кириллица транслитерируется, а не съедается", async () => {
    const { user, keyInput } = await openDialog();

    await user.type(keyInput, "Тест");

    expect(keyInput).toHaveValue("TEST");
  });

  it("правка названия сама подставляет латинский ключ", async () => {
    const { user, keyInput, nameInput } = await openDialog();

    await user.type(nameInput, "Мой проект");

    expect(keyInput).toHaveValue("MOYPROEK");
  });

  it("первая клавиша заменяет авто-ключ, заполненный на все 8 символов", async () => {
    const { user, keyInput, nameInput } = await openDialog();

    await user.type(nameInput, "My Project");
    expect(keyInput).toHaveValue("MYPROJEC");

    await user.type(keyInput, "X");

    expect(keyInput).toHaveValue("X");
  });

  it("неполный авто-ключ дополняется вручную и не стирается правкой названия", async () => {
    const { user, keyInput, nameInput } = await openDialog();

    await user.type(nameInput, "Acme");
    expect(keyInput).toHaveValue("ACME");

    await user.type(keyInput, "2");
    expect(keyInput).toHaveValue("ACME2");

    await user.type(nameInput, "x");
    expect(keyInput).toHaveValue("ACME2");
  });
});
