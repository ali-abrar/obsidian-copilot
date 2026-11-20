import { prefetchConfigEfforts } from "@/agentMode/backends/shared/prefetchConfigEfforts";
import { resolveEffort } from "@/lib/model-effort";
import { requireNodeModule } from "@/utils/desktopRuntime";
import {
  subscribeToSettingsChange,
  updateAgentModeBackendFields,
  type OmpBackendSettings,
  type CopilotSettings,
} from "@/settings/model";
import { Terminal } from "lucide-react";
import { OmpBackend } from "./OmpBackend";
import { OmpInstallModal } from "./OmpInstallModal";
import { OmpSettingsPanel } from "./OmpSettingsPanel";
import { agentOriginEnabledModelEntries } from "@/agentMode/backends/shared/agentEnabledModels";
import { simpleBinaryBackendProcess } from "@/agentMode/backends/shared/simpleBinaryBackend";
import type {
  EnabledModelEntry,
  ModelSelection,
  ModelWireCodec,
} from "@/agentMode/session/types";
import type { BackendDescriptor, BackendProcess, InstallState } from "@/agentMode/session/types";

export function updateOmpFields(partial: Partial<OmpBackendSettings>): void {
  updateAgentModeBackendFields("omp", partial);
}

// omp models arrive as `provider/model` wire ids; the id itself is the identity.
// Reasoning effort travels in a separate config option, never in the id.
// https://github.com/Brevilabs/obsidian-copilot-private/issues/551
const ompWire: ModelWireCodec = {
  encode: (selection: ModelSelection) => selection.baseModelId,
  decode: (wireId: string) => {
    const slash = wireId.indexOf("/");
    return {
      selection: { baseModelId: wireId, effort: null },
      provider: slash > 0 ? wireId.slice(0, slash) : null,
    };
  },
};

export const OmpBackendDescriptor: BackendDescriptor = {
  id: "omp",
  displayName: "omp",
  Icon: Terminal,
  selfHostable: false,
  routesCopilotModels: false,
  setupDescription: "Uses your installed omp and its configured models and credentials.",
  skillsProjectDir: ".omp/skills",
  crossDiscoveredAgents: [],
  restartOnManagedSkillsChange: true,
  restartOnProviderConfigChange: false,
  restartOnSystemPromptChange: true,
  summarizesSessionTitle: false,
  wire: ompWire,
  showModelDescriptions: true,

  getEnabledModelEntries(settings: CopilotSettings): EnabledModelEntry[] {
    return [
      ...agentOriginEnabledModelEntries(settings, "omp", (wireId) => ompWire.decode(wireId)),
    ];
  },

  getInstallState(settings: CopilotSettings): InstallState {
    const configuredPath = settings.agentMode?.backends?.omp?.binaryPath;
    if (!configuredPath) return { kind: "absent" };
    try {
      const fs = requireNodeModule<typeof import("node:fs")>("fs");
      const stat = fs.statSync(configuredPath);
      if (!stat.isFile()) {
        return { kind: "error", message: "Configured omp path is not a file." };
      }
      fs.accessSync(configuredPath, fs.constants.X_OK);
      return { kind: "ready", source: "custom" };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return { kind: "absent" };
      }
      return {
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      };
    }
  },

  getResolvedBinaryPath(settings: CopilotSettings): string | null {
    return settings.agentMode?.backends?.omp?.binaryPath ?? null;
  },

  subscribeInstallState(cb: () => void): () => void {
    return subscribeToSettingsChange((prev, next) => {
      if (
        prev.agentMode?.backends?.omp?.binaryPath !== next.agentMode?.backends?.omp?.binaryPath
      ) {
        cb();
      }
    });
  },

  openInstallUI(app): void {
    new OmpInstallModal(app).open();
  },

  async applySelection(session, selection: ModelSelection): Promise<void> {
    const currentBase = session.getState()?.model?.current.baseModelId;
    if (currentBase !== selection.baseModelId) {
      await session.applyModelWireId(selection.baseModelId);
    }
    const model = session.getState()?.model;
    const apply = model?.apply;
    const effort = resolveEffort(
      selection.effort,
      model?.availableModels.find((entry) => entry.baseModelId === selection.baseModelId)
        ?.effortOptions
    );
    if (apply?.kind === "setConfigOption" && apply.effortConfigId && effort !== null) {
      await session.setConfigOption(apply.effortConfigId, effort);
    }
  },

  prefetchEffortCatalog: prefetchConfigEfforts,

  createBackendProcess(args): BackendProcess {
    return simpleBinaryBackendProcess(args, new OmpBackend(args.app, args.clientVersion));
  },

  SettingsPanel: OmpSettingsPanel,

  getModeMapping() {
    return {
      kind: "configOption",
      configId: "mode",
      canonical: { default: "default", plan: "plan" },
    };
  },
};
