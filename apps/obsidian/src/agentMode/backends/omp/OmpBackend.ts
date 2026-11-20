import type { App } from "obsidian";
import { getSettings } from "@/settings/model";
import { AcpBackend, AcpSpawnDescriptor } from "@/agentMode/acp/types";
import { buildSimpleSpawnDescriptor } from "@/agentMode/backends/shared/simpleBinaryBackend";
import { buildAgentSystemPrompt } from "@/agentMode/backends/shared/agentSystemPrompt";
import { pythonUtf8Env } from "@/agentMode/backends/shared/pythonUtf8Env";
import {
  buildBuiltinSkillEnv,
  sanitizeBuiltinSkillEnvOverrides,
} from "@/agentMode/backends/shared/builtinSkillEnv";

export class OmpBackend implements AcpBackend {
  readonly id = "omp" as const;
  readonly displayName = "omp";

  constructor(
    private readonly app: App,
    private readonly clientVersion = ""
  ) {}

  async buildSpawnDescriptor(ctx: { vaultBasePath: string }): Promise<AcpSpawnDescriptor> {
    const settings = getSettings();
    const omp = settings.agentMode?.backends?.omp;
    // The wrapper's sandbox derives from the process cwd: spawn in the vault;
    // the session cwd alone is not enough.
    // https://github.com/Brevilabs/obsidian-copilot-private/issues/551
    const descriptor = buildSimpleSpawnDescriptor(
      omp?.binaryPath,
      "omp isn't set up. Install or detect it in Settings → Copilot → Basic → Agents.",
      sanitizeBuiltinSkillEnvOverrides(omp?.envOverrides),
      {
        ...pythonUtf8Env(),
        ...(await buildBuiltinSkillEnv(this.clientVersion)),
      }
    );
    descriptor.cwd = ctx.vaultBasePath;
    descriptor.args = [
      "acp",
      "--approval-mode",
      "always-ask",
      "--append-system-prompt",
      // One argv element: omp appends this after its discovered APPEND_SYSTEM
      // source for this process only; no files are written.
      // https://github.com/Brevilabs/obsidian-copilot-private/issues/551
      buildAgentSystemPrompt("omp", this.app),
    ];
    return descriptor;
  }
}
