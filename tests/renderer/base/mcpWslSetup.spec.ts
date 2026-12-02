/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { buildMcpWslSetupText } from '@/base/mcpWslSetup';

describe('buildMcpWslSetupText', () => {
  it('gives the mirrored-networking steps first, with a localhost URL', () => {
    const text = buildMcpWslSetupText(39587, 'abc');
    expect(text.indexOf('networkingMode=mirrored')).toBeLessThan(text.indexOf('New-NetFirewallRule'));
    expect(text).toContain('claude mcp add freeter --transport http http://127.0.0.1:39587/mcp --header "Authorization: Bearer abc"');
  });

  it('scopes the NAT firewall rule to the WSL interface and the port, and finds the host from the default gateway', () => {
    const text = buildMcpWslSetupText(40100, 'abc');
    expect(text).toContain('New-NetFirewallRule -DisplayName "Freeter MCP (WSL)" -Direction Inbound -Protocol TCP -LocalPort 40100 -InterfaceAlias "vEthernet (WSL*" -Action Allow');
    expect(text).toContain("ip route show | grep -i default | awk '{ print $3 }'");
    expect(text).toContain('"http://$WINHOST:40100/mcp"');
  });

  it('says how to get a token when there is none yet', () => {
    expect(buildMcpWslSetupText(39587, '')).toContain('Bearer <enable the MCP server to generate a token>');
  });
});
