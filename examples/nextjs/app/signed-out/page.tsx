import { redirect } from "next/navigation";
import { SignInPanel } from "../../components/SignInPanel";
import { getSession } from "../../lib/session";

export const dynamic = "force-dynamic";

export default async function SignedOut({ searchParams }: { searchParams: Promise<{ login_error?: string | string[] }> }) {
  const { login_error } = await searchParams;
  if (await getSession()) redirect("/");
  return <SignInPanel title="You're signed out" loginError={Array.isArray(login_error) ? login_error[0] : login_error} />;
}
