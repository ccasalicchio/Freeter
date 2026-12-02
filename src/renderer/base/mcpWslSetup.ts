/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Step-by-step text for connecting an MCP client in WSL to Freeter's MCP
 * server (Settings > AI). Freeter never runs any of these commands: the user
 * copies them. Mirrored networking first (WSL reaches Windows at 127.0.0.1,
 * so Freeter can keep listening on localhost only); NAT mode needs
 * "Accept connections from WSL" plus a firewall rule scoped to the WSL
 * interface, and the Windows host address (the default gateway in WSL).
 * See https://learn.microsoft.com/windows/wsl/networking
 */
export function buildMcpWslSetupText(port: number, token: string): string {
  const auth = `--header "Authorization: Bearer ${token || '<enable the MCP server to generate a token>'}"`;
  return [
    'Connect an MCP client running in WSL (e.g. Claude Code) to Freeter',
    '',
    'Option 1 (recommended, Windows 11 22H2 or later): mirrored networking.',
    'WSL then reaches Freeter at 127.0.0.1, and "Accept connections from WSL and the local network" can stay off.',
    '1. On Windows, add these lines to %UserProfile%\\.wslconfig:',
    '     [wsl2]',
    '     networkingMode=mirrored',
    '2. In PowerShell, run: wsl --shutdown   (then open WSL again)',
    '3. In WSL, run:',
    `     claude mcp add freeter --transport http http://127.0.0.1:${port}/mcp ${auth}`,
    '',
    'Option 2: default (NAT) networking.',
    '1. Turn on "Accept connections from WSL and the local network" above.',
    '2. Let the WSL network (only) through the Windows firewall. In PowerShell as administrator, run:',
    `     New-NetFirewallRule -DisplayName "Freeter MCP (WSL)" -Direction Inbound -Protocol TCP -LocalPort ${port} -InterfaceAlias "vEthernet (WSL*" -Action Allow`,
    '3. In WSL, the Windows address is the default gateway. Run:',
    '     WINHOST=$(ip route show | grep -i default | awk \'{ print $3 }\')',
    `     claude mcp add freeter --transport http "http://$WINHOST:${port}/mcp" ${auth}`,
    '   This address can change when Windows restarts; Option 1 avoids that.',
    '',
    'Keep the token secret: anyone with it can read and change your dashboards.',
  ].join('\n');
}
