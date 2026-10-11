import { describe, expect, it } from "vitest";

import { convertRawList, serializeConverted } from "@/lib/list-converter";
import { parseImport } from "@/lib/import-export";

// Реалистичный «сырой» список в духе выгрузки из Trello: колонки со статусами
// в скобках, нумерация, «Заголовок: описание», маркер «блокер», чек-листы.
const RAW_TRELLO = `Лендинг Genki English

Колонка 1 (To Do):
1. Подготовка черновика текста: написать варианты для всех блоков
2. Сбор социальных доказательств: отзывы и кейсы
3. Подготовка материалов Genki English: подобрать примеры уроков
4. [КЛЮЧЕВАЯ] Согласование финального текста с заказчиком: старт только после утверждения

Колонка 2 (In Progress):
• Подбор фото/видео контента для первого экрана
- Вёрстка блока с ценами
  - проверить мобильную версию
  - согласовать с дизайном

Колонка 3 (Review):
- Проверка ссылок и форм

Колонка 4 (Done):
- Дизайн-макет утверждён

Backlog:
- Идеи для блога: отложенные темы

Старт только после утверждения текста с заказчиком`;

describe("конвертер произвольного списка", () => {
  it("распознаёт колонки Trello и назначает статусы", () => {
    const { issues } = convertRawList(RAW_TRELLO);

    const byTitle = (part: string) => issues.find((issue) => issue.title.includes(part))!;

    expect(byTitle("Подготовка черновика").status).toBe("TODO");
    expect(byTitle("Вёрстка блока").status).toBe("IN_PROGRESS");
    expect(byTitle("Проверка ссылок").status).toBe("IN_REVIEW");
    expect(byTitle("Дизайн-макет").status).toBe("DONE");
    expect(byTitle("Идеи для блога").status).toBe("BACKLOG");
  });

  it("разделяет «Заголовок: описание» и сохраняет продолжение строк", () => {
    const { issues } = convertRawList(RAW_TRELLO);
    const draft = issues.find((issue) => issue.title === "Подготовка черновика текста")!;

    expect(draft.description).toBe("написать варианты для всех блоков");

    const proof = issues.find((issue) => issue.title === "Сбор социальных доказательств")!;
    expect(proof.description).toBe("отзывы и кейсы");
  });

  it("маркер «блокер» → приоритет HIGH и метка, «[КЛЮЧЕВАЯ]» → HIGH", () => {
    const { issues } = convertRawList(`- Сбор данных (блокер)\n- [КЛЮЧЕВАЯ] Правка текста`);

    expect(issues[0].priority).toBe("HIGH");
    expect(issues[0].labels).toContain("блокер");
    expect(issues[1].priority).toBe("HIGH");
  });

  it("вложенные пункты чек-листа попадают в checklist, а не в задачи", () => {
    const { issues } = convertRawList(RAW_TRELLO);
    const layout = issues.find((issue) => issue.title === "Вёрстка блока с ценами")!;

    expect(issues.map((issue) => issue.title)).not.toContain("проверить мобильную версию");
    expect(layout.checklist.map((item) => item.text)).toEqual([
      "проверить мобильную версию",
      "согласовать с дизайном",
    ]);
  });

  it("строка без буллета после пустой строки становится отдельной задачей (терпимо)", () => {
    const { issues } = convertRawList(RAW_TRELLO);

    const tail = issues.at(-1)!;
    expect(tail.title).toContain("Старт только после");
  });

  it("пустой ввод → 0 задач и предупреждение", () => {
    const { issues, warnings } = convertRawList("   \n  ");

    expect(issues).toHaveLength(0);
    expect(warnings[0]).toContain("Не удалось распознать");
  });

  it("неизвестная колонка → предупреждение, статус не меняется", () => {
    const { issues, warnings } = convertRawList(`В работе:\n- А\n\nРазное:\n- Б`);

    expect(issues[0].status).toBe("IN_PROGRESS");
    expect(issues[1].status).toBe("IN_PROGRESS");
    expect(warnings.some((warning) => warning.includes("неизвестный статус"))).toBe(true);
  });

  it("длинное название усекается до 200 символов с предупреждением", () => {
    const title = "о".repeat(250);
    const { issues, warnings } = convertRawList(`- ${title}`);

    expect(issues[0].title).toHaveLength(200);
    expect(warnings.some((warning) => warning.includes("усечено"))).toBe(true);
  });

  it("лимит 500 задач (SPEC 6.6)", () => {
    const raw = Array.from({ length: 510 }, (_, index) => `- Задача ${index}`).join("\n");
    const { issues, warnings } = convertRawList(raw);

    expect(issues).toHaveLength(500);
    expect(warnings.some((warning) => warning.includes("первые 500"))).toBe(true);
  });
});

