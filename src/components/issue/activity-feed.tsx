import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Activity = {
  id: string;
  issueId: string;
  actor: string | null;
  field: string | null;
  fromValue: string | null;
  toValue: string | null;
  meta: unknown;
  createdAt: Date;
};

type Props = {
  activities: Activity[];
};

export function ActivityFeed({ activities }: Props) {
  const sorted = [...activities].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  if (sorted.length === 0) {
    return (
      <section className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
        <h3 className="text-xs font-semibold">Активность</h3>
        <p className="text-xs text-muted-foreground">Активности пока нет</p>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3">
      <h3 className="text-xs font-semibold">Активность</h3>
      <div className="flex flex-col gap-2">
        {sorted.map((a) => (
          <div key={a.id} className="rounded-md border border-border/60 bg-background/40 p-2 text-xs">
            <div className="mb-1 flex items-center gap-2 text-muted-foreground">
              <span className="font-medium text-foreground">{a.actor ?? "Система"}</span>
              <span>·</span>
              <time dateTime={a.createdAt.toString()}>{new Date(a.createdAt).toLocaleString()}</time>
              {a.field ? <span>· {a.field}</span> : null}
            </div>
            {a.toValue ? (
              <div className="prose prose-xs max-w-none dark:prose-invert prose-p:my-0.5">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{a.toValue}</ReactMarkdown>
              </div>
            ) : a.fromValue ? (
              <p className="text-muted-foreground line-through">{a.fromValue}</p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

