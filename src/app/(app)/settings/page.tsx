import { getSettings } from "@/server/services/current-user";
import { listLabels } from "@/server/services/labels";
import { listProjects } from "@/server/services/projects";
import { listTemplates } from "@/server/services/templates";
import { listRecurringRules } from "@/server/services/recurring";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { TemplatesSection } from "@/components/settings/templates-section";
import { RecurringSection } from "@/components/settings/recurring-section";
import { ImportExportSection } from "@/components/settings/import-export-section";

export const dynamic = "force-dynamic";

export const metadata = { title: "Настройки" };

export default async function SettingsPage() {
  const [settings, labels, projects, templates, rules] = await Promise.all([
    getSettings(),
    listLabels(),
    listProjects({ includeArchived: true }),
    listTemplates(),
    listRecurringRules(),
  ]);

  return (
    <>
      {/* SettingsPanel держит собственный контейнер с pb-16 — гасим его,
          чтобы новые секции шли с обычным отступом gap-6. */}
      <div className="[&>div]:pb-0">
        <SettingsPanel
          settings={{
            theme: settings.theme === "light" || settings.theme === "dark" ? settings.theme : "system",
            compactCards: settings.compactCards,
            boardSort: settings.boardSort,
            defaultProjectId: settings.defaultProjectId,
          }}
          labels={labels}
          projectOptions={projects
            .filter((project) => !project.archived)
            .map((project) => ({
              id: project.id,
              key: project.key,
              name: project.name,
            }))}
        />
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-16 pt-6">
        <TemplatesSection templates={templates} />
        <RecurringSection
          rules={rules}
          projects={projects.map((project) => ({
            id: project.id,
            key: project.key,
            name: project.name,
            archived: project.archived,
          }))}
        />
        <ImportExportSection
          projects={projects
            .filter((project) => !project.archived)
            .map((project) => ({ key: project.key, name: project.name }))}
        />
      </div>
    </>
  );
}
