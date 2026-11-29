import type { DeviceCommandDTO, ScreenCommand } from "@pulse/shared";

export type CommandResult = { status: "acked" | "failed"; result: Record<string, unknown> | null };
export type CommandHandler = (
  cmd: DeviceCommandDTO,
) => Promise<Record<string, unknown> | null | void>;

export interface CommandProcessorDeps {
  handlers: Partial<Record<ScreenCommand, CommandHandler>>;
  ack: (id: string, r: CommandResult) => Promise<void>;
  /** Persistent memory of handled ids (MMKV) so a restart doesn't replay e.g. "reload". */
  loadSeen: () => string[];
  saveSeen: (ids: string[]) => void;
  /** Commands that end the process run *after* their ack (e.g. reload_app). */
  ackBefore?: ScreenCommand[];
}

const MAX_SEEN = 100;

/**
 * Executes remote commands exactly once, whichever path delivers them first
 * (realtime push or heartbeat fallback), and always acknowledges — failures
 * are reported back to the CMS instead of being retried forever.
 */
export function createCommandProcessor(deps: CommandProcessorDeps) {
  const seen = new Set(deps.loadSeen());
  const inflight = new Set<string>();

  const remember = (id: string) => {
    seen.add(id);
    deps.saveSeen([...seen].slice(-MAX_SEEN));
  };

  return async function process(cmd: DeviceCommandDTO): Promise<"done" | "duplicate"> {
    if (seen.has(cmd.id) || inflight.has(cmd.id)) return "duplicate";
    inflight.add(cmd.id);
    try {
      const handler = deps.handlers[cmd.type];
      if (!handler) {
        remember(cmd.id);
        await deps.ack(cmd.id, {
          status: "failed",
          result: { error: `Unsupported command: ${cmd.type}` },
        });
        return "done";
      }
      if (deps.ackBefore?.includes(cmd.type)) {
        remember(cmd.id);
        await deps.ack(cmd.id, { status: "acked", result: null });
        await handler(cmd);
        return "done";
      }
      let outcome: CommandResult;
      try {
        outcome = { status: "acked", result: (await handler(cmd)) ?? null };
      } catch (err) {
        outcome = {
          status: "failed",
          result: { error: err instanceof Error ? err.message : String(err) },
        };
      }
      remember(cmd.id);
      await deps.ack(cmd.id, outcome).catch(() => undefined);
      return "done";
    } finally {
      inflight.delete(cmd.id);
    }
  };
}
