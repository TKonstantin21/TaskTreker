import { notFound } from "next/navigation";
import Link from "next/link";
import { FolderKanban, AlertTriangle } from "lucide-react";
import { listProjects, type ProjectListItem } from "@/server/services/projects";
import { listIssues } from "@/server/services/issues";
import { listLabels, listSavedViews } from "@/server/services/labels";
import { listSprints } from "@/server/services/sprints";
import { spawnDueRecurring, type SpawnResult } from "@/server/services/recurring";
import { getCurrentUser, getSettings } from "@/server/services/current-user";
import { Board } from "@/components/board/board";
import { SprintPanel } from "@/components/sprint/sprint-panel";
import { FilterBarClient } from "@/components/filters/filter-bar-client";
import { EmptyState, Badge } from "@/components/ui/primitives";
import { ProjectFormDialog } from "@/components/layout/project-form-dialog";
import { parseFilters, parseSort } from "@/lib/filter-params";
import { plural } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Params = Promise<{ key: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function findProject(key: string): Promise<ProjectListItem | null> {
  const normalized = key.toUpperCase();
  const projects = await listProjects({ includeArchived: true });
  return projects.find((project) => project.key === normalized) ?? null;
}

export async function generateMetadata({ params }: { params: Params }) {
  const { key } = await params;
  const project = await findProject(key);
  return { title: project ? `${project.key} · ${project.name}` : key.toUpperCase() };
}

export default async function ProjectBoardPage({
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
  const sort = parseSort(raw.sort, parseSort(settings.boardSort));

  // Ленивый спавн повторяющихся задач при открытии доски (SPEC 7.3.5):
  // выполняется до списка, чтобы доска сразу показала новые экземпляры.
  const spawn: SpawnResult = await spawnDueRecurring(project.id);

  const [{ issues }, sprints] = await Promise.all([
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
    listSprints(project.id),
  ]);

  // Режим спринта (SPEC 7.3.1): показан конкретный спринт — колонка «Отложено»
  // (бэклог спринта) прячется по умолчанию. Фильтр «Спринт: пустые» режимом
  // не считаем: там нет спринта, чей бэклог мы прячем.
  const sprintMode = filters.sprint !== "" && filters.sprint !== "empty";

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-0 flex-col">
      <ProjectHeader project={project} issueCount={issues.length} />

      <FilterBarClient
        labels={labels.map((label) => ({ id: label.id, name: label.name, color: label.color }))}
        savedViews={savedViews.map((view) => ({
          id: view.id,
          name: view.name,
          filters: view.filters,
        }))}
        view="board"
        boardHref={`/projects/${project.key}`}
        listHref={`/projects/${project.key}/list`}
        defaultSort={sort}
      />

      <div className="flex min-h-0 flex-1">
        <Board
          initialIssues={issues}
          wipLimit={project.wipLimit}
          compact={settings.compactCards}
          sprintMode={sprintMode}
          spawnNotice={
            spawn.created.length > 0 || spawn.autoCompleted.length > 0 ? spawn : null
          }
          sprintPanel={<SprintPanel sprints={sprints} projectId={project.id} />}
          emptyState={
            <EmptyState
              icon={FolderKanban}
              title="В проекте нет задач"
              description="Создайте первую задачу: нажмите n или кнопку «Новая задача» и опишите её одной строкой."
              action={
                <Link
                  href="/dashboard"
                  className="rounded-md border border-border px-2.5 py-1.5 text-sm hover:bg-surface-2"
                >
                  К списку проектов
                </Link>
              }
            />
          }
        />
      </div>
    </div>
  );
}

function ProjectHeader({
  project,
  issueCount,
}: {
  project: ProjectListItem;
  issueCount: number;
}) {
  return (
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
          {project.archived ? <Badge>в архиве</Badge> : null}
          {project.wipLimit ? <Badge>WIP ≤ {project.wipLimit}</Badge> : null}
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{plural(issueCount, "задача", "задачи", "задач")}</span>
          {project.overdueCount > 0 ? (
            <span className="flex items-center gap-1 font-medium text-danger">
              <AlertTriangle size={12} aria-hidden />
              просрочено {project.overdueCount}
            </span>
          ) : null}
          <span className="truncate font-mono">
            {project.repoUrl ?? "репозиторий не указан — будет в промпте"}
          </span>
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
  );
}