import type { TerminalCancelled } from "alchemy/Interaction";

import { Effect } from "effect";

// A stack can only fail with ConfigError, and Alchemy reports this defect as a cancelled deploy:
// alchemy/src/Cli/commands/errors.ts
export const cancelDeploy = (cancelled: TerminalCancelled) => Effect.die(cancelled);
