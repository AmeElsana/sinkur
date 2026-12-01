import { verifyToken } from "@clerk/backend";

export async function resolveClerkUserId(
  authorizationHeader: string | undefined,
): Promise<string | null> {
  const secret = process.env.CLERK_SECRET_KEY?.trim();
  if (!secret || !authorizationHeader?.startsWith("Bearer ")) {
    return null;
  }
  const token = authorizationHeader.slice("Bearer ".length);
  try {
    const payload = await verifyToken(token, { secretKey: secret });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}