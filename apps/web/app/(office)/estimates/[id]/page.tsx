import Link from "next/link";
import { Digital, type History } from "./digital";
import { apiGet } from "@/lib/server-api";
import { shortId } from "@/lib/display";
import { PageHeader } from "@/components/page-header";
import { EstimateActions } from "./estimate-actions";

const tenantId = process.env.DEV_TENANT_ID;

type Estimate = {
  id: string;
  status: string;
  customerId: string;
  totalCents: number;
  jobId: string | null;
};

export default async function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!tenantId) {
    return (
      <>
        <PageHeader title="Estimate" />
        <p className="alert alert--error">Set DEV_TENANT_ID</p>
      </>
    );
  }

  let estimate: Estimate | null = null;
  try {
    estimate = await apiGet<Estimate>(`/v1/tenants/${tenantId}/estimates/${id}`);
  } catch {
    estimate = null;
  }

  const history = estimate && process.env.SINKUR_VISIT_PREVIEW === "1"
    ? await apiGet<History>(`/v1/tenants/${tenantId}/estimates/${id}/digital`).catch(()=>null) : null;
  return (
    <>
      <Link href="/queue" className="back-link">
        ← Back to queue
      </Link>
      {estimate ? (
        <>
          <PageHeader title={`Estimate ${shortId(estimate.id)}`} />
          <p>
            Customer:{" "}
            <Link href={`/customers/${estimate.customerId}`} className="mono">
              {shortId(estimate.customerId)}
            </Link>
          </p>
          {history && (history.versions.length>0 || estimate.status==="draft") && <Digital id={id} data={history} base={process.env.API_URL ?? "http://127.0.0.1:3001"} />}
          {(!history?.versions.length || estimate.jobId) && <EstimateActions
            estimateId={estimate.id}
            status={estimate.status}
            totalCents={estimate.totalCents}
            jobId={estimate.jobId}
          />}
        </>
      ) : (
        <p className="alert alert--error">Estimate not found</p>
      )}
    </>
  );
}
