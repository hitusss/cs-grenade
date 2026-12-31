import { Array } from "effect";
import { useEffect } from "react";

import { can } from "@cs-grenade/sync";

import { preloadMarkdownEditor, preloadMarkdownView } from "@/components/markdown/markdown";
import { useAccess } from "@/features/access/access-provider";
import { preloadDrawingOverlay } from "@/features/drawing/drawing-overlay";
import { preloadMapCanvas } from "@/features/maps/map-view";
import { savesData } from "@/features/media/save-data";

const descriptionPermissions = [
  "grenadeLineup.create",
  "grenadeLineup.update",
  "tactic.create",
  "tactic.update",
] as const;

export function PreloadComponents() {
  const access = useAccess();
  const canReadMaps = can(access, "map.read");
  const canReadTactics = can(access, "tactic.read");
  const canReadDescriptions = can(access, "grenadeLineup.read") || canReadTactics;
  const canWriteDescriptions = Array.some(descriptionPermissions, (permission) =>
    can(access, permission),
  );

  useEffect(() => {
    if (canReadMaps && !savesData()) {
      void preloadMapCanvas();
    }
  }, [canReadMaps]);

  useEffect(() => {
    if (canReadTactics && !savesData()) {
      void preloadDrawingOverlay();
    }
  }, [canReadTactics]);

  useEffect(() => {
    if (canReadDescriptions && !savesData()) {
      void preloadMarkdownView();
    }
  }, [canReadDescriptions]);

  useEffect(() => {
    if (canWriteDescriptions && !savesData()) {
      void preloadMarkdownEditor();
    }
  }, [canWriteDescriptions]);

  return null;
}
