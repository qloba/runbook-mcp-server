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
  - Create a new article in a Runbook book, specified by its ID. The article body is in Markdown format. The article is added to the end of the given folder, or of the book's root folder. The result includes the form fields saved from `:::input` blocks (`properties`), and a `warning` when some blocks were dropped. You can specify categories for the article by their IDs, which always start with 'ca_'. You can retrieve a list of books with \`list-books\` and categories with \`list-categories\`.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`list-books\`.
    - `name` (string): Name of the article to create.
  - Optional inputs:
    - `folderUid` (string): ID of the folder to create the article in. It always starts with 'fo_'. Default: the root folder of the book.
    - `bodyMarkdown` (string): Body of the article in Markdown format. If not provided, an empty article will be created.
    - `categoryUids` (array): IDs of the categories to assign to the article. Each ID starts with 'ca_'. You can retrieve a list of categories with \`list-categories\`.
- **`update-article`**
  - Update an existing Runbook article by its ID. The article body is in Markdown format. The result includes the saved form fields, as for `create-article`. You can specify categories for the article by their IDs, which always start with 'ca_'.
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
- **`list-workspaces`**
  - List the workspaces of the Runbook organization that the user can see.
  - Optional inputs:
    - `manageable` (boolean): If true, only the workspaces where the user can create books are returned.
- **`create-book`**
  - Create a workflow or document book in a workspace. Requires the permission to manage the workspace. The description tells the AI to confirm the workspace, name and pathname with the user first.
  - Required inputs:
    - `workspaceUid` (string): ID of the workspace. It always starts with 'ws_'.
    - `name` (string): Name of the book.
    - `bookType` (string): `workflow` or `document`. It cannot be changed later.
  - Optional inputs:
    - `pathname` (string): Path of the book in its URL. Generated if not provided.
    - `description` (string): Description of the book.
    - `finishMessage` (string): Workflow books only: the message shown when a process is completed.
- **`update-book`**
  - Change the settings of a book. Only the fields given are changed. Requires the permission to edit the book (to manage it for `isHidden`).
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'.
  - Optional inputs:
    - `name`, `pathname`, `description`, `finishMessage` (string)
    - `showConfirmation` (boolean): Workflow books only: show a confirmation screen before a process is completed.
    - `hideFolders` (boolean): Hide the folders in the sidebar of the book.
    - `isHidden` (boolean): Hide the book from the members of the workspace.
- **`create-folder`**
  - Create a folder in a book, at the end of its parent folder. In a workflow book, folders group related steps.
  - Required inputs:
    - `bookUid` (string): ID of the book. It always starts with 'bk_'.
    - `name` (string): Name of the folder.
  - Optional inputs:
    - `parentUid` (string): ID of the parent folder. Default: the root folder of the book.
    - `executionOrder` (string): Workflow books only: `in_order` (default) or `any_order`.
- **`order-articles`**
  - Reorder the articles and subfolders inside one folder. In a workflow book this changes the order of the steps.
  - Required inputs:
    - `folderUid` (string): ID of the folder whose contents are reordered.
    - `sourceUid` (string): ID of the article or subfolder to move.
  - Optional inputs:
    - `moveBefore` (string): ID of the article or subfolder to place `sourceUid` before. If not provided, `sourceUid` is moved to the end of the folder.
- **`move-article`**
  - Move an article to another folder of its book, at the end of that folder.
  - Required inputs:
    - `articleUid` (string): ID of the article. It always starts with 'ar_'.
    - `bookUid` (string): ID of the book the article is in.
    - `folderUid` (string): ID of the folder to move the article to.
- **`list-workflow-properties`**
  - List every form field of every step of a workflow book, with the step it belongs to, and the field names used more than once (`duplicatedNames`). Requires the permission to edit the book.
  - Required inputs:
    - `bookUid` (string): ID of the workflow book. It always starts with 'bk_'.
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
- **`list-my-processes`**
  - List the Runbook workflow processes (run states) that the current user started, newest first, each with its run state UID, status, dates, current step, the book it belongs to, `rejectedAt` when it was rejected back to an earlier step, `readyToFinish` when all its steps are done and it waits for confirmation, and `isMyTurn`, which tells whether the user has to act next as the one who started it (the current step has no assignees, or it waits for confirmation).
  - Optional inputs:
    - `status` (string): `in_progress` or `completed`. Default: in_progress.
    - `limit` (number): Number of processes to retrieve. Default: 20.
    - `offset` (number): Number of processes to skip.
- **`get-process`**
  - Get the current step of a Runbook workflow process, with its form fields, by the book UID. Call this before `run-process`. When all the steps are done and the process waits for confirmation, it returns `currentArticle: null` and `runState.readyToFinish: true`.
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
- **`reject-process`**
  - Reject a workflow process from its current step back to the step where the previous handler took over, with a comment. Only an assignee of the current step can reject it. `get-process` returns `canReject`, `rejectedAt` and the rejection history (`comments`) in its `runState`.
  - Required inputs:
    - `runStateUid` (string): ID of the run state. It always starts with 'rs_'.
    - `articleUid` (string): ID of the current step. It always starts with 'ar_'.
    - `comment` (string): Why the process is rejected. Up to 5000 characters.
- **`finish-process`**
  - Complete a workflow process whose steps are all done and that waits for confirmation (`readyToFinish`). Only the user who started the process can complete it. Returns the workflow's finish message.
  - Required inputs:
    - `runStateUid` (string): ID of the run state. It always starts with 'rs_'.

### Skills

The server publishes [Agent Skills](https://agentskills.io/) through the MCP [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview) (`io.modelcontextprotocol/skills`). Clients that support it, such as Claude Code, load them when they are relevant. Other clients can read the same text with the `get-guide` tool.

- **`runbook`** (`skill://runbook/SKILL.md`)
  - Finding books, searching and reading articles (including what to do when a search finds nothing), and creating and updating articles.
- **`run-workflow`** (`skill://run-workflow/SKILL.md`)
  - Starting and continuing a workflow process: finding the user's pending processes and their own requests, reading the current step with `get-process`, filling in `propertyValues`, uploading files, following `run-process` to the next step, rejecting a process back to an earlier step, and completing a process that waits for confirmation.
- **`create-workflow`** (`skill://create-workflow/SKILL.md`)
  - Building a workflow book: creating the book after the user confirms it, grouping and ordering the steps in folders, how `:::input` blocks in the Markdown body become form fields, how to change existing steps without breaking their field IDs, how to verify the fields, and which settings (conditional branching, assignees, workflow actions) are left to a human in the web UI. The field types, attributes and an example step are in `references/input-fields.md`.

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
