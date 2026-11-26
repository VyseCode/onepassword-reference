import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { UnlockForm } from "@/components/UnlockForm";

export default async function UnlockPage() {
  if (!(await getSession())) redirect("/login");
  return (
    <main className="flex min-h-screen flex-col bg-canvas">
      <UnlockForm />
    </main>
  );
}
