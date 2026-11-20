import { ConfigDialogShell, ConfigSection } from "@/agentMode/backends/shared/ui/ConfigDialogShell";
import { BinaryPathSetting } from "@/agentMode/backends/shared/BinaryPathSetting";
import { FullBleedReactModal } from "@/components/modals/ReactModal";
import { useSettingsValue } from "@/settings/model";
import { validateExecutableFile } from "@/utils/detectBinary";
import { App, Notice } from "obsidian";
import React from "react";
import { OmpBackendDescriptor, updateOmpFields } from "./descriptor";

const OmpConfigContainer: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const settings = useSettingsValue();
  const omp = settings.agentMode?.backends?.omp;
  const binaryPath = omp?.binaryPath ?? "";
  const state = OmpBackendDescriptor.getInstallState(settings);

  const onSavePath = React.useCallback(async (path: string): Promise<string | null> => {
    if (!/^\//.test(path)) {
      return "Enter an absolute path to the omp executable.";
    }
    const err = await validateExecutableFile(path);
    if (err) return err;
    updateOmpFields({ binaryPath: path });
    new Notice("omp path saved.");
    return null;
  }, []);

  const onClearPath = React.useCallback((): void => {
    updateOmpFields({ binaryPath: undefined });
    new Notice("omp path cleared.");
  }, []);

  return (
    <ConfigDialogShell
      title="Configure omp"
      state={state}
      onClose={onClose}
      warning={
        state.kind === "error" || state.kind === "incompatible" ? state.message : undefined
      }
    >
      <ConfigSection title="omp installation">
        <BinaryPathSetting
          binaryName="omp"
          placeholder="/absolute/path/to/omp"
          initialPath={binaryPath}
          onSave={onSavePath}
          onClear={onClearPath}
          persistOnAutoDetect
        />
        <div className="tw-text-xs tw-text-muted">
          Uses the providers and credentials configured in omp. Copilot BYOK settings are not
          passed to omp.
        </div>
      </ConfigSection>
    </ConfigDialogShell>
  );
};

export class OmpInstallModal extends FullBleedReactModal {
  constructor(app: App) {
    super(app);
  }

  protected renderContent(close: () => void): React.ReactElement {
    return <OmpConfigContainer onClose={close} />;
  }
}
