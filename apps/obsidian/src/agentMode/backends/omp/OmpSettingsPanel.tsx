import { EnvOverridesSetting } from "@/agentMode/backends/shared/EnvOverridesSetting";
import { useSettingsValue } from "@/settings/model";
import React from "react";
import { updateOmpFields } from "./descriptor";

export const OmpSettingsPanel: React.FC = () => {
  const settings = useSettingsValue();
  return (
    <EnvOverridesSetting
      backendDisplayName="omp"
      value={settings.agentMode?.backends?.omp?.envOverrides}
      onChange={(next) => updateOmpFields({ envOverrides: next })}
      hintExamples={["HTTPS_PROXY", "NO_PROXY"]}
    />
  );
};
