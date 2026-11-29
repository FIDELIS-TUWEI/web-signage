import { createHash } from "node:crypto";
import type { DeviceCommandDTO } from "@pulse/shared";
import { createCommandProcessor } from "../src/device/commands";
import {
  createSequenceDetector,
  createTapCounter,
  MAINTENANCE_SEQUENCE,
} from "../src/device/gestures";
import { verifyPin } from "../src/device/pin";

const cmd = (id: string, type: DeviceCommandDTO["type"]): DeviceCommandDTO => ({
  id,
  type,
  payload: null,
  createdAt: "",
});

describe("command processor", () => {
  function setup(
    handlers: Parameters<typeof createCommandProcessor>[0]["handlers"],
    seen: string[] = [],
  ) {
    const acks: [string, unknown][] = [];
    let stored = seen;
    const run = createCommandProcessor({
      handlers,
      ack: async (id, r) => {
        acks.push([id, r]);
      },
      loadSeen: () => stored,
      saveSeen: (ids) => {
        stored = ids;
      },
      ackBefore: ["reload_app"],
    });
    return { run, acks, stored: () => stored };
  }

  it("runs each command once even if delivered twice (realtime + heartbeat)", async () => {
    const identify = jest.fn(async () => ({ shown: true }));
    const { run, acks } = setup({ identify });
    expect(await run(cmd("1", "identify"))).toBe("done");
    expect(await run(cmd("1", "identify"))).toBe("duplicate");
    expect(identify).toHaveBeenCalledTimes(1);
    expect(acks).toEqual([["1", { status: "acked", result: { shown: true } }]]);
  });

  it("remembers handled commands across restarts", async () => {
    const reload = jest.fn(async () => undefined);
    const { run } = setup({ reload_app: reload }, ["9"]);
    expect(await run(cmd("9", "reload_app"))).toBe("duplicate");
    expect(reload).not.toHaveBeenCalled();
  });

  it("acknowledges process-ending commands before running them", async () => {
    const order: string[] = [];
    const { run, acks } = setup({
      reload_app: async () => {
        order.push(`ran with ${acks.length} ack(s)`);
      },
    });
    await run(cmd("2", "reload_app"));
    expect(order).toEqual(["ran with 1 ack(s)"]);
  });

  it("reports failures and unsupported commands instead of retrying forever", async () => {
    const { run, acks } = setup({
      clear_cache: async () => {
        throw new Error("disk full");
      },
    });
    await run(cmd("3", "clear_cache"));
    await run(cmd("4", "check_app_update"));
    expect(acks).toEqual([
      ["3", { status: "failed", result: { error: "disk full" } }],
      ["4", { status: "failed", result: { error: "Unsupported command: check_app_update" } }],
    ]);
  });
});

describe("maintenance triggers", () => {
  it("detects the remote key sequence only within the time window", () => {
    let t = 0;
    const detect = createSequenceDetector(MAINTENANCE_SEQUENCE, 6000, () => t);
    const press = (keys: readonly string[]) => keys.map((k) => ((t += 300), detect(k))).at(-1);
    expect(press(MAINTENANCE_SEQUENCE)).toBe(true);
    expect(press(["up", "up", "down", "down", "left", "right", "left", "left"])).toBe(false);
    t += 10_000;
    detect("up");
    t += 7000; // too slow
    expect(press(MAINTENANCE_SEQUENCE.slice(1))).toBe(false);
  });

  it("needs 5 quick taps", () => {
    let t = 0;
    const tap = createTapCounter(5, 3000, () => t);
    expect([1, 2, 3, 4].map(() => ((t += 400), tap()))).toEqual([false, false, false, false]);
    t += 400;
    expect(tap()).toBe(true);
    t += 5000;
    expect(tap()).toBe(false);
  });
});

describe("verifyPin", () => {
  const sha = async (s: string) => createHash("sha256").update(s).digest("hex");
  const stored = `v1$salt123$${createHash("sha256").update("salt123:4321").digest("hex")}`;

  it("accepts the right PIN offline and rejects everything else", async () => {
    expect(await verifyPin("4321", stored, sha)).toBe(true);
    expect(await verifyPin("1234", stored, sha)).toBe(false);
    expect(await verifyPin("4321", null, sha)).toBe(false);
    expect(await verifyPin("43a1", stored, sha)).toBe(false);
    expect(await verifyPin("4321", "v2$x$y", sha)).toBe(false);
  });
});
