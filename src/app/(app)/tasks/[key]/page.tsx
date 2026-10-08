import { notFound } from "next/navigation";
import { getIssueDtoByKey } from "@/server/services/issues";
import { listLabels } from "@/server/services/labels";
import { listComments } from "@/server/services/comments";
import { listActivity } from "@/server/services/activity";
import { listLinks } from "@/server/services/links";
import { listSprints } from "@/server/services/sprints";
import { listIssueEntries } from "@/server/services/time-tracking";
import { IssueDetail } from "@/components/issue/issue-detail";
import { CommentThread } from "@/components/issue/comment-thread";
import { ActivityFeed } from "@/components/issue/activity-feed";
import { IssueLinks } from "@/components/issue/issue-links";

export const dynamic = "force-dynamic";

type Params = Promise<{ key: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { key } = await params;
  const issue = await getIssueDtoByKey(key).catch(() => null);
  return { title: issue ? `${issue.key} · ${issue.title}` : key.toUpperCase() };
}

export default async function TaskPage({ params }: { params: Params }) {
  const { key } = await params;
  const issue = await getIssueDtoByKey(key).catch(() => null);
  if (!issue) notFound();

  const [labels, comments, activities, links, sprints, entries] = await Promise.all([
    listLabels(),
    listComments(issue.id),
    listActivity(issue.id),
    listLinks(issue.id),
    listSprints(issue.projectId),
    listIssueEntries(issue.key),
  ]);

  return (
    <div className="flex flex-col">
      <IssueDetail
        issue={issue}
        labels={labels.map((label) => ({ id: label.id, name: label.name, color: label.color }))}
        sprints={sprints}
        entries={entries}
      />

      <div className="mx-auto grid w-full max-w-5xl gap-4 px-4 pb-16 lg:grid-cols-2">
        <CommentThread issueKey={issue.key} comments={comments} />
        <IssueLinks issueKey={issue.key} linksFrom={links.linksFrom} linksTo={links.linksTo} />
        <div className="lg:col-span-2">
          <ActivityFeed activities={activities} />
        </div>
      </div>
    </div>
  );
}
