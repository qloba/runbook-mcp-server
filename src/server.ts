#!/usr/bin/env node

import { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { registerResources } from './resources/resources';
import { toolHandlers } from './tools/tools';
import { argumentValidator } from './tools/validate';
import { loadSkillCatalog } from './skills';
import { McpState } from './state';
import { RequestError } from '@runbook-docs/client';

function kebabToPascal(kebab: string): string {
  if (!kebab) return '';
  return kebab
    .split('-')
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1).toLowerCase())
    .join('');
}

function getErrorResponse(e: any): CallToolResult {
  let text;
  if (e instanceof RequestError) {
    text = JSON.stringify(e.attributes);
  } else {
    text = e instanceof Error ? e.message : String(e);
  }
  return {
    content: [
      {
        type: 'text' as const,
        text
      }
    ],
    isError: true
  };
}

export async function buildServer(state: McpState) {
  const mcp = new McpServer(
    {
      name: kebabToPascal(state.name),
      version: '1.11.0'
    },
    {
      capabilities: {
        resources: {},
        tools: {}
      },
      instructions: `
This MCP server provides access to Runbook for document management and business workflow automation.
Always use Runbook MCP tools (e.g. ${state.name}-create-article, ${state.name}-update-article, ${state.name}-list-articles) to interact with Runbook. Never attempt alternative approaches such as direct HTTP requests or curl commands instead of using these tools.
This MCP server connects to the Runbook tenant: ${state.baseUrl}.
When multiple Runbook MCP servers are configured, each connects to a different tenant. Always confirm which tenant the user intends to operate on before creating or updating content. If unclear, ask the user to specify the target tenant.
This server publishes skills on how to use these tools: runbook (finding, reading and writing articles), run-workflow (running a workflow process) and create-workflow (writing the steps and input forms of a workflow book). Before creating or updating articles in a workflow book (bookType: workflow), read the create-workflow skill and follow it. If skills from this server are not available to you, call ${state.name}-get-guide with the skill's name instead.
`
    }
  );

  const debugEnabled = !!process.env.RUNBOOK_DEBUG;

  const toolHandlersInstance = toolHandlers(state);
  const validators = Object.fromEntries(
    Object.entries(toolHandlersInstance).map(([name, handler]) => [
      name,
      argumentValidator(name, handler.inputSchema)
    ])
  );
  const server = mcp.server;

  registerResources(mcp, state);
  (await loadSkillCatalog((str) => `${state.name}-${str}`)).attach(mcp);

  server.setRequestHandler('tools/list', async () => {
    return {
      tools: Object.entries(toolHandlersInstance).map(([name, handler]) => ({
        name,
        description: handler.description,
        inputSchema: handler.inputSchema,
        annotations: handler.annotations
      }))
    };
  });

  server.setRequestHandler('tools/call', async (request) => {
    const { name, arguments: args } = request.params;
    const handler = toolHandlersInstance[name];

    if (!handler) {
      throw new Error(`Unknown tool: ${name}`);
    }

    if (debugEnabled) {
      console.error(`[runbook-mcp][call] ${name}`, JSON.stringify(args));
    }
    const invalid = await validators[name](args);
    if (invalid) {
      if (debugEnabled) {
        console.error(
          `[runbook-mcp][invalid] ${name}`,
          invalid.content[0].type === 'text' ? invalid.content[0].text : ''
        );
      }
      return invalid;
    }
    try {
      const response = await handler.handler(args);
      if (debugEnabled) {
        console.error(
          `[runbook-mcp][response] ${name}`,
          JSON.stringify(response, null, 2)
        );
      }
      return response;
    } catch (e) {
      if (debugEnabled) {
        console.error(`[runbook-mcp][error] ${name}`, e);
      }
      return getErrorResponse(e);
    }
  });

  return mcp;
}
