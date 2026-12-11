# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is an MCP (Model Context Protocol) server that provides Claude with access to Runbook's document management and workflow automation capabilities. The server exposes tools for searching articles, managing books, and executing workflows through a standardized MCP interface.

## Development Commands

```bash
# Build the project
npm run build

# Watch mode for development
npm run watch

# Run tests
npm test

# Run only unit tests
npm run unit

# Lint code
npm run lint

# Start the server locally
npm start
```

## Architecture

The codebase follows a modular MCP server architecture:

### Core Structure
- **src/server.ts**: MCP server setup using `McpServer` from `@modelcontextprotocol/server` (SDK v2). Resources and skills go through `McpServer`; tools are served by low-level handlers on `mcp.server`
- **src/index.ts**: stdio entry point. `serveStdio(() => buildServer(...))` serves both protocol eras: 2026-07-28 (`server/discover`) and 2025-era clients (`initialize`)
- **src/tools/tools.ts**: All tool implementations (search, get, list, process operations)
- **src/resources/resources.ts**: `runbook://books/{bookUid}` and `runbook://articles/{articleUid}` resource templates, registered with `McpServer.registerResource`
- **src/skills/**: The skills the server publishes (`runbook`, `run-workflow`, `create-workflow`) through the MCP Skills extension (`@modelcontextprotocol/server/ext/skills`), served as `skill://<name>/SKILL.md`. The same text is returned by the `get-guide` tool for clients without skills support. Bodies are built from `withPrefix` so tool names follow the prefix
- **src/queries/**: GraphQL query definitions for Runbook API integration
- **src/types.ts**: TypeScript type definitions for all GraphQL operations

### Key Patterns

**Handler Objects**: Both tools and resources use handler objects with `description`, `inputSchema`, and `handler` properties. Tools are dynamically registered using `Object.entries(toolHandlers)`.

**GraphQL Integration**: Uses `@runbook-docs/client` with custom queries stored in separate files. All operations are strongly typed with TypeScript interfaces.

**Configuration Management**: Supports multiple config sources (CLI args > env vars > config file > defaults) with the `config.ts` module.

**Prefix System**: Tool names use `withPrefix()` function to support multiple server instances with different prefixes.

## Working with Tools

When adding new tools:
1. Add the handler to `toolHandlers` object in `src/tools/tools.ts`
2. Use the naming pattern: `[withPrefix('tool-name')]`
3. Include proper `inputSchema` with required fields. `tools/call` validates the arguments against it (`src/tools/validate.ts`) before the handler runs; optional arguments also accept `null`, which is passed through to Runbook (it removes the value of a `required: false` GraphQL argument). Where `null` has a meaning the AI should know about, declare it as `anyOf: [{ type: 'string' }, { type: 'null' }]`, not as a type array such as `type: ['string', 'null']`, which some clients reject
4. Handle errors gracefully and return structured responses

## Working with Resources

Resources use URI templates `runbook://books/{bookUid}` and `runbook://articles/{articleUid}`, registered with `McpServer.registerResource`. The skills extension adds the `skill://{+path}` template; `resources/list` returns the books and the skills' `SKILL.md` files.

## Working with Skills

To add or change a skill, edit `src/skills/`: each skill has a description (its frontmatter `description`, which decides when a client loads it) and a body, plus optional supporting files under `references/`. Register new skills in the `SKILLS` table in `src/skills/index.ts`. Rules that every client must follow, with or without skills support, belong in tool descriptions or the server instructions instead.

## GraphQL Operations

All GraphQL queries/mutations are in `src/queries/` directory. Import the query file and use `runbook.graphql()` or `runbook.query()` methods. Type the operations using interfaces from `src/types.ts`.

## Configuration

The server reads configuration from multiple sources with this precedence:
1. Command line arguments (`--api-token`, `--base-url`, etc.)
2. Environment variables (`RUNBOOK_*`)
3. Config file (`src/env/config.json`)
4. Default values

## Testing

Run `npm test` to build and run Jest unit tests. Test files should follow the pattern `*.test.ts` and use the Jest + ts-jest configuration.

Tests connect a real MCP `Client` to `buildServer()` through `src/__test__/helpers.ts`, mocking only the Runbook API. Suites run in both protocol eras via `describe.each(ERAS)`: `legacy` uses `InMemoryTransport`, `modern` (2026-07-28) uses `createMcpHandler` driven through its fetch function.

`pnpm smoke` (after `pnpm build`) runs `scripts/smoke.mjs`, which spawns `dist/index.js` through the MCP Inspector CLI in both eras without reaching the Runbook API.

To try the server by hand in the MCP Inspector UI, run `pnpm inspector`. It builds and spawns `dist/index.js` with `NODE_TLS_REJECT_UNAUTHORIZED=0`, so it can connect to a local Runbook with a self-signed certificate. Pass the connection settings as `-e` flags:

```bash
pnpm inspector -e RUNBOOK_BASE_URL=https://localhost:3000 -e RUNBOOK_API_TOKEN=xxxx
```

The Inspector gives the server only the variables passed with `-e`, which must follow the server command (the script puts them there). Command line arguments such as `--base-url` do not reach the server.

## Commit Messages and Pull Requests

Write commit messages and pull request titles in English, even when the conversation or the issue is in Japanese. Keep the issue reference in a commit subject, such as `Validate tool arguments against inputSchema #34`.

## Release Process

To release a version:

1. Update the version in `package.json`
2. Commit and push the change
3. Create a release on GitHub, tagged in the form `v1.2.3`
4. GitHub Actions builds the `.mcpb` file and uploads it to the release

To build the `.mcpb` file locally, run `pnpm package:mcpb`. It writes `mcpb-output/runbook-mcp-server-x.x.x.mcpb`.

## Workflow System

The server supports Runbook's workflow capabilities through `get-process` and `run-process` tools. These handle workflow state management, property values for form inputs, and run state tracking. Workflows require `bookType: 'workflow'` and use special GraphQL mutations for execution.