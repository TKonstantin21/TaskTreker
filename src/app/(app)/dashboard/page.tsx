import Link from "next/link";
import { FolderPlus, ArrowRight } from "lucide-react";
import { listProjects } from "@/server/services/projects";
import { getProjectStats } from "@/server/services/issues";
import { ISSUE_STATUSES, STATUS_META } from "@/lib/constants";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { plural } from "@/lib/utils";
import { ProjectFormDialog } from "@/components/layout/project-form-dialog";
import { ProjectArchiveButton } from "@/components/layout/project-archive-button";

export const dynamic = "force-dynamic";

export const metadata = { title: "Проекты" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; archived?: string }>;
}) {
  const params = await searchParams;
  const includeArchived = params.archived === "1";
  const projects = await listProjects({ includeArchived });

  if (projects.length === 0 && !includeArchived) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <EmptyState
          icon={FolderPlus}
          title="Проектов пока нет"
          description="Создайте первый проект — по нему будут жить все задачи. В поле «Репозиторий» и «Стек» потом добавится контекст для промптов ИИ-агенту."
          action={<ProjectFormDialog triggerLabel="Создать проект" autoOpen={params.new === "1"} />}
        />
      </div>
    );
  }

  const stats = await Promise.all(
    projects.map(async (project) => ({ project, stats: await getProjectStats(project.id) })),
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold">Проекты</h1>
          <p className="text-sm text-muted-foreground">
            {projects.length} {plural(projects.length, "проект", "проекта", "проектов")}
            {includeArchived ? ", включая архивные" : ""}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Link
            href={includeArchived ? "/dashboard" : "/dashboard?archived=1"}
            className="rounded-md border border-border px-2.5 py-1.5 text-sm hover:bg-surface-2"
          >
            {includeArchived ? "Скрыть архив" : "Показать архив"}
          </Link>
          <ProjectFormDialog triggerLabel="Новый проект" autoOpen={params.new === "1"} />
        </div>
      </header>

      <ul className="grid gap-3 sm:grid-cols-2">
        {stats.map(({ project, stats: projectStats }) => {
          const total = Object.values(projectStats.byStatus).reduce((sum, n) => sum + n, 0);
          const done = projectStats.byStatus.DONE ?? 0;

          return (
            <li key={project.id}>
              <article className="flex h-full flex-col rounded-xl border border-border bg-surface p-4 transition-colors hover:border-ring/40">
                <div className="flex items-start gap-3">
                  <span
                    className="mt-1 h-8 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: project.color }}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={project.archived ? "/dashboard" : `/projects/${project.key}`}
                        className="truncate font-medium hover:underline"
                      >
                        {project.name}
                      </Link>
                      <Badge color={project.color}>{project.key}</Badge>
                      {project.archived ? <Badge>в архиве</Badge> : null}
                    </div>
                    {project.description ? (
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {project.description}
                      </p>
                    ) : null}
                  </div>
                </div>

                {total > 0 ? (
                  <div className="mt-3">
                    <div
                      className="flex h-1.5 overflow-hidden rounded-full bg-surface-2"
                      role="img"
                      aria-label={`Распределение задач: готово ${done} из ${total}`}
                    >
                      {ISSUE_STATUSES.map((status) => {
                        const count = projectStats.byStatus[status] ?? 0;
                        if (count === 0) return null;
                        return (
                          <span
                            key={status}
                            style={{ width: `${(count / total) * 100}%` }}
                            className={
                              status === "DONE"
                                ? "bg-emerald-500"
                                : status === "CANCELED"
                                  ? "bg-zinc-400"
                                  : "bg-accent/60"
                            }
                            title={`${STATUS_META[status].title}: ${count}`}
                          />
                        );
                      })}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {total} {plural(total, "задача", "задачи", "задач")} · готово {done}
                      {project.overdueCount > 0 ? (
                        <span className="ml-1 font-medium text-danger">
                          · просрочено {project.overdueCount}
                        </span>
                      ) : null}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">Задач пока нет</p>
                )}

                <div className="mt-4 flex items-center justify-between gap-2">
                  {!project.archived ? (
                    <Link
                      href={`/projects/${project.key}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
                    >
                      Открыть доску
                      <ArrowRight size={14} aria-hidden />
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">Задачи доступны после возврата</span>
                  )}
                  <ProjectArchiveButton
                    id={project.id}
                    name={project.name}
                    archived={project.archived}
                  />
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </div>
  );
}