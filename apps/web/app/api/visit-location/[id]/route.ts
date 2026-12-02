import { apiGet } from "@/lib/server-api";

type Property = { id: string; line1: string; city: string; state: string; postal: string };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return new Response(null, { status: 400 });
  }
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant) return new Response(null, { status: 503 });
  const root = `/v1/tenants/${tenant}`;
  try {
    const job = await apiGet<{ customerId: string; propertyId: string | null }>(`${root}/jobs/${id}`);
    if (!job.propertyId) return Response.json(null);
    const customer = await apiGet<{ properties: Property[] }>(`${root}/customers/${job.customerId}`);
    const site = customer.properties.find(property => property.id === job.propertyId);
    if (!site?.line1.trim() || !(site.postal.trim() || (site.city.trim() && site.state.trim()))) {
      return Response.json(null);
    }
    const query = new URLSearchParams({
      street: site.line1, city: site.city, state: site.state, zip: site.postal,
      format: "json", benchmark: "Public_AR_Current",
    });
    const response = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/address?${query}`, {
      next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return new Response(null, { status: 503 });
    const { result } = await response.json();
    const matches = result.addressMatches;
    if (!Array.isArray(matches)) return new Response(null, { status: 503 });
    if (matches.length !== 1) return Response.json(null);
    const { x, y } = matches[0].coordinates;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90) {
      return new Response(null, { status: 503 });
    }
    return Response.json({ lat: y, lng: x });
  } catch {
    return new Response(null, { status: 503 });
  }
}
