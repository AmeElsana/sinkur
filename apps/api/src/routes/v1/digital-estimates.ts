import { randomBytes, randomInt } from "node:crypto";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Db } from "@sinkur/db";
import { digest, enabled } from "./invitations.js";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { quotePage } from "./quote-page.js";
type Body = Record<string, unknown>;
type Line = {
    description: string;
    category: string;
    cents: number;
    optional: boolean;
};
type Offer = {
    site: Record<string, string>;
    lines: Line[];
    terms: string;
    exclusions: string;
    assets: string;
    deadline: string;
};
type Version = {
    version: number;
    revision: number;
    state: string;
    offer: Offer;
    elapsed: boolean;
};
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v.length <= 2000 && !v.includes("\0");
function prepare(b: Body, site: Offer["site"]): Offer | null {
    if (!text(b.terms) || !text(b.exclusions) || !text(b.assets) || !text(b.deadline) || !Number.isFinite(Date.parse(b.deadline)) ||
        !Array.isArray(b.lines) || b.lines.length > 50)
        return null;
    const lines: Line[] = [];
    for (const line of b.lines) {
        if (!line || !text(line.description) || !["labor", "materials"].includes(line.category) || typeof line.optional !== "boolean" ||
            !Number.isSafeInteger(line.cents) || line.cents <= 0)
            return null;
        const { description, category, cents, optional } = line;
        lines.push({ description, category, cents, optional });
    }
    if (!lines.some(l => !l.optional) || lines.reduce((s, l) => s + l.cents, 0) > 2147483647)
        return null;
    return { site, lines, terms: b.terms, assets: b.assets, exclusions: b.exclusions, deadline: new Date(b.deadline).toISOString() };
}
export function registerDigital(app: FastifyInstance, db: Db) {
    const root = "/v1/tenants/:tenantId/estimates/:estimateId/digital";
    app.get("/quote", async (req, reply) => {
        if (!enabled(req))
            return reply.code(404).send();
        return reply.headers({ "cache-control": "no-store", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" }).type("text/html").send(quotePage);
    });
    let minute = 0, hits = 0;
    for (const action of ["history", "save", "discard", "issue", "rotate", "revoke", "withdraw", "review", "question", "decide"]) {
        const customer = ["review", "question", "decide"].includes(action);
        app.route<{
            Params: {
                tenantId: string;
                estimateId: string;
            };
            Body: Body;
        }>({
            method: action === "history" ? "GET" : "POST", url: customer ? "/quote/" + action : root + (action === "history" ? "" : "/" + action), bodyLimit: 65536,
            async handler(req, reply) {
                reply.header("Cache-Control", "no-store");
                const unavailable = { error: "unavailable" };
                if (!enabled(req))
                    return reply.code(404).send(unavailable);
                const b = req.body ?? {}, auth = req.auth;
                let { tenantId, estimateId } = req.params;
                const actor = customer ? "recipient" : auth?.clerkUserId;
                if (!actor)
                    return reply.code(401).send(unavailable);
                let key = "", pinHash = "";
                if (customer) {
                    const now = Math.floor(Date.now() / 60000);
                    if (now !== minute) {
                        minute = now;
                        hits = 0;
                    }
                    if (++hits > 120)
                        return reply.code(429).send(unavailable);
                    if (!text(b.secret) || !text(b.pin))
                        return reply.code(404).send(unavailable);
                    key = digest(b.secret);
                    pinHash = digest(b.secret + ":" + b.pin);
                    const [match] = await db.execute<{
                        tenant_id: string;
                        estimate_id: string;
                    }>(sql `select tenant_id,estimate_id from digital_access where digest=${key}`);
                    if (!match)
                        return reply.code(404).send(unavailable);
                    tenantId = match.tenant_id;
                    estimateId = match.estimate_id;
                }
                else if (!auth?.userId || auth.tenantId !== tenantId || !requireDispatcher(auth) || !["admin", "dispatcher"].includes(auth.role)) {
                    if (auth)
                        await db.execute(sql `insert into digital_events(tenant_id,actor,action,denied) values(${auth.tenantId},${actor},${action},true)`);
                    return reply.code(403).send(unavailable);
                }
                const scope = sql `tenant_id=${tenantId} and estimate_id=${estimateId}`;
                const parent = sql `tenant_id=${tenantId} and id=${estimateId}`;
                const result = await db.transaction(async (tx) => {
                    const [e] = await tx.execute<{
                        customer_id: string;
                        property_id: string;
                        status: string;
                    }>(sql `select * from estimates where ${parent} for update`);
                    if (!e)
                        return null;
                    const [location] = await tx.execute<{
                        site: Offer["site"];
                    }>(sql `select jsonb_build_object('business',coalesce(bp.business_name,t.name),'recipient',c.name,'contact',c.email,
 'customer',c.id,'property',p.id,'address',concat_ws(', ',p.line1,p.city,p.state,p.postal),'unit',p.unit) site
 from customers c join properties p on p.customer_id=c.id and p.tenant_id=c.tenant_id
 join tenants t on t.id=c.tenant_id left join business_profiles bp on bp.tenant_id=t.id
 where c.id=${e.customer_id} and c.tenant_id=${tenantId} and p.id=${e.property_id} for share of c,p`);
                    const versions = await tx.execute<Version>(sql `select version,revision,state,offer,deadline<=clock_timestamp() elapsed from digital_terms where ${scope} order by version desc`);
                    const draft = versions.find(v => v.state === "draft");
                    let sent = versions.find(v => v.state === "sent");
                    async function event(v: Version, state: string, actionName: string, details: Body = {}, jobId?: string) {
                        const payload = { estimateId, propertyId: e!.property_id, version: v.version, revision: v.revision, prior: v.state, state, jobId, ...details };
                        const subject = actionName === "expired" ? "system" : actor!;
                        await tx.execute(sql `insert into digital_events(tenant_id,estimate_id,version,actor,action,evidence,effective_at)
 values(${tenantId},${estimateId},${v.version},${subject},${actionName},${JSON.stringify({ ...payload, channel: subject === "system" ? "system" : customer ? "quote" : "office" })}::jsonb,
 coalesce(${actionName === "expired" ? v.offer.deadline : null}::timestamptz,clock_timestamp()))`);
                        const timeline = { tenantId, eventType: "estimate_" + actionName, actorSubject: subject, payload };
                        await recordTimeline(tx, { ...timeline, aggregateType: "customer", aggregateId: e!.customer_id });
                        if (jobId)
                            await recordTimeline(tx, { ...timeline, aggregateType: "job", aggregateId: jobId });
                        if (state !== v.state) {
                            await tx.execute(sql `update digital_terms set state=${state} where ${scope} and version=${v.version}`);
                            v.state = state;
                        }
                    }
                    if (sent?.elapsed) {
                        await event(sent, "expired", "expired");
                        await tx.execute(sql `update estimates set status='expired' where ${parent}`);
                        sent = undefined;
                    }
                    if (action === "history")
                        return { site: location?.site, versions, events: await tx.execute(sql `select actor,action,evidence,effective_at,recorded_at from digital_events where ${scope} order by id desc`) };
                    if (customer) {
                        const [access] = await tx.execute<{
                            version: number;
                            pin_hash: string;
                        }>(sql `select version,pin_hash from digital_access where ${scope} and digest=${key} and not revoked and expires_at>clock_timestamp()`);
                        if (!access)
                            return null;
                        if (access.pin_hash !== pinHash) {
                            await tx.execute(sql `update digital_access set attempts=attempts+1,revoked=attempts>=4 where digest=${key}`);
                            return null;
                        }
                        const v = versions.find(x => x.version === access.version);
                        if (!v || !location || JSON.stringify(v.offer.site) !== JSON.stringify(location.site))
                            return null;
                        if (action === "review")
                            return v === sent ? { version: v.version, offer: v.offer } : null;
                        if (b.version !== v.version)
                            return null;
                        if (action === "question") {
                            if (v !== sent || !text(b.question))
                                return null;
                            await event(v, "sent", "question", { question: b.question });
                            return { status: "sent" };
                        }
                        const selected = b.selected;
                        if (!text(b.signer) || !Array.isArray(selected) || new Set(selected).size !== selected.length ||
                            selected.some(i => !Number.isInteger(i) || !v.offer.lines[i]?.optional) ||
                            (b.decision !== "approved" && b.decision !== "declined") || b.consent !== (b.decision === "approved"))
                            return null;
                        const lines = v.offer.lines.filter((l, i) => !l.optional || selected.includes(i));
                        const cents = lines.reduce((s, l) => s + l.cents, 0);
                        if (b.totalCents !== cents)
                            return null;
                        const decision = { signer: b.signer, consent: b.consent, decision: b.decision, selected: [...selected].sort(), totalCents: cents };
                        const receipt = { status: b.decision, version: v.version, totalCents: cents };
                        if (v !== sent) {
                            const [same] = await tx.execute(sql `select 1 from digital_events where ${scope} and version=${v.version} and action=${b.decision} and evidence->'decision'=${JSON.stringify(decision)}::jsonb`);
                            return same ? receipt : null;
                        }
                        let jobId: string | undefined;
                        if (b.decision === "approved") {
                            const [job] = await tx.execute<{
                                id: string;
                            }>(sql `insert into jobs(tenant_id,customer_id,property_id,type,status,legacy_description)
 values(${tenantId},${e.customer_id},${e.property_id},'from_estimate','unscheduled',${lines.map(l => l.description).join("\n")}) returning id`);
                            jobId = job!.id;
                            for (const line of lines)
                                await tx.execute(sql `insert into job_scope_lines(tenant_id,job_id,description,kind) values(${tenantId},${jobId},${line.description},'authorized')`);
                            if (draft)
                                await event(draft, "withdrawn", "withdrawn");
                            await tx.execute(sql `insert into estimate_versions(tenant_id,estimate_id,version,total_cents) select ${tenantId},${estimateId},max(version)+1,${cents} from estimate_versions where ${scope}`);
                        }
                        await tx.execute(sql `update estimates set status=${b.decision},linked_job_id=${jobId ?? null} where ${parent}`);
                        await event(v, b.decision, b.decision, { decision, declinedExtras: v.offer.lines.flatMap((l, i) => l.optional && !selected.includes(i) ? [i] : []) }, jobId);
                        return receipt;
                    }
                    if (e.status === "approved" || (!versions.length && e.status !== "draft"))
                        return null;
                    if (action === "save") {
                        if (b.version !== (versions[0]?.version ?? 0) || b.revision !== (draft?.revision ?? 0) || !location)
                            return null;
                        const offer = prepare(b, location.site);
                        if (!offer)
                            return null;
                        const version = draft?.version ?? versions.length + 1;
                        const revision = (draft?.revision ?? 0) + 1;
                        await tx.execute(sql `insert into digital_terms(tenant_id,estimate_id,version,revision,predecessor,state,offer,deadline)
 values(${tenantId},${estimateId},${version},${revision},${version - 1 || null},'draft',${JSON.stringify(offer)}::jsonb,${offer.deadline})
 on conflict(tenant_id,estimate_id,version) do update set revision=excluded.revision,offer=excluded.offer,deadline=excluded.deadline`);
                        await event({ version, revision, state: draft ? "draft" : "new", offer, elapsed: false }, "draft", "save", { offer });
                        return { version, revision };
                    }
                    const v = ["issue", "discard"].includes(action) ? draft : sent;
                    if (!v || v.version !== b.version || v.revision !== b.revision)
                        return null;
                    if (action === "discard") {
                        await event(v, "withdrawn", "discard");
                        return { status: "discarded" };
                    }
                    if (action === "withdraw") {
                        await event(v, "withdrawn", "withdraw");
                        await tx.execute(sql `update estimates set status='withdrawn' where ${parent}`);
                        return { status: "withdrawn" };
                    }
                    if (action !== "revoke" && (v.elapsed || b.verified !== true || !text(v.offer.site.contact) || JSON.stringify(location?.site) !== JSON.stringify(v.offer.site)))
                        return null;
                    await tx.execute(sql `update digital_access set revoked=true where ${scope} and version=${v.version}`);
                    if (action === "revoke") {
                        await event(v, "sent", "revoke");
                        return { status: "revoked" };
                    }
                    if (action === "issue") {
                        if (sent)
                            await event(sent, "superseded", "superseded");
                        await tx.execute(sql `update estimates set status='sent',sent_at=clock_timestamp() where ${parent}`);
                    }
                    const secret = randomBytes(32).toString("base64url"), pin = String(randomInt(100000, 1000000));
                    await tx.execute(sql `insert into digital_access(tenant_id,estimate_id,version,digest,pin_hash,expires_at)
 values(${tenantId},${estimateId},${v.version},${digest(secret)},${digest(secret + ":" + pin)},least(clock_timestamp()+interval '24 hours',${v.offer.deadline}::timestamptz))`);
                    await event(v, "sent", action, { callbackVerified: true });
                    return { secret, pin };
                });
                if (!result)
                    return reply.code(customer ? 404 : 409).send(unavailable);
                return result;
            }
        });
    }
}
