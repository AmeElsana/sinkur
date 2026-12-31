import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { TaskList, type Task } from "@/components/task-list";
export const dynamic = "force-dynamic";
export default async function TasksPage() {
  const tenant = process.env.DEV_TENANT_ID;
  const data = tenant ? await apiGet<{ items: Task[] }>(`/v1/tenants/${tenant}/tasks`).catch(() => null) : null;
  return (
    <>
      <PageHeader title="Tasks" lead="Everything the office needs to do. Completed tasks stay below open ones for 30 days and remain on their job permanently." />
      {data ? <TaskList tasks={data.items} showJob title="All tasks" /> : <p className="alert alert--error">Tasks are unavailable right now.</p>}
    </>
  );
}