describe("сериализация конвертированного списка", () => {
  it("JSON после конвертера проходит штатный parseImport (round-trip)", () => {
    const { issues } = convertRawList(RAW_TRELLO);
    const json = serializeConverted(issues, "json");
    const parsed = parseImport(json, "json");

    expect(parsed.errors).toEqual([]);
    expect(parsed.issues.map((issue) => issue.title)).toEqual(issues.map((issue) => issue.title));
  });

  it("Markdown после конвертера проходит parseImport с чек-листами", () => {
    const { issues } = convertRawList(RAW_TRELLO);
    const md = serializeConverted(issues, "md");
    const parsed = parseImport(md, "md");

    expect(parsed.errors).toEqual([]);
    const layout = parsed.issues.find((issue) => issue.title === "Вёрстка блока с ценами")!;
    expect(layout.checklist).toHaveLength(2);
    expect(layout.status).toBe("IN_PROGRESS");
  });

  it("CSV после конвертера содержит колонки SPEC", () => {
    const { issues } = convertRawList(RAW_TRELLO);
    const csv = serializeConverted(issues, "csv");
    const parsed = parseImport(csv, "csv");

    expect(parsed.errors).toEqual([]);
    expect(parsed.issues.length).toBe(issues.length);
  });
});

// Формат «Леди Фит»: эмодзи-иконки у колонок, заголовки «Задача N.M:»,
// пункты чек-листа без маркеров, проза-описание после заголовка колонки.
const RAW_LADYFIT = `📥 Колонка 1: Backlog (Пул идей и материалов)Здесь собираются все исходные данные перед началом работы.
Задача 1.1: Сбор и подготовка контента
Утвердить финальные тексты заголовков, подзаголовков и оффера.
Собрать фото/видео из зала LadyFit (акцент на уют, поддержку, отсутствие мужчин).
Получить письменное разрешение от Марины К. и Анны В. на использование их отзывов и фото.
Задача 1.2: Техническая подготовка
Зарегистрировать/подготовить домен для лендинга.
Получить доступы к API или вебхукам CRM SportPriority.
📝 Колонка 2: To Do (Готово к работе)
Задачи с полностью готовыми материалами, ожидающие исполнения.
Задача 2.1: Прототипирование и Дизайн
Создать wireframe (каркас) лендинга LadyFit.
Отрисовать дизайн первого экрана (Hero Section) в теплой цветовой гамме.
🐛 Колонка 5: QA & Fixes (Тестирование и правки)
Этап контроля качества после верстки.
Задача 5.1: Техническое тестирование
Проверить кроссбраузерность (Chrome, Safari, Firefox).
Протестировать адаптивность на iPhone, Android и планшетах.
✅ Колонка 6: Done (Готово)
Полностью завершенные задачи.
Задача 6.1: Запуск проекта
Опубликовать сайт на хостинге.
Установить коды Яндекс.Метрики и Google Analytics.
💡 Рекомендации по ведению доски:
Лейблы: Используйте цветные метки для типов задач: Дизайн (синий), Верстка (зеленый).
Приоритет: Если задача срочная, добавляйте в начало названия значок 🔥.`;

describe("конвертер: формат «Леди Фит» (эмодзи + Задача N.M)", () => {
  it("эмодзи-иконки колонок распознаются как секции", () => {
    const { issues } = convertRawList(RAW_LADYFIT);
    const byTitle = (part: string) => issues.find((issue) => issue.title.includes(part))!;

    expect(byTitle("Сбор и подготовка контента").status).toBe("BACKLOG");
    expect(byTitle("Прототипирование и Дизайн").status).toBe("TODO");
    expect(byTitle("Техническое тестирование").status).toBe("IN_REVIEW");
    expect(byTitle("Запуск проекта").status).toBe("DONE");
  });

  it("«Колонка N: Status» с эмодзи не создаёт мусорную задачу «Колонка 1»", () => {
    const { issues } = convertRawList(RAW_LADYFIT);

    expect(issues.map((issue) => issue.title)).not.toContain("Колонка 1");
    expect(issues.map((issue) => issue.title)).not.toContain("📥 Колонка 1");
  });

  it("«Задача N.M:» создаёт задачи, строки под ней — чек-лист", () => {
    const { issues } = convertRawList(RAW_LADYFIT);
    const content = issues.find((issue) => issue.title === "Сбор и подготовка контента")!;

    expect(content.checklist.map((item) => item.text)).toEqual([
      "Утвердить финальные тексты заголовков, подзаголовков и оффера.",
      "Собрать фото/видео из зала LadyFit (акцент на уют, поддержку, отсутствие мужчин).",
      "Получить письменное разрешение от Марины К. и Анны В. на использование их отзывов и фото.",
    ]);
  });

  it("проза после заголовка колонки не становится задачей", () => {
    const { issues, warnings } = convertRawList(RAW_LADYFIT);
    const titles = issues.map((issue) => issue.title);

    expect(titles).not.toContain("Здесь собираются все исходные данные перед началом работы.");
    expect(titles).not.toContain("Задачи с полностью готовыми материалами, ожидающие исполнения.");
    expect(warnings.some((warning) => warning.includes("описаний колонок"))).toBe(true);
  });

  it("блок «Рекомендации» не плодит мусорные задачи «Лейблы»/«Приоритет»", () => {
    const { issues } = convertRawList(RAW_LADYFIT);
    const titles = issues.map((issue) => issue.title);

    expect(titles).not.toContain("Лейблы");
    expect(titles).not.toContain("Приоритет");
    expect(titles).not.toContain("Рекомендации по ведению доски");
  });

  it("итого распознаётся 5 задач «Задача N.M», проза и рекомендации отброшены", () => {
    const { issues } = convertRawList(RAW_LADYFIT);

    expect(issues.map((issue) => issue.title)).toEqual([
      "Сбор и подготовка контента",
      "Техническая подготовка",
      "Прототипирование и Дизайн",
      "Техническое тестирование",
      "Запуск проекта",
    ]);
  });
});
