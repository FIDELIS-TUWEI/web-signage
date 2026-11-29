"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  assignableRoles,
  inviteUserSchema,
  type OneTimeLinkDTO,
  ROLE_LABELS,
  type Role,
  type UserDTO,
} from "@signage/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";

type FormIn = z.input<typeof inviteUserSchema>;
type FormOut = z.output<typeof inviteUserSchema>;

/** Invite (no `user`) or edit (with `user`). Only roles/properties the actor may grant are offered. */
export function UserFormDialog({
  open,
  user,
  onOpenChange,
  onInvited,
}: {
  open: boolean;
  user?: UserDTO | null;
  onOpenChange(open: boolean): void;
  onInvited?(link: OneTimeLinkDTO, who: string): void;
}) {
  const { user: me, properties } = useSession();
  const qc = useQueryClient();
  const editing = Boolean(user);
  const roles = assignableRoles(me.role);

  const form = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(inviteUserSchema),
    defaultValues: {
      name: "",
      email: "",
      role: "content_editor",
      propertyIds: properties.length === 1 ? [properties[0]!.id] : [],
    },
  });

  useEffect(() => {
    if (!open) return;
    form.reset(
      user
        ? {
            name: user.name,
            email: user.email,
            role: user.role,
            propertyIds: user.propertyIds.filter((p) => properties.some((x) => x.id === p)),
          }
        : {
            name: "",
            email: "",
            role: roles.includes("content_editor") ? "content_editor" : roles[0],
            propertyIds: properties.length === 1 ? [properties[0]!.id] : [],
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user]);

  const save = useMutation({
    mutationFn: async (v: FormOut) => {
      if (user) {
        return {
          updated: await api.patch<UserDTO>(`/api/users/${user.id}`, {
            name: v.name,
            role: v.role,
            propertyIds: v.propertyIds,
          }),
        };
      }
      return { invited: await api.post<{ user: UserDTO; link: OneTimeLinkDTO }>("/api/users", v) };
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      onOpenChange(false);
      if (res.invited) onInvited?.(res.invited.link, res.invited.user.email);
      else toast.success("User updated");
    },
  });

  const role = form.watch("role") as Role;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit user" : "Invite user"}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => save.mutate(v))}
            className="space-y-4"
            noValidate
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Work email</FormLabel>
                  <FormControl>
                    <Input type="email" autoComplete="off" disabled={editing} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Role</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {roles.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            {role !== "super_admin" && (
              <FormField
                control={form.control}
                name="propertyIds"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Properties</FormLabel>
                    <div className="space-y-2 rounded-md border p-3">
                      {properties.map((p) => {
                        const checked = (field.value ?? []).includes(p.id);
                        return (
                          <label key={p.id} className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(c) =>
                                field.onChange(
                                  c
                                    ? [...(field.value ?? []), p.id]
                                    : (field.value ?? []).filter((x) => x !== p.id),
                                )
                              }
                            />
                            {p.name}
                          </label>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? "Save" : "Create invite link"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
