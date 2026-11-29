"use client";

import { canManageRole, type OneTimeLinkDTO, ROLE_LABELS, type UserDTO } from "@signage/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { MoreHorizontal, Plus, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";
import { LinkDialog } from "./link-dialog";
import { UserFormDialog } from "./user-form-dialog";

function StatusBadge({ u }: { u: UserDTO }) {
  if (u.lockedUntil) return <Badge variant="warning">Locked</Badge>;
  if (u.status === "active") return <Badge variant="success">Active</Badge>;
  if (u.status === "invited") return <Badge variant="secondary">Invited</Badge>;
  return <Badge variant="outline">Disabled</Badge>;
}

type Confirm = {
  title: string;
  description: string;
  label: string;
  run(): Promise<unknown>;
} | null;

export function UsersPage() {
  const { user: me, properties, can } = useSession();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserDTO | null>(null);
  const [link, setLink] = useState<{
    link: OneTimeLinkDTO;
    who: string;
    kind: "invite" | "reset";
  } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const users = useQuery({
    queryKey: ["users"],
    queryFn: () => api.get<{ items: UserDTO[] }>("/api/users"),
  });
  const propertyName = useMemo(() => new Map(properties.map((p) => [p.id, p.name])), [properties]);

  const filtered = useMemo(() => {
    const items = users.data?.items ?? [];
    const term = q.trim().toLowerCase();
    return term
      ? items.filter((u) => u.name.toLowerCase().includes(term) || u.email.includes(term))
      : items;
  }, [users.data, q]);

  const action = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["users"] }),
  });

  const issueLink = (u: UserDTO, kind: "invite" | "reset") =>
    action.mutate(async () => {
      const l = await api.post<OneTimeLinkDTO>(
        `/api/users/${u.id}/${kind === "invite" ? "invite-link" : "reset-link"}`,
      );
      setLink({ link: l, who: u.email, kind });
    });

  const canManage = can("user:manage");

  return (
    <>
      <PageHeader
        title="Users"
        description="People who can sign in to the CMS. Invites and password resets are shared as one-time links."
        actions={
          canManage && (
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Invite user
            </Button>
          )
        }
      />
      <Input
        placeholder="Search by name or email"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="mb-4 max-w-sm"
        aria-label="Search users"
      />

      {users.isError ? (
        <ErrorState error={users.error} onRetry={() => void users.refetch()} />
      ) : users.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={q ? "No matching users" : "No users yet"}
          description={q ? undefined : "Invite your team to get started."}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="hidden md:table-cell">Properties</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Last sign-in</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((u) => {
                const manageable = canManage && u.id !== me.id && canManageRole(me.role, u.role);
                return (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="font-medium">
                        {u.name}{" "}
                        {u.id === me.id && (
                          <span className="text-xs text-muted-foreground">(you)</span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {ROLE_LABELS[u.role]}
                      {u.totpEnabled && (
                        <ShieldCheck
                          className="ml-1 inline h-3.5 w-3.5 text-success"
                          aria-label="2FA on"
                        />
                      )}
                    </TableCell>
                    <TableCell className="hidden text-sm md:table-cell">
                      {u.role === "super_admin"
                        ? "All"
                        : u.propertyIds.map((p) => propertyName.get(p) ?? "Other").join(", ")}
                    </TableCell>
                    <TableCell>
                      <StatusBadge u={u} />
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {u.lastLoginAt
                        ? formatDistanceToNow(new Date(u.lastLoginAt), { addSuffix: true })
                        : "Never"}
                    </TableCell>
                    <TableCell>
                      {manageable && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Actions for ${u.name}`}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => {
                                setEditing(u);
                                setFormOpen(true);
                              }}
                            >
                              Edit
                            </DropdownMenuItem>
                            {u.status === "invited" && (
                              <DropdownMenuItem onSelect={() => issueLink(u, "invite")}>
                                New invite link
                              </DropdownMenuItem>
                            )}
                            {u.status === "active" && (
                              <DropdownMenuItem onSelect={() => issueLink(u, "reset")}>
                                Password reset link
                              </DropdownMenuItem>
                            )}
                            {u.lockedUntil && (
                              <DropdownMenuItem
                                onSelect={() =>
                                  action.mutate(() =>
                                    api
                                      .patch(`/api/users/${u.id}`, { status: "active" })
                                      .then(() => toast.success("Unlocked")),
                                  )
                                }
                              >
                                Unlock
                              </DropdownMenuItem>
                            )}
                            {u.totpEnabled && (
                              <DropdownMenuItem
                                onSelect={() =>
                                  action.mutate(() =>
                                    api
                                      .del(`/api/users/${u.id}/totp`)
                                      .then(() => toast.success("Two-factor turned off")),
                                  )
                                }
                              >
                                Turn off 2FA
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onSelect={() =>
                                action.mutate(() =>
                                  api
                                    .del(`/api/users/${u.id}/sessions`)
                                    .then(() => toast.success("Signed out everywhere")),
                                )
                              }
                            >
                              Sign out everywhere
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {u.status === "disabled" ? (
                              <DropdownMenuItem
                                onSelect={() =>
                                  action.mutate(() =>
                                    api
                                      .patch(`/api/users/${u.id}`, { status: "active" })
                                      .then(() => toast.success("Re-enabled")),
                                  )
                                }
                              >
                                Re-enable
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                onSelect={() =>
                                  setConfirm({
                                    title: `Disable ${u.name}?`,
                                    description:
                                      "They will be signed out immediately and won't be able to sign in.",
                                    label: "Disable",
                                    run: () =>
                                      api.patch(`/api/users/${u.id}`, { status: "disabled" }),
                                  })
                                }
                              >
                                Disable
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              className="text-destructive"
                              onSelect={() =>
                                setConfirm({
                                  title: `Erase ${u.name}'s personal data?`,
                                  description:
                                    "Their name and email are permanently removed (Data Protection Act right to erasure). Audit entries remain but show 'Erased user'. This cannot be undone.",
                                  label: "Erase",
                                  run: () => api.del(`/api/users/${u.id}`),
                                })
                              }
                            >
                              Erase personal data
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <UserFormDialog
        open={formOpen}
        user={editing}
        onOpenChange={setFormOpen}
        onInvited={(l, who) => setLink({ link: l, who, kind: "invite" })}
      />
      <LinkDialog
        link={link?.link ?? null}
        kind={link?.kind ?? "invite"}
        who={link?.who ?? ""}
        onClose={() => setLink(null)}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={confirm?.description ?? ""}
        confirmLabel={confirm?.label}
        isLoading={action.isPending}
        onConfirm={async () => {
          if (!confirm) return;
          await action.mutateAsync(confirm.run);
          toast.success("Done");
          setConfirm(null);
        }}
      />
    </>
  );
}
