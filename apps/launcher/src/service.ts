import { homedir } from "node:os";
import { posix, win32 } from "node:path";

/** What the background service runs: this Node binary with the launcher's entry, in the foreground, managed by the OS. */
export type ServiceSpec = { nodePath: string; entry: string; dataDir: string; logDir: string; user?: string };

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const LABEL = "app.sinkur.local";

/** macOS: a LaunchAgent for the signed-in user, started at login and restarted if it exits. */
export function launchAgentPlist(s: ServiceSpec) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${xml(s.nodePath)}</string><string>${xml(s.entry)}</string><string>start</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>SINKUR_DATA_DIR</key><string>${xml(s.dataDir)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${xml(posix.join(s.logDir, "service.log"))}</string>
  <key>StandardErrorPath</key><string>${xml(posix.join(s.logDir, "service.log"))}</string>
</dict>
</plist>
`;
}
export const launchAgentPath = (home = homedir()) => posix.join(home, "Library", "LaunchAgents", `${LABEL}.plist`);

/** Linux: a systemd user unit. */
export function systemdUnit(s: ServiceSpec) {
  const q = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return `[Unit]
Description=Sinkur (local business records)
After=network.target

[Service]
Type=simple
Environment=SINKUR_DATA_DIR=${q(s.dataDir)}
ExecStart=${q(s.nodePath)} ${q(s.entry)} start
Restart=on-failure
RestartSec=5
TimeoutStopSec=30

[Install]
WantedBy=default.target
`;
}
export const systemdUnitPath = (home = homedir()) => posix.join(home, ".config", "systemd", "user", "sinkur.service");

/** Windows: a Task Scheduler task that starts at logon for this user, without a window, and restarts on failure. */
export function windowsTaskXml(s: ServiceSpec) {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Starts Sinkur in the background when you sign in.</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled>${s.user ? `<UserId>${xml(s.user)}</UserId>` : ""}</LogonTrigger></Triggers>
  <Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <RestartOnFailure><Interval>PT1M</Interval><Count>10</Count></RestartOnFailure>
    <Hidden>true</Hidden>
  </Settings>
  <Actions Context="Author">
    <Exec><Command>${xml(s.nodePath)}</Command><Arguments>"${xml(s.entry)}" start</Arguments></Exec>
  </Actions>
</Task>
`;
}
export const WINDOWS_TASK = "Sinkur";

export function serviceFileBytes(os: NodeJS.Platform, content: string) {
  // Match the Task Scheduler XML declaration and include a byte-order mark.
  return os === "win32" ? Buffer.from("\uFEFF" + content, "utf16le") : Buffer.from(content);
}

/** The file to write and the commands that turn it on and off, per platform. */
export function servicePlan(os: NodeJS.Platform, s: ServiceSpec, home = homedir(), uid = process.getuid?.() ?? 0) {
  if (os === "darwin") {
    const path = launchAgentPath(home);
    return { path, content: launchAgentPlist(s), enable: [["launchctl", "bootstrap", `gui/${uid}`, path]], disable: [["launchctl", "bootout", `gui/${uid}/${LABEL}`]] };
  }
  if (os === "win32") {
    const path = win32.join(s.dataDir, "sinkur-task.xml");
    return { path, content: windowsTaskXml(s), enable: [["schtasks", "/Create", "/TN", WINDOWS_TASK, "/XML", path, "/F"]], disable: [["schtasks", "/Delete", "/TN", WINDOWS_TASK, "/F"]] };
  }
  const path = systemdUnitPath(home);
  return { path, content: systemdUnit(s), enable: [["systemctl", "--user", "daemon-reload"], ["systemctl", "--user", "enable", "--now", "sinkur.service"]], disable: [["systemctl", "--user", "disable", "--now", "sinkur.service"]] };
}
