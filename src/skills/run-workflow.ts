// The run-workflow skill: how to start and continue a process with the
// Runbook MCP tools. Served as an MCP skill and by the get-guide tool.

export const runWorkflowDescription = `Run a Runbook workflow (a business process such as an application, request, approval or checklist), continue a process already in progress, reject a process back to an earlier step, complete a process waiting for confirmation, or list the processes assigned to the user or started by them. Use this whenever the user wants to submit, apply for, approve or move forward something in Runbook (申請, 承認, 依頼, 届出, 手続き), asks what tasks or processes are waiting for them or how their requests are going, wants to send a process back (差し戻し), or pastes a Runbook process URL (/procs/...).`;

export function runWorkflowSkill(withPrefix: (str: string) => string): string {
  return `A Runbook **workflow book** (\`bookType: workflow\`) is the template of a business process. Each article in it is one **step**: the text tells the person what to do, and \`:::input\` blocks in the text are the step's form fields. Running the workflow creates a **process** (a run state, \`rs_…\`) that goes through the steps and stores the values entered on each one.

Running a process has real effects: values are saved for others to see, the next assignees can be notified, and configured actions (emails, webhooks) can run. Never run a process just to test it.

## 1. Find the process

- **The user's pending work** ("my tasks", "what is waiting for me", 「自分の担当」): call \`${withPrefix('list-assigned-processes')}\`. It returns the processes in progress that are assigned to the user, with their \`rs_\` IDs and books.
- **The user's own requests** ("my applications", "how is my request going", 「自分の申請」, 「差し戻された申請」): call \`${withPrefix('list-my-processes')}\`. It returns the processes the user started that are still in progress, with their current step. \`rejectedAt\` is set on those rejected back to an earlier step, and \`readyToFinish\` is true on those waiting for the user to confirm and complete them (see 6). \`isMyTurn\` tells whether the user has to act next as the one who started it; when it is false, the process waits for the assignees of \`currentArticle\`, such as an approver. Steps the user handles as an assignee are found with \`${withPrefix('list-assigned-processes')}\`.
- **A new process**: find the workflow book's \`bk_\` ID with \`${withPrefix('list-books')}\` (look for \`bookType: workflow\`).
- **A URL**: pass a \`/procs/…\` URL the user pasted to \`${withPrefix('get-process')}\` as \`bookUid\`. If it carries \`?run_state=rs_…\`, that process is used.

## 2. Read the current step

Call \`${withPrefix('get-process')}\` with the \`bookUid\`, and the \`runStateUid\` to continue an existing process. It is read-only. Always call it before \`${withPrefix('run-process')}\`, even for a workflow you have run before: steps and fields change.

It returns \`currentArticle\`: the step's \`uid\`, \`name\`, \`bodyMarkdown\` and \`properties\`. Read the body: it contains the instructions for the step and its fields.

\`runState\` also tells whether the process was rejected: \`rejectedAt\` is set while it waits for a rejected step to be submitted again, and \`comments\` holds the rejection history (who rejected it, from which step to which, and why). \`rejectedAt\` does not mean the process came back to the user: in a multi-stage approval it may have gone back to another assignee. Check the \`targetArticle\` of the latest comment and whether the returned step is the user's before telling them their request was sent back.

When continuing a rejected process, read the latest comment first and tell the user what has to be fixed. Every step from the one it went back to onward has to be submitted again in order. Submitting a step replaces all its values, and a field left out of \`propertyValues\` is cleared, so send every field of each step: the corrected values, and the earlier values of the others taken from \`processedArticles\`. Keep that list from \`${withPrefix('get-process')}\`, because \`nextArticle\` from \`${withPrefix('run-process')}\` does not carry the earlier values.

When all the steps are done but the process waits for confirmation, \`currentArticle\` is \`null\` and \`runState.readyToFinish\` is true: see 6.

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

When the next step belongs to someone else, stop there and tell the user who has to act next, if the step says so.

## 5. Reject a process

An assignee of the current step can send the process back to an earlier step instead of submitting it, for example when an application has a mistake. \`canReject\` in the \`runState\` of \`${withPrefix('get-process')}\` tells whether the user can. The process goes back to the step where the previous handler took over.

Ask the user for the reason before calling \`${withPrefix('reject-process')}\` with \`runStateUid\`, \`articleUid\` (the current step) and \`comment\` (the reason). The steps from the one it goes back to onward become unprocessed again, and the person at that step is notified. If it fails because the process has changed, call \`${withPrefix('get-process')}\` again before retrying.

## 6. Complete a process waiting for confirmation

A workflow can be set to ask for confirmation before the process is completed. A process stays waiting when its last step was submitted by someone else, such as an approver, or in the web UI without confirming. \`${withPrefix('run-process')}\` completes the process itself when the user submits the last step.

Show the user the entered values from \`processedArticles\` and ask them to confirm, then call \`${withPrefix('finish-process')}\` with the \`runStateUid\`. Only the user who started the process can complete it; tell an assignee that the person who started it has to. Pass the finish message it returns on to the user.`;
}
