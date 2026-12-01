export type StaffRole = "admin" | "dispatcher" | "technician";

export interface RequestAuth {
  tenantId: string;
  clerkUserId: string;
  role: StaffRole;
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: RequestAuth;
  }
}