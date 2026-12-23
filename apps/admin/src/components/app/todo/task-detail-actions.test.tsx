import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/app/todo/actions", () => ({
  claimTaskAction: vi.fn(),
  completeTaskAction: vi.fn(),
  deleteTaskAction: vi.fn(),
  releaseTaskAction: vi.fn(),
  reopenTaskAction: vi.fn(),
}));

import { TaskDetailActions, type TaskDetailLabels } from "./task-detail-actions";

const LABELS: TaskDetailLabels = {
  claim: "Claim",
  complete: "Complete",
  undo: "Undo",
  release: "Release",
  delete: "Delete",
  deleteConfirm: "Delete this task?",
  cancel: "Cancel",
  close: "Close",
  failed: "Failed",
  conflict: "Conflict",
  seasonClosed: "Season closed",
};

function render(overrides: {
  canClaim?: boolean;
  canComplete?: boolean;
  canReopen?: boolean;
  canRelease?: boolean;
  canDelete?: boolean;
} = {}): string {
  return renderToStaticMarkup(
    <TaskDetailActions
      taskId="task-1"
      groupId="group-1"
      backHref="/app/todo/groups/group-1"
      canClaim={overrides.canClaim ?? false}
      canComplete={overrides.canComplete ?? false}
      canReopen={overrides.canReopen ?? false}
      canRelease={overrides.canRelease ?? false}
      canDelete={overrides.canDelete ?? false}
      labels={LABELS}
    />,
  );
}

describe("PWA TaskDetailActions", () => {
  it("puts delete at the dock start and the primary action at the far end", () => {
    const html = render({ canComplete: true, canRelease: true, canDelete: true });
    expect(html).toContain('data-action-dock="true"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html.indexOf("Delete")).toBeLessThan(html.indexOf("Release"));
    expect(html.indexOf("Release")).toBeLessThan(html.indexOf("Complete"));
    expect(html).toContain("Complete");
  });

  it("keeps Close as the primary action when nothing else can be done", () => {
    const html = render();
    expect(html).toContain("app-btn--primary");
    expect(html).toContain("Close");
    expect(html).not.toContain("danger-soft");
  });
});
