import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CmsShell } from "@/components/layout/cms-shell";
import { RealtimeBridge } from "@/components/realtime-bridge";
import { PROPERTY_COOKIE } from "@/lib/constants";
import { SessionProvider } from "@/lib/session-context";
import { getAuthContext } from "@/server/auth/current-user";
import { Property } from "@/server/db/models";
import { toPropertyDTO } from "@/server/dto";
import { propertyFilter } from "@/server/rbac/scope";

export const dynamic = "force-dynamic";

export default async function CmsLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");

  const properties = (
    await Property.find(propertyFilter(auth.user, "_id")).sort({ name: 1 }).lean()
  ).map(toPropertyDTO);
  const requested = (await cookies()).get(PROPERTY_COOKIE)?.value ?? null;
  const current = properties.find((p) => p.id === requested)?.id ?? properties[0]?.id ?? null;
  const { id, name, email, role, totpEnabled } = auth.user;

  return (
    <SessionProvider
      user={{ id, name, email, role, totpEnabled }}
      properties={properties}
      currentPropertyId={current}
    >
      <RealtimeBridge />
      <CmsShell>{children}</CmsShell>
    </SessionProvider>
  );
}
