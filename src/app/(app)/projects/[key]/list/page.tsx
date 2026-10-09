import { notFound } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ListChecks } from "lucide-react";
import { listProjects } from "@/server/services/projects";
import { listIssues } from "@/server/services/issues";
import { listLabels, listSavedViews } from "@/server/services/labels";
import { listSprints } from "@/server/services/sprints";
import { getCurrentUser, getSettings } from "@/server/services/current-user";
import { IssueList } from "@/components/issue/issue-list";
import { FilterBarClient } from "@/components/filters/filter-bar-client";
import { EmptyState, Badge } from "@/components/ui/primitives";
import { ProjectFormDialog } from "@/components/layout/project-form-dialog";
import { parseFilters, parseSort } from "@/lib/filter-params";
import { plural } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Params = Promise<{ key: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function findProject(key: string) {
  const normalized = key.toUpperCase();
  const projects = await listProjects({ includeArchived: true });
  return projects.find((project) => project.key === normalized) ?? null;
}

export const metadata = { title: "Список задач" };

export default async function ProjectListPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { key } = await params;
  const raw = await searchParams;

  const project = await findProject(key);
  if (!project) notFound();

  const user = await getCurrentUser();
  const settings = await getSettings();
  const labels = await listLabels();
  const savedViews = await listSavedViews(user.id);
  const filters = parseFilters(raw);
  const sort = parseSort(raw.sort, parseSort(settings.boardSort, "createdAt"));

  const [{ issues, total }, sprints] = await Promise.all([
    listIssues({
      projectId: project.id,
      statuses: filters.statuses,
      priorities: filters.priorities,
      types: filters.types,
      labels: filters.labels,
      labelMode: filters.labelMode,
      search: filters.search || undefined,
      due: filters.due || undefined,
      sprint: filters.sprint || undefined,
      sort,
      limit: 200,
    }),
    // Спринты нужны списку для массового добавления (SPEC 7.3.1, способ №4).
    listSprints(project.id),
  ]);

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3">
        <span
          className="h-8 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: project.color }}
          aria-hidden
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-base font-semibold">{project.name}</h1>
            <Badge color={project.color}>{project.key}</Badge>
            <Badge>список</Badge>
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {plural(total, "задача", "задачи", "задач")} всего
              {total > issues.length ? `, показано ${issues.length}` : ""}
            </span>
            {project.overdueCount > 0 ? (
              <span className="flex items-center gap-1 font-medium text-danger">
                <AlertTriangle size={12} aria-hidden />
                просрочено {project.overdueCount}
              </span>
            ) : null}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <ProjectFormDialog
            project={project}
            triggerLabel="Настроить проект"
            triggerVariant="outline"
          />
        </div>
      </header>

      <FilterBarClient
        labels={labels.map((label) => ({ id: label.id, name: label.name, color: label.color }))}
        savedViews={savedViews.map((view) => ({
          id: view.id,
          name: view.name,
          filters: view.filters,
        }))}
        view="list"
        boardHref={`/projects/${project.key}`}
        listHref={`/projects/${project.key}/list`}
        defaultSort={sort}
      />

      {total === 0 ? (
        <div className="flex flex-1 items-center justify-center p-8">
          <EmptyState
            icon={ListChecks}
            title="Под фильтры ничего не попало"
            description="Сбросьте фильтры, создайте задачу через n или вернитесь к доске."
            action={
              <Link
                href={`/projects/${project.key}`}
                className="rounded-md border border-border px-2.5 py-1.5 text-sm hover:bg-surface-2"
              >
                К доске
              </Link>
            }
          />
        </div>
      ) : (
        <IssueList initialIssues={issues} sprints={sprints} />
      )}
    </div>
  );
}