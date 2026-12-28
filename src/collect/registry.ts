import { existsSync, readFileSync } from "node:fs";

export interface ChildAgent {
  readonly session: string;
  readonly parent: string;
  readonly createdAt: number;
}

/** エージェントがほかのエージェントに立てた子の台帳。T3 Code の `app_owned` の仕事に当たる。 */
export interface AgentRegistry {
  readonly children: ReadonlyArray<ChildAgent>;
  readonly isChild: (session: string) => boolean;
}

export function makeRegistry(children: ReadonlyArray<ChildAgent>): AgentRegistry {
  const sessions = new Set(children.map(({ session }) => session));
  return { children, isChild: (session) => sessions.has(session) };
}

export function readSpecterRegistry(path: string): AgentRegistry {
  if (!existsSync(path)) return makeRegistry([]);
  const { agents } = JSON.parse(readFileSync(path, "utf8")) as {
    agents: Record<string, { sessionId?: string; parent?: string | null; createdAt?: string }>;
  };
  return makeRegistry(
    Object.values(agents).flatMap(({ sessionId, parent, createdAt }) => {
      const at = Date.parse(createdAt ?? "");
      return sessionId && parent && Number.isFinite(at) ? [{ session: sessionId, parent, createdAt: at }] : [];
    }),
  );
}
