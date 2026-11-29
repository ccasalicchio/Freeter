/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import net from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { McpServerConfig } from '@/infra/mcpServer/mcpServer';

/** asks the OS for a port that is free right now */
function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

interface McpTestServer {
  start(config: McpServerConfig): void;
  stop(): void;
}

/**
 * Starts the MCP server on a free port and returns a client that completed the MCP handshake with it.
 *
 * A port found with `getFreePort` can be taken by another test file (Vitest runs files in parallel
 * workers) before the server binds it; the server only logs that (EADDRINUSE), and the handshake then
 * either reaches the other file's server (401: wrong token) or fails with "fetch failed" once that
 * server stops. So the proof the server is up is the handshake itself (it needs this server's bearer
 * token), and a failed attempt retries on a new port.
 */
export async function startMcpTestServer(
  server: McpTestServer,
  config: Omit<McpServerConfig, 'port'>,
  token: string,
  attempts = 5
): Promise<{ client: Client; port: number }> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const port = await getFreePort();
    server.start({ ...config, port });
    const client = new Client({ name: 'test', version: '1.0.0' });
    try {
      await withTimeout(client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } }
      })), 10000, 'MCP handshake');
      return { client, port };
    } catch (err) {
      lastError = err;
      await client.close().catch(() => undefined);
      server.stop();
    }
  }
  throw new Error(`MCP test server did not come up after ${attempts} attempts: ${String(lastError)}`);
}
