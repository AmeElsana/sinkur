export type StaffRole = "admin" | "dispatcher" | "technician";

export interface RequestAuth {
  tenantId: string;
  clerkUserId: string;
  role: StaffRole;
  /** Present for signed-in local accounts; absent for the development header (legacy role checks apply). */
  permissions?: string[];
  userId?: string;
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: RequestAuth;
  }
}