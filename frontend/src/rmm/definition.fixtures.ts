import type { ActionBlockList } from "./types";

/** A block list for tests, shaped like GET catalog/blocks. */
export const LIST: ActionBlockList = {
  blocks: [
    { name: "service.query", capability: "service", args: [{ name: "name", kind: "string", required: true }], produces_snapshot: true },
    { name: "service.stop", capability: "service", args: [{ name: "name", kind: "string", required: true }, { name: "timeout_s", kind: "int", required: true }], produces_snapshot: false },
    { name: "files.restore", capability: "files.write", args: [], produces_snapshot: false },
  ],
  capabilities: [
    { name: "files.write", block_capabilities: ["files.write"], enabled: false },
    { name: "service", block_capabilities: ["files.write", "service"], enabled: true },
  ],
  limits: { max_steps: 3, max_retries: 3, max_timeout_s: 900, max_params: 2, default_max_len: 256, max_string_len: 4096 },
};

/** The same from an RMM that knows platforms. */
export const PLATFORM_LIST: ActionBlockList = {
  ...LIST,
  platforms: ["windows", "linux", "macos"],
  limits: { ...LIST.limits, lowest_min_agent_version: "0.2.0" },
};

/** The same from an RMM that runs scripts. */
export const SCRIPT_LIST: ActionBlockList = {
  ...PLATFORM_LIST,
  blocks: [
    ...LIST.blocks,
    { name: "script.run", capability: "script", args: [{ name: "script", kind: "string", required: true, literal_only: true }, { name: "timeout_s", kind: "int", required: true, literal_only: false }], produces_snapshot: false },
  ],
  capabilities: [...LIST.capabilities, { name: "script", block_capabilities: ["files.write", "script", "service"], enabled: true }],
  limits: { ...PLATFORM_LIST.limits, script_first_line: "$ErrorActionPreference = 'Stop'", max_script_bytes: 100, script_min_agent_version: "0.3.0" },
};
