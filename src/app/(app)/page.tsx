import { redirect } from "next/navigation";
import { getSettings } from "@/server/services/current-user";
import { listProjects } from "@/server/services/projects";

export const dynamic = "force-dynamic";

/**
 * Короткий URL открывает последний выбранный проект, иначе первый активный,
 * иначе список проектов с онбордингом (SPEC 7.1.2).
 */
export default async function Home() {
  const [settings, projects] = await Promise.all([getSettings(), listProjects()]);

  const preferred = projects.find((project) => project.id === settings.defaultProjectId);
  const target = preferred
    ? `/projects/${preferred.key}`
    : projects[0]
      ? `/projects/${projects[0].key}`
      : "/dashboard";

  redirect(target);
}