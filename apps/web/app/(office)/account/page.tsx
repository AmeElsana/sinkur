import { PageHeader } from "@/components/page-header";
import { ChangePassword } from "./change-password";
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const { first } = await searchParams;
  return (
    <>
      <PageHeader title="Your account" lead={first ? "Choose your own password before you continue. The temporary one stops working." : "Change your password. Other devices signed in to your account are signed out."} />
      <ChangePassword first={Boolean(first)} />
    </>
  );
}
