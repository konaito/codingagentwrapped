export type CursorPromptKind = "human" | "command" | "notification" | "subagent";

const SUBAGENT_BRIEF =
  /^(?:You are (?:a Senior Code Reviewer|reviewing one task|implementing Task|fixing )|Re-review the fix commit)/u;

export const isCursorSubagentBrief = (firstQuery: string) => SUBAGENT_BRIEF.test(firstQuery);

export function classifyCursorQuery(query: string, isSubagent: boolean): CursorPromptKind {
  if (query.startsWith("Briefly inform the user about the task result")) return "notification";
  if (isSubagent) return "subagent";
  if (query.startsWith("/") || query.includes("Implement the plan as specified, it is attached")) return "command";
  return "human";
}
