import { spawnSync } from "node:child_process";
import { hostname, platform } from "node:os";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import type { WrappedMachines } from "@t3tools/shared/wrappedMachines";

const read = (command: string, args: ReadonlyArray<string>) =>
  spawnSync(command, args, { encoding: "utf8" }).stdout?.trim() ?? "";

export interface Machine {
  readonly label: string;
  readonly kind: EnvironmentMachineKind;
}

export function thisMachine(): Machine {
  const isMac = platform() === "darwin";
  const label = (isMac && read("scutil", ["--get", "ComputerName"])) || hostname().replace(/\.local$/u, "");
  if (!isMac) return { label, kind: platform() === "linux" ? "linux" : "desktop" };
  const hasBattery = read("pmset", ["-g", "batt"]).includes("InternalBattery");
  return { label, kind: hasBattery ? "laptop" : "desktop" };
}

export function machinesOf(
  machine: Machine,
  spend: { readonly usd: number; readonly t3Usd: number; readonly isComplete: boolean },
): WrappedMachines | undefined {
  if (spend.usd < 1) return undefined;
  const totals = { ...spend, countsOtherTools: true };
  return { list: [{ id: "this-machine", ...machine, ...totals }], ...totals };
}
