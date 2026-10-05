import { getSettings } from "@/server/services/current-user";
import { listLabels } from "@/server/services/labels";
import { listProjects } from "@/server/services/projects";
import { SettingsPanel } from "@/components/settings/settings-panel";

export const dynamic = "force-dynamic";

export const metadata = { title: "Настройки" };

export default async function SettingsPage() {
  const [settings, labels, projects] = await Promise.all([
    getSettings(),
    listLabels(),
    listProjects(),
  ]);

  return (
    <SettingsPanel
      settings={{
        theme: settings.theme === "light" || settings.theme === "dark" ? settings.theme : "system",
        compactCards: settings.compactCards,
        boardSort: settings.boardSort,
        defaultProjectId: settings.defaultProjectId,
      }}
      labels={labels}
      projectOptions={projects.map((project) => ({
        id: project.id,
        key: project.key,
        name: project.name,
      }))}
    />
  );
}