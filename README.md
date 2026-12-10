# Runbook MCP server

This MCP server integrates with [Runbook](https://www.runbookapp.com/) to allow listing, reading, and searching over documents.

## Components

### Tools

- **`get-article`**
  - Retrieve a Runbook article, including its full Markdown body, by its ID or URL.
  - Required inputs:
    - `articleUid` (string): ID of the article to retrieve. It always starts with `ar_`.
- **`list-articles`**
  - List the top 100 articles in a Runbook book, specified by its ID. The result does not include full article bodies as they are truncated to 200 characters. You will need to retrieve the full content by calling `get-article`.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`list-books\`.
  - Optional inputs:
    - `articleName` (string): If provided, the result will be filtered by article name.
    - `categoryUid` (string): ID of the category. It always starts with 'ca_'. You can retrieve a list of categories with \`list-categories\`.
    - `orderBy` (string): Sort field (updatedAt, createdAt, 'name', or 'popularity').
- **`create-article`**
  - Create a new article in a Runbook book, specified by its ID. The article body is in Markdown format. The article will be created in the root folder of the book. You can specify categories for the article by their IDs, which always start with 'ca_'. You can retrieve a list of books with \`list-books\` and categories with \`list-categories\`.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`list-books\`.
    - `name` (string): Name of the article to create.
  - Optional inputs:
    - `bodyMarkdown` (string): Body of the article in Markdown format. If not provided, an empty article will be created.
    - `categoryUids` (array): IDs of the categories to assign to the article. Each ID starts with 'ca_'. You can retrieve a list of categories with \`list-categories\`.
- **`update-article`**
  - Update an existing Runbook article by its ID. The article body is in Markdown format. You can specify categories for the article by their IDs, which always start with 'ca_'.
  - Required inputs:
    - `articleUid` (string): ID of the article to update. It always starts with `ar_`. You can retrieve a list of articles with \`list-articles\`.
  - Optional inputs:
    - `name` (string): Name of the article to update.
    - `bodyMarkdown` (string): Body of the article in Markdown format. If not provided, the body will not be updated.
    - `categoryUids` (array): IDs of the categories to assign to the article. Each ID starts with 'ca_'. You can retrieve a list of categories with \`list-categories\`.
- **`get-guide`**
  - Get one of the guides that the server also publishes as skills (see "Skills"), for clients that do not support skills over MCP. The server instructions and the `create-article` / `update-article` descriptions point the AI to the `create-workflow` guide before it writes articles in a workflow book.
  - Required inputs:
    - `name` (string): `runbook`, `run-workflow` or `create-workflow`.
  - Optional inputs:
    - `file` (string): A file of the guide, relative to it, such as `references/input-fields.md`. Default: `SKILL.md`.
- **`list-books`**
  - List the top 100 books (manuals and workflows) in the Runbook organization.
  - Optional inputs:
    - `bookName` (string): If provided, the result will be filtered by book name.
- **`list-categories`**
  - List the top 100 categories in a Runbook book, specified by its ID.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`list-books\`.
- **`get-folder`**
  - Retrieve a folder in a Runbook book with its ancestors and children (subfolders and articles). If `folderUid` is not provided, the root folder of the book will be retrieved. The articles in the result include only a name and UID. To get the full article body, call \`get-article\`.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`list-books\`.
  - Optional inputs:
    - `folderUid` (string): ID of the folder. It always starts with 'fo_'. If not provided, the root folder of the book will be used.
- **`search-articles`**
  - Search for articles using keywords from Runbook. The result does not include full article bodies as they are truncated to 200 characters. You will need to retrieve the full content by calling \`get-article\`.
  - Required inputs:
    - `keywords` (string): Space-separated keywords to filter articles. If multiple keywords are provided, the articles that match all of them will be returned. Use current language for keywords.
  - Optional inputs:
    - `scope` (string): ID of the book or workspace. If provided, the result will be filtered by them. Default: all.
    - `limit` (number): Number of articles to retrieve.
    - `offset` (number): Offset of the search result.
    - `orderBy` (string): Sort field (updatedAt, createdAt, or 'score'). Default: score.
- **`list-assigned-processes`**
  - Get a list of in-progress Runbook workflow processes (run states) assigned to the current user that are not yet processed. Returns up to 20 results, each including the run state UID (starts with 'rs_'), status, creation date, and the book it belongs to. Use the returned `book.uid` and run state `uid` with `get-process` to read the process details.
  - No inputs.
- **`get-process`**
  - Get the current step of a Runbook workflow process, with its form fields, by the book UID. Call this before `run-process`.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'. The book type must be 'workflow'.
  - Optional inputs:
    - `runStateUid` (string): ID of the run state. It always starts with 'rs_'. If not provided, the first run state will be used.
- **`run-process`**
  - Start a new Runbook workflow process or continue an existing one, submitting the values of the current step. If the run state UID is not provided, a new process will be created.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'. The book type must be 'workflow'.
    - `articleUid` (string): ID of the article. It always starts with 'ar_'. The article UID is included in the return value of \`get-process\` and \`run-process\`.
  - Optional inputs:
    - `runStateUid` (string): ID of the run state. It always starts with 'rs_'. If not provided, a new process will be created.
    - `propertyValues` (object): Property values to pass to the process. This is an object whose keys are strings and values are string or string[]. Properties correspond to \`::::input\` elements in the article body. Only input elements with type="checkbox" can use string[] type.

### Skills

The server publishes [Agent Skills](https://agentskills.io/) through the MCP [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview) (`io.modelcontextprotocol/skills`). Clients that support it, such as Claude Code, load them when they are relevant. Other clients can read the same text with the `get-guide` tool.

- **`runbook`** (`skill://runbook/SKILL.md`)
  - Finding books, searching and reading articles (including what to do when a search finds nothing), and creating and updating articles.
- **`run-workflow`** (`skill://run-workflow/SKILL.md`)
  - Starting and continuing a workflow process: finding the user's pending processes, reading the current step with `get-process`, filling in `propertyValues`, uploading files, and following `run-process` to the next step.
- **`create-workflow`** (`skill://create-workflow/SKILL.md`)
  - Writing the steps of a workflow book: what an article is in a workflow, how `:::input` blocks in the Markdown body become form fields, how to change existing steps without breaking their field IDs, and which settings (folders, conditional branching, assignees, workflow actions) are left to a human in the web UI. The field types, attributes and an example step are in `references/input-fields.md`.

## Requirements

- Node.js >= v20.0.0

### Usage with Desktop App

To integrate this server with the desktop app, add the following to your app's server configuration:

#### Configure Claude Desktop

**Recommended: Install as Desktop Extension (.mcpb)**

For the easiest setup, download and install the .mcpb file from the [releases page](https://github.com/qloba/runbook-mcp-server/releases). This will automatically configure the MCP server in Claude Desktop. For more information about desktop extensions, see the [Anthropic documentation](https://www.anthropic.com/engineering/desktop-extensions).

**Manual Configuration**

Alternatively, add the following to your claude_desktop_config.json:

```json
{
  "mcpServers": {
    "runbook": {
      "command": "npx",
      "args": [
        "-y",
        "@runbook-docs/mcp-server"
      ],
      "env": {
        "RUNBOOK_BASE_URL": "https://<YOUR_SUBDOMAIN>.runbook.jp",
        "RUNBOOK_API_TOKEN": "your-api-token"
      }
    }
  }
}
```

#### Configure Cursor

Add MCP server with following command.

```
npx -y @runbook-docs/mcp-server --api-token=your-api-tokan --base-url=https://yourdomain.runbook.jp
```

## Markdown Format

When creating or updating articles, the body content uses Markdown format with the following supported elements:

- **Headers**: `## H2`, `### H3`, `#### H4`. Don't use `# H1` as it is reserved for the article title.
- **Bold**: `**bold text**`
- **Italic**: `_italic text_`
- **Lists**: `- item` or `1. numbered item`
- **Links**: `[text](url)`
- **Code blocks**: 
  ````
  ```
  code
  ```
  ````
- **Tables**: 
  ```
  | col1 | col2 |
  | --- | --- |
  | data | data |
  ```
- **Blockquotes**: `> quoted text`
- **Callouts**: 
  ```
  :::callout info
  text
  :::
  ```
  ```
  :::callout warning
  text
  :::
  ```
- **Diagrams**: 
  ````
  ```mermaid
  graph TD;
  ```
  ````

## License

This MCP server is licensed under the MIT License. This means you are free to use, modify, and distribute the software, subject to the terms and conditions of the MIT License. For more details, please see the LICENSE file in the project repository.
