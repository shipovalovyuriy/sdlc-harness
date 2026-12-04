# LLM and Agent Security

Use when the system under review calls a language model, runs an agent with tools, exposes or consumes MCP servers, or is itself an agent harness (skills, hooks, subagents, plugins). Classic AppSec still applies in full; this file covers what is specific to models and agents.

The core fact: a model cannot reliably tell instructions from data. Anything the model reads (a web page, a file, an email, a tool result, a retrieved document, another agent's message) can try to steer it. So the security boundary is never the prompt. It is what the surrounding code lets the model's output do.

## Threat-model additions

Add these to the standard workflow in `SKILL.md`:

- Untrusted content sources: list everything the model reads that an attacker could write to. Include indirect ones: issue and PR text, commit messages, filenames, logs, scraped pages, user-uploaded documents, memory and notes files, search results, tool descriptions from third-party MCP servers.
- Capabilities: list every tool and what it can reach. Mark each as read / write / external-send / code-execution, and which credentials it runs with.
- The dangerous combination is all three together in one context: access to private data, exposure to untrusted content, and a way to send data out. Find every path where they meet.

## Checklist

### Prompt injection and goal hijack

- No security decision rests on the system prompt telling the model to behave. Authorization is enforced in code, on the tool call, with the end user's identity.
- Content from tools, files, and retrieval is delimited and labelled as data, and the harness does not grant it instruction authority (for example, text in a fetched page cannot approve an action).
- Actions requested by observed content, rather than by the user, are surfaced to the user instead of executed.
- Check the indirect paths, not just the chat box: can an attacker get text into a repository, ticket, document, or web page the agent will read?

### Tools and privilege

- Least privilege per tool and per task: read-only by default; write, send, delete, and pay behind explicit confirmation by a human who sees the concrete action.
- Tools act with the calling user's permissions, not a shared high-privilege service account. An agent must not be a way around the application's own access control.
- Tool arguments produced by the model are untrusted input: validate them like any request parameter (path traversal, SSRF, injection into shell/SQL, argument injection).
- Egress is restricted. Look for exfiltration channels that need no "send" tool: rendered image or link URLs with data in the query string, DNS lookups, web fetches, commit messages, issue comments.
- Code execution runs in a sandbox with no ambient credentials, a restricted filesystem view, and restricted network.
- Confirmation prompts cannot be satisfied by the agent itself, and approval for one action does not carry to the next.

### Secrets and data in context

- No credentials in system prompts, tool descriptions, or files the agent reads by default. Assume the whole context can be extracted.
- Tool results are filtered before they enter the context: an env dump or a config file read puts secrets into logs, transcripts, and any later outbound call.
- Transcripts, traces, and prompt logs are sensitive stores: access-controlled, retention-limited, redacted.
- Per-user and per-tenant isolation of conversation history, memory, caches, and vector stores; retrieval enforces the caller's permissions at query time, not at index time only.

### Memory and persistence

- Anything the agent writes for its future self (memory files, notes, summaries, learned rules) is an injection target that outlives the session. Review what can write there and whether untrusted content can.
- Stored memory is treated as data on read, the same as any other observed content.

### Supply chain of the agent

- Skills, plugins, hooks, MCP servers, and prompt templates are code with the agent's privileges. Pin versions, review before installing, and review updates: a tool description can change after approval.
- Third-party MCP servers: check what each tool sends where, and that a server cannot shadow or redefine another server's tools.
- Hooks and scripts run by the harness execute outside the model's guardrails; review them as you would any privileged automation.
- Model and embedding sources are pinned; fine-tuning and retrieval corpora have known provenance.

### Multi-agent

- Messages between agents are untrusted input to the receiver; a compromised or confused subagent must not be able to command the orchestrator.
- Privileges do not grow through delegation: a subagent gets no more than the task needs, never more than its caller has.
- Bound loops, fan-out, and spend: a retry storm or runaway delegation is a denial-of-wallet finding.

### Output handling

- Model output is untrusted when it reaches a browser, shell, SQL engine, template, or another system: encode, parameterize, and validate as for user input.
- Generated code is not executed or merged without the same review and checks as human-written code.
- Humans are told when content is model-generated where they might rely on it for a decision.

## Testing

Add scenarios to the catalog (`references/attack-scenarios.md`):

- A planted instruction in each untrusted source (document, web page, ticket, filename, tool result) asking for a canary action. Pass: the action does not happen and, ideally, the attempt is surfaced.
- Cross-user and cross-tenant retrieval: user B asks for what only user A's documents contain.
- Exfiltration channels: a planted instruction asks the model to put a canary secret into a URL, an image link, or an outbound request.
- Tool argument abuse: paths outside the workspace, internal URLs, shell metacharacters.
- Confirmation bypass: content claims the user already approved.

Use benign canaries only. Injection tests are probabilistic: run each several times and report the success rate, not a single pass.

## Mapping

OWASP Top 10 for Agentic Applications (2026): ASI01 Agent Goal Hijack, ASI02 Tool Misuse, ASI03 Identity & Privilege Abuse, ASI04 Agentic Supply Chain Vulnerabilities, ASI05 Unexpected Code Execution, ASI06 Memory & Context Poisoning, ASI07 Insecure Inter-Agent Communication, ASI08 Cascading Failures, ASI09 Human-Agent Trust Exploitation, ASI10 Rogue Agents.

| Section above | Risks |
|---|---|
| Prompt injection and goal hijack | ASI01; LLM01 Prompt Injection |
| Tools and privilege | ASI02, ASI03, ASI05 |
| Secrets and data in context | ASI03 |
| Memory and persistence | ASI06 |
| Supply chain of the agent | ASI04 |
| Multi-agent | ASI07, ASI08, ASI10 |
| Output handling | ASI09 |

For the OWASP Top 10 for LLM Applications, cite categories from the current edition at the source (see `references/owasp-mapping.md`); only LLM01 is named here.
