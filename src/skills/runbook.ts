// The runbook skill: how to find, read and write articles with the Runbook
// MCP tools. Served as an MCP skill and by the get-guide tool.

export const runbookDescription = `Find, read, create and update articles in Runbook, a document management and business workflow platform. Use this whenever the user mentions Runbook, a book or article kept in Runbook, or a manual, procedure, guideline, policy or other internal documentation that may live there (マニュアル, 手順書, 規程, ナレッジ), or pastes a Runbook URL. To run a workflow use the run-workflow skill; to build one use the create-workflow skill.`;

export function runbookSkill(withPrefix: (str: string) => string): string {
  return `Runbook keeps an organization's documentation and business processes in **books**. A book is either a \`document\` book (a manual made of articles) or a \`workflow\` book (the template of a business process, whose articles are its steps). This skill covers finding, reading and writing articles. For workflow books, use the other skills:

- **run-workflow**: start or continue a process, or check the processes assigned to the user.
- **create-workflow**: write or change the steps and form fields of a workflow book. Read it before creating or updating any article in a workflow book.

## IDs

| Prefix | What | Where it comes from |
|---|---|---|
| \`bk_\` | book | \`${withPrefix('list-books')}\` |
| \`ar_\` | article | \`${withPrefix('list-articles')}\`, \`${withPrefix('search-articles')}\`, \`${withPrefix('get-folder')}\` |
| \`fo_\` | folder | \`${withPrefix('get-folder')}\` |
| \`ca_\` | category | \`${withPrefix('list-categories')}\` |
| \`ws_\` | workspace | \`${withPrefix('list-workspaces')}\`, \`${withPrefix('list-books')}\` (each book's workspace), or a \`/workspaces/<ID>\` URL |
| \`rs_\` | process (run state) | \`${withPrefix('list-assigned-processes')}\`, \`${withPrefix('list-my-processes')}\`, \`${withPrefix('get-process')}\` |

Mixing them up returns 403 or 404. Never make up an ID: take it from a tool result or a URL the user gave.

## Finding the book

Call \`${withPrefix('list-books')}\` **without** \`bookName\`: the result is small, and the \`bookName\` filter misses on slight differences in spelling. Match the user's words against the book names, descriptions and workspace names yourself. Only filter by \`bookName\` when you know the exact name, and if it returns nothing, retry without it before concluding the book does not exist.

When several books could match, ask the user which one before going on. \`${withPrefix('list-books')}\` returns at most 100 books; in a larger organization, search articles across all books instead (below).

## Finding and reading articles

- **Keyword search**: \`${withPrefix('search-articles')}\`. Keywords are space-separated and must all match. Pass \`scope\` (a \`bk_\` or \`ws_\` ID) to search one book or workspace. \`orderBy\` accepts \`score\` (default), \`updatedAt\` and \`createdAt\`.
- **Articles of a known book**: \`${withPrefix('list-articles')}\` with the \`bookUid\`, optionally \`articleName\` or a \`categoryUid\` from \`${withPrefix('list-categories')}\`. It returns at most 100 articles; for larger books, search or go category by category.
- **The book's structure**: \`${withPrefix('get-folder')}\` with the \`bookUid\` shows its folders and articles in order.
- **The full text**: search and list results cut bodies to 200 characters. Call \`${withPrefix('get-article')}\` with the \`ar_\` ID, or directly with an article URL the user pasted.

Answer from the article text, and link to the articles you used.

### When a search finds nothing

Do not stop at the first empty result. In order:

1. Search the keywords one at a time instead of all together.
2. Drop \`scope\` and search the whole organization.
3. Try other words: synonyms, the English or Japanese equivalent, product names, abbreviations.
4. Look at near matches: books with a similar name, other books in the same workspace.

If it still finds nothing, say what you tried and offer at least one concrete next step, such as other keywords or a book to look in.

## Creating and updating articles

- \`${withPrefix('create-article')}\` adds an article to the end of a folder of the book (\`folderUid\`, the root folder by default). \`${withPrefix('update-article')}\` changes an existing one by its \`ar_\` ID.
- To organize a book, \`${withPrefix('create-folder')}\` adds a folder, \`${withPrefix('order-articles')}\` reorders the articles and subfolders of a folder, and \`${withPrefix('move-article')}\` moves an article to another folder.
- \`bodyMarkdown\` replaces the **whole** body. To change part of an article, start from the Markdown \`${withPrefix('get-article')}\` returns, edit it, and send all of it back. Leave \`bodyMarkdown\` out to change only the name or categories.
- Headings start at \`##\`; \`#\` is reserved for the article title. Callouts are \`:::callout info\` / \`:::callout warning\` blocks closed by \`:::\`. Mermaid diagrams and GFM tables are supported.
- Write in the language of the book's existing articles.
- In a workflow book, read the create-workflow skill first: each article is a step, and form fields need a special syntax.

After writing, give the user the URL returned by the tool.

## Creating books

\`${withPrefix('create-book')}\` creates a book in a workspace, and \`${withPrefix('update-book')}\` changes its settings. Creating a book is visible to the workspace's members: propose the workspace (from \`${withPrefix('list-workspaces')}\` with \`manageable: true\`), the name, the pathname and the book type, and create it only after the user confirms. For a workflow book, follow the create-workflow skill.`;
}
