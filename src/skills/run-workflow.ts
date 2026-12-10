// The run-workflow skill: how to start and continue a process with the
// Runbook MCP tools. Served as an MCP skill and by the get-guide tool.

export const runWorkflowDescription = `Run a Runbook workflow (a business process such as an application, request, approval or checklist), continue a process already in progress, or list the processes assigned to the user. Use this whenever the user wants to submit, apply for, approve or move forward something in Runbook (申請, 承認, 依頼, 届出, 手続き), asks what tasks or processes are waiting for them, or pastes a Runbook process URL (/procs/...).`;

export function runWorkflowSkill(withPrefix: (str: string) => string): string {
  return `A Runbook **workflow book** (\`bookType: workflow\`) is the template of a business process. Each article in it is one **step**: the text tells the person what to do, and \`:::input\` blocks in the text are the step's form fields. Running the workflow creates a **process** (a run state, \`rs_…\`) that goes through the steps and stores the values entered on each one.

Running a process has real effects: values are saved for others to see, the next assignees can be notified, and configured actions (emails, webhooks) can run. Never run a process just to test it.

## 1. Find the process

- **The user's pending work** ("my tasks", "what is waiting for me", 「自分の担当」): call \`${withPrefix('list-assigned-processes')}\`. It returns the processes in progress that are assigned to the user, with their \`rs_\` IDs and books.
- **A new process**: find the workflow book's \`bk_\` ID with \`${withPrefix('list-books')}\` (look for \`bookType: workflow\`).
- **A URL**: pass a \`/procs/…\` URL the user pasted to \`${withPrefix('get-process')}\` as \`bookUid\`. If it carries \`?run_state=rs_…\`, that process is used.

## 2. Read the current step

Call \`${withPrefix('get-process')}\` with the \`bookUid\`, and the \`runStateUid\` to continue an existing process. It is read-only. Always call it before \`${withPrefix('run-process')}\`, even for a workflow you have run before: steps and fields change.

It returns \`currentArticle\`: the step's \`uid\`, \`name\`, \`bodyMarkdown\` and \`properties\`. Read the body: it contains the instructions for the step and its fields.

## 3. Fill in the fields

Each \`:::input\` block in the body is a field. Its type follows \`:::input\` (\`text\`, \`select\`, \`checkbox\`, …), the line after it is the field name, and the \`name\` attribute of its HTML (such as \`3:dhks024mk2yhv7bkrskrp91myr\`) is the key to use in \`propertyValues\`.

- Values are strings. \`checkbox\` and \`file\` fields take an array of strings.
- \`select\`, \`radio\` and \`checkbox\` values must be one of the \`value\`s in the field's markup.
- \`date\` is \`YYYY-MM-DD\`, \`time\` is \`HH:MM\`, \`datetime\` is \`YYYY-MM-DDTHH:MM\`, \`number\` is a number, \`email\` a valid address.
- Fields marked \`required=true\` must have a value. Do not change the value of \`readOnly\` fields.
- **Files**: call \`${withPrefix('upload-run-state-file')}\` to get a presigned URL, upload the file to it with an HTTP PUT, then pass the returned \`uid\` in a one-element array.

Take the values from what the user said. Ask for anything required that you do not know; do not invent values. Before submitting, show the user the values you are about to send, unless they gave all of them explicitly.

## 4. Submit the step

Call \`${withPrefix('run-process')}\` with \`bookUid\`, \`articleUid\` (the current step's \`uid\`) and \`propertyValues\`. Leave out \`runStateUid\` to start a new process; pass it to continue one.

The result has:

- \`runState\`: the process's \`rs_\` ID and status. Keep the ID for the next steps.
- \`nextArticle\`: the next step, with its body and fields. When it is not \`null\` and the user wants to go on, repeat step 3 and 4 with it.
- \`message\`: the finish message when the process is complete, or why it cannot go on (for example, the next step is assigned to someone else). Pass it on to the user.

When the next step belongs to someone else, stop there and tell the user who has to act next, if the step says so.`;
}
