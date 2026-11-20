import { statSync, accessSync, constants } from "node:fs";
import { translateBackendState } from "@/agentMode/session/translateBackendState";
import type { CopilotSettings } from "@/settings/model";
import type {
  BackendConfigOption,
} from "@/agentMode/session/types";
import { OmpBackendDescriptor } from "./descriptor";

jest.mock("@/utils/desktopRuntime", () => ({
  requireNodeModule: () => ({
    statSync,
    accessSync,
    constants,
  }),
}));

jest.mock("@/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

function settingsWithOmp(omp: Record<string, unknown>): CopilotSettings {
  return {
    agentMode: { backends: { omp } },
  } as unknown as CopilotSettings;
}

const MODEL_OPTION: BackendConfigOption = {
  id: "model",
  type: "select",
  category: "model",
  name: "Model",
  currentValue: "anthropic/claude-sonnet-4-5",
  options: [
    { value: "anthropic/claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
    { value: "openai/gpt-5.2", name: "GPT-5.2" },
  ],
};

const THINKING_OPTION: BackendConfigOption = {
  id: "thinking",
  type: "select",
  category: "thought_level",
  name: "Thinking",
  currentValue: "auto",
  options: [
    { value: "off", name: "Off" },
    { value: "auto", name: "Auto" },
  ],
};

const MODE_OPTION: BackendConfigOption = {
  id: "mode",
  type: "select",
  category: "other",
  name: "Mode",
  currentValue: "default",
  options: [
    { value: "default", name: "Default" },
    { value: "plan", name: "Plan" },
  ],
};

describe("omp descriptor", () => {
  describe("wire codec", () => {
    it("treats the full provider/model wire id as identity and derives the provider", () => {
      const decoded = OmpBackendDescriptor.wire.decode("anthropic/claude-sonnet-4-5");
      expect(decoded.selection).toEqual({
        baseModelId: "anthropic/claude-sonnet-4-5",
        effort: null,
      });
      expect(decoded.provider).toBe("anthropic");
      expect(OmpBackendDescriptor.wire.decode("bare-model").provider).toBeNull();
      expect(OmpBackendDescriptor.wire.encode({ baseModelId: "openai/gpt-5.2", effort: null })).toBe(
        "openai/gpt-5.2"
      );
    });
  });

  describe("translateBackendState", () => {
    it("translates omp-shaped model/thinking/mode options", () => {
      const state = translateBackendState(
        { models: null, modes: null, configOptions: [MODEL_OPTION, THINKING_OPTION, MODE_OPTION] },
        OmpBackendDescriptor
      );
      expect(state.model?.current.baseModelId).toBe("anthropic/claude-sonnet-4-5");
      expect(state.model?.availableModels.map((m) => m.baseModelId)).toEqual([
        "anthropic/claude-sonnet-4-5",
        "openai/gpt-5.2",
      ]);
      expect(state.model?.availableModels[0].provider).toBe("anthropic");
      expect(state.model?.apply).toEqual({
        kind: "setConfigOption",
        configId: "model",
        effortConfigId: "thinking",
      });
      expect(state.mode?.current).toBe("default");
      expect(state.mode?.options.map((o) => o.value)).toEqual(["default", "plan"]);
    });

    it("keeps absent Plan absent when omp does not offer it", () => {
      const state = translateBackendState(
        {
          models: null,
          modes: null,
          configOptions: [
            MODEL_OPTION,
            {
              ...MODE_OPTION,
              options: [{ value: "default", name: "Default" }],
              currentValue: "default",
            },
          ],
        },
        OmpBackendDescriptor
      );
      expect(state.mode?.options.map((o) => o.value)).toEqual(["default"]);
      expect(state.mode?.apply.plan).toBeUndefined();
    });

    it("derives current-model efforts from the refreshed thinking catalog", () => {
      // ACP reports no dedicated model catalog; models come from the `model`
      // config option, efforts from the `thinking` (thought_level) option.
      // https://github.com/Brevilabs/obsidian-copilot-private/issues/551
      const refreshed: BackendConfigOption[] = [
        MODEL_OPTION,
        {
          ...THINKING_OPTION,
          currentValue: "off",
          options: [{ value: "off", name: "Off" }],
        },
      ];
      const state = translateBackendState(
        { models: null, modes: null, configOptions: refreshed },
        OmpBackendDescriptor
      );
      expect(state.model?.current).toEqual({
        baseModelId: "anthropic/claude-sonnet-4-5",
        effort: "off",
      });
      const entry = state.model?.availableModels.find(
        (m) => m.baseModelId === "anthropic/claude-sonnet-4-5"
      );
      expect(entry?.effortOptions.map((e) => e.value)).toEqual(["off"]);
    });
  });

  describe("getInstallState", () => {
    it("is absent without a configured path", () => {
      expect(OmpBackendDescriptor.getInstallState(settingsWithOmp({})).kind).toBe("absent");
    });

    it("never reports a directory as ready", () => {
      const state = OmpBackendDescriptor.getInstallState(settingsWithOmp({ binaryPath: __dirname }));
      expect(state.kind).not.toBe("ready");
    });

    it("reports a nonexistent path as absent, not error", () => {
      const state = OmpBackendDescriptor.getInstallState(
        settingsWithOmp({ binaryPath: "/nonexistent/omp-binary-xyz" })
      );
      expect(state.kind).toBe("absent");
    });
  });

  describe("getModeMapping", () => {
    it("maps Default and Plan onto the mode config option", () => {
      expect(OmpBackendDescriptor.getModeMapping?.(null, null)).toEqual({
        kind: "configOption",
        configId: "mode",
        canonical: { default: "default", plan: "plan" },
      });
    });
  });
});
