import { AppShell } from "@/components/layout/app-shell";
import { listProjects } from "@/server/services/projects";
import { listLabels } from "@/server/services/labels";
import { getSettings } from "@/server/services/current-user";
import { requireUser } from "@/server/services/current-user";

/** Вся закрытая часть приложения требует действующей сессии. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/dashboard");
  const [settings, projects, labels] = await Promise.all([
    getSettings(),
    listProjects({ includeArchived: true }),
    listLabels(),
  ]);

  return (
    <AppShell
      user={{ name: user.name, email: user.email }}
      projects={projects.map((project) => ({
        id: project.id,
        key: project.key,
        name: project.name,
        color: project.color,
        archived: project.archived,
        openCount: project.openCount,
        overdueCount: project.overdueCount,
      }))}
      labels={labels.map((label) => ({
        id: label.id,
        name: label.name,
        color: label.color,
        issueCount: label.issueCount,
      }))}
      defaultProjectId={settings.defaultProjectId}
    >
      {children}
    </AppShell>
  );
}