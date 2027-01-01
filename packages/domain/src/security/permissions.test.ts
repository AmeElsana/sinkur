import { describe, it, expect } from "vitest";
import { effectivePermissions, validOverrides, PRESET_PERMISSIONS } from "./permissions.js";

describe("role presets and permissions", () => {
  it("gives each preset a sensible default", () => {
    expect(PRESET_PERMISSIONS.technician).toEqual(["field.access"]);
    expect(effectivePermissions("accountant")).toContain("billing.finalize");
    expect(effectivePermissions("accountant")).not.toContain("schedule.manage");
    expect(effectivePermissions("dispatcher")).not.toContain("billing.finalize");
  });
  it("applies grants and revocations, but never locks the owner out", () => {
    expect(effectivePermissions("dispatcher", { grant: ["billing.finalize"] })).toContain("billing.finalize");
    expect(effectivePermissions("office_manager", { revoke: ["settings.manage"] })).not.toContain("settings.manage");
    expect(effectivePermissions("owner", { revoke: ["users.manage", "backup.manage"] })).toEqual(expect.arrayContaining(["users.manage"]));
    expect(effectivePermissions("owner", { revoke: ["backup.manage"] })).not.toContain("backup.manage");
  });
  it("validates overrides", () => {
    expect(validOverrides({ grant: ["billing.finalize"] })).toEqual({ grant: ["billing.finalize"], revoke: [] });
    expect(validOverrides({ grant: ["root"] })).toBeNull();
    expect(validOverrides(null)).toEqual({});
  });
});
