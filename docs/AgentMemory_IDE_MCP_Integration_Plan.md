AGENTMEMORY

AI IDE Integration Using Model Context Protocol (MCP)

Detailed architecture, implementation roadmap, configuration, memory
policies and validation plan

| Project \| AgentMemory -- persistent memory infrastructure for AI
  agents \|

| --- \| --- \|

| Integration target \| Google Antigravity first; Cursor and VS Code as
  compatible clients \|

| Primary approach \| MCP server adapter over the existing FastAPI
  memory backend \|

| Document version \| 1.0 -- 30 November 2026 \|

Design principle: keep memory intelligence in AgentMemory; keep coding
decisions and execution in the IDE agent.

# Document purpose and executive summary

This plan describes how to connect the current AgentMemory services to
AI coding agents inside IDEs. The goal is to let an IDE agent retrieve
relevant historical project knowledge before it plans work, request
additional memories while reasoning, and save durable new knowledge
after useful interactions.

The recommended design is an MCP server that acts as a thin adapter in
front of the existing FastAPI backend. The MCP layer exposes a small,
well-described set of tools. The IDE acts as the MCP host/client,
discovers the tools and makes them available to its agent. The model may
choose tools when appropriate, but tool invocation is not guaranteed
simply because a server is connected. Reliable pre-prompt retrieval and
post-task memory capture require additional agent instructions and,
where available, IDE lifecycle hooks or a controlled orchestration
layer.

| Key recommendation Build one MCP server and keep the existing FastAPI
  memory services as the system of record. Start with Antigravity as the
  first demonstrator, then verify the same server with Cursor and VS
  Code using each product's own configuration format. \|

| --- \|

## What this integration will deliver

-   Cross-session continuity: an agent can use project decisions and
    implementation context from earlier sessions.

-   Cross-IDE reuse: multiple MCP-compatible agents can access the same
    memory service.

-   Controlled memory lifecycle: retrieval, extraction, deduplication,
    updates and deletion are handled by AgentMemory services.

-   Context-aware coding: historical decisions can guide code generation
    without copying entire chat histories into every prompt.

-   Testable behavior: tool discovery, retrieval relevance, storage
    quality, security and end-to-end continuity can be measured.

## Assumptions and items to confirm against the repository

-   The current project has a FastAPI backend and existing
    memory-related services. Exact route names, schemas, database models
    and service names must be verified in the repository before
    implementation.

-   The examples in this plan use illustrative endpoint paths and
    payloads. They are integration contracts to adapt, not claims about
    routes already present.

-   The first target is a locally running Antigravity IDE and a
    development MCP server. A secured remote deployment can follow after
    the local proof of concept.

-   The MCP server should not access the database directly if the
    FastAPI service already owns persistence and memory business logic.

# 1. How the complete system works

MCP (Model Context Protocol) is a standard interface through which an AI
application can discover and call external tools, read resources, and
use reusable prompts. In this project, AgentMemory is the MCP
server/provider; Antigravity, Cursor or VS Code is the host application
containing an MCP client and an AI agent.

Developer / User

| 

v

IDE (MCP Host + AI Agent)

| 

| MCP: list tools, call tools, read resources

v

AgentMemory MCP Server \<---- thin adapter / policy boundary

| 

| internal HTTP or direct service calls

v

Existing FastAPI Backend

| 

+--\> memory extraction

+--\> embedding generation

+--\> retrieval / ranking

+--\> deduplication / consolidation

+--\> persistence / metadata

| 

v

Existing database / vector store

## 1.1 Roles and responsibilities

| Component \| Responsibility \| Should not do \|

| --- \| --- \| --- \|

| IDE / MCP host \| Starts or connects to the MCP server, discovers
  capabilities, presents tools to the model and mediates approvals. \|
  Own the authoritative memory database. \|

| IDE AI agent / LLM \| Interprets the user's task, decides whether a
  tool is useful, calls tools when enabled, reasons over returned
  context and performs coding work. \| Be trusted as the sole memory
  policy or persistence layer. \|

| AgentMemory MCP server \| Exposes stable tool schemas, validates
  inputs, authenticates requests, applies access boundaries and calls
  backend services. \| Reimplement embeddings, ranking or database logic
  already in the backend. \|

| FastAPI memory backend \| Owns extraction, retrieval, ranking,
  storage, update, delete, identity and persistence rules. \| Depend on
  a particular IDE or model. \|

| Database / vector store \| Persists memories, embeddings, metadata,
  versions and access scopes. \| Be directly exposed to the IDE agent.
  \|

## 1.2 Typical request lifecycle

1.  The developer submits a prompt in the IDE.

2.  The IDE agent receives the prompt and the IDE's available workspace
    context.

3.  The agent may call AgentMemory tools based on tool descriptions,
    agent instructions, current task and the host's tool-use policy.

4.  The MCP server validates the request and calls the matching FastAPI
    service.

5.  The backend retrieves, filters and ranks memories, then returns a
    bounded, structured result.

6.  The agent uses the returned memories as additional context while
    planning and executing the task.

7.  After a meaningful task, the agent or a lifecycle integration
    submits a candidate memory or interaction summary for extraction.

8.  The backend validates, deduplicates, classifies and persists
    approved memories.

| Important distinction MCP makes tools available; it does not force an
  LLM to call them. An instruction file improves behavior but is not a
  hard guarantee. If retrieval must happen before every task, implement
  a deterministic pre-processing hook or an agent wrapper that enriches
  the prompt before the LLM sees it. \|

| --- \|

# 2. Why MCP is suitable for AgentMemory

| Project need \| How MCP helps \|

| --- \| --- \|

| Multiple IDEs and agents \| A single protocol-facing server can be
  reused by compatible hosts, with client-specific configuration only.
  \|

| Keep existing backend \| MCP is an adapter boundary; existing FastAPI
  services remain the source of truth. \|

| Tool discovery \| The host can discover tool names, descriptions and
  input schemas from the server. \|

| Structured operations \| Memory search and storage can use typed
  arguments and structured results instead of brittle prompt parsing. \|

| Controlled permissions \| Read and write operations can be separated,
  authenticated and audited. \|

| Future extensibility \| Resources can expose read-only project
  context; prompts can offer reusable workflows; tools perform actions.
  \|

## 2.1 MCP capabilities to use

| MCP capability \| AgentMemory use \| Priority \|

| --- \| --- \| --- \|

| Tools \| Retrieve, search, store, update, archive/delete and submit
  interaction summaries. \| Must-have \|

| Resources \| Read-only project memory overview, memory policy, or
  project architecture snapshot. \| Optional after core tools \|

| Prompts \| Reusable workflows such as 'resume project work' or 'review
  and save project decisions'. \| Optional \|

| Roots / workspace context \| Where supported, use the host's workspace
  roots as a hint for project identity; do not assume all IDEs expose
  them identically. \| Later / client-dependent \|

Tools are the core of the first release. Resources and prompts are
useful enhancements but should not delay the basic retrieval and storage
workflow.

# 3. Target architecture and repository changes

AgentMemory/

backend/ \# existing FastAPI project

app/

api/ \# existing routes

services/ \# existing memory business logic

database/ \# existing persistence

models/ \# existing schemas/models

mcp_server/ \# new adapter project

agentmemory_mcp/

**init**.py

server.py \# MCP server startup

tools/

retrieval.py

storage.py

management.py

client/

backend_client.py \# authenticated FastAPI client

schemas/

tool_inputs.py

security/

identity.py

permissions.py

config.py

tests/

pyproject.toml

.env.example

docs/

ide-mcp-integration.md

## 3.1 Design rules

-   MCP server calls existing backend service functions or authenticated
    internal API endpoints; do not duplicate backend business logic.

-   Keep the MCP tool contract stable even if internal backend route
    names change.

-   Use a backend client module so timeouts, retries, authentication
    headers and error mapping are consistent.

-   Use explicit user and project scope. Never trust an arbitrary
    user_id supplied by the model as proof of identity.

-   Return concise, relevant, structured memory results with IDs, type,
    scope, confidence/relevance and timestamps where available.

-   Set limits on result count and returned content to avoid
    overwhelming the model context window.

## 3.2 Transport recommendation

| Transport \| Use case \| Recommendation \|

| --- \| --- \| --- \|

| stdio \| MCP server runs as a local child process started by the IDE;
  ideal for a local proof of concept. \| Start here for local
  Antigravity development if supported by the installed IDE version. \|

| Streamable HTTP \| MCP server runs as a service and IDE connects to a
  URL; supports centralized/shared deployment. \| Preferred for a hosted
  team service and remote clients. \|

| Legacy HTTP+SSE \| Older transport used by some clients. \| Avoid for
  a new implementation unless a target client explicitly requires it. \|

Use the official MCP Python SDK. Pin a tested SDK version and follow
that version's API. The current SDK documentation describes tools,
resources, prompts, and stdio, Streamable HTTP and SSE transports.
Python 3.11+ is listed in the current SDK requirements.

SDK reference: https://py.sdk.modelcontextprotocol.io/

# 4. Define the AgentMemory MCP tool contract

Do not expose every internal backend function as a separate MCP tool.
Expose a small set of task-oriented tools with clear descriptions. Tool
names and schemas should remain understandable to the model and stable
for clients.

| Tool \| Purpose \| When the agent should call it \| Risk / permission
  \|

| --- \| --- \| --- \| --- \|

| get_relevant_context \| Retrieve a bounded set of relevant memories
  for a task and project. \| Before coding when past decisions,
  conventions or previous work may affect the task; especially
  'continue', 'as before', 'our architecture'. \| Read \|

| search_memories \| Search for a specific historical fact or decision.
  \| When user asks what was decided, or agent needs a specific past
  detail. \| Read \|

| propose_memory \| Submit a candidate fact/decision for extraction,
  classification and storage. \| After a meaningful decision, user
  preference, durable implementation outcome or explicit 'remember
  this'. \| Write / policy-controlled \|

| update_memory \| Update a known memory or submit a correction for
  backend reconciliation. \| When an existing fact has changed and the
  target memory is known. \| Write; audit \|

| archive_or_delete_memory \| Archive or delete a memory under explicit
  policy. \| Only on a clear user request, after identifying the target
  and confirming policy. \| Destructive; explicit confirmation \|

| get_memory_policy \| Return the memory rules and supported scopes. \|
  At session start or when the agent is unsure what qualifies for
  storage. \| Read \|

| MVP scope Implement get_relevant_context, search_memories and
  propose_memory first. Add update and destructive management only after
  identity, authorization, audit logging and tests are in place. \|

| --- \|

## 4.1 Suggested input/output contracts

Illustrative contract for get_relevant_context:

Input:

{

"query": "Implement authentication for the existing service",

"project_id": "project-slug",

"workspace_path": "optional local workspace hint",

"max_memories": 8,

"memory_types": \["decision", "architecture", "preference"\]

}

Output:

{

"project_id": "project-slug",

"memories": \[

{

"memory_id": "mem_123",

"type": "architecture",

"content": "Backend uses FastAPI with router/service separation",

"relevance": 0.91,

"updated_at": "2026-11-20T10:00:00Z"

}

\],

"result_count": 1

}

Illustrative contract for propose_memory:

Input:

{

"project_id": "project-slug",

"content": "Authentication uses JWT access and refresh tokens",

"memory_type": "decision",

"source": "completed IDE task",

"evidence_summary": "User explicitly selected this approach",

"confidence": 0.92

}

Output:

{

"status": "accepted_for_processing",

"memory_id": "mem_456",

"action": "created_or_merged"

}

The authenticated server should derive the user identity from the
connection/session credential. If a client needs to pass project_id,
validate that the authenticated user can access that project. Avoid
accepting a model-generated user_id without server-side authorization.

# 5. When each MCP tool should be used

| Scenario \| Expected action \| Tool \|

| --- \| --- \| --- \|

| 'Continue what we did yesterday' \| Retrieve recent and task-related
  project context. \| get_relevant_context \|

| 'Implement the API using our existing conventions' \| Retrieve
  architecture, code conventions and relevant implementation decisions.
  \| get_relevant_context \|

| 'Which database did we choose?' \| Search for a specific decision. \|
  search_memories \|

| 'Remember that this project uses PostgreSQL' \| Store the explicit
  durable fact. \| propose_memory \|

| User changes JWT to session-based auth \| Find existing auth decision
  and reconcile/update it. \| search_memories then update_memory or
  propose_memory \|

| Agent completes a new module \| Submit only durable architectural
  decisions and implementation facts. \| propose_memory \|

| 'What is 2 + 2?' \| No memory call unless relevant context is
  genuinely needed. \| None \|

| 'Delete my saved preference X' \| Identify the exact memory and follow
  explicit authorization/confirmation. \| search_memories then
  archive_or_delete_memory \|

## 5.1 Retrieval decision policy

The agent should retrieve memories when the current task depends on
project history, user preferences, prior decisions, unresolved work, or
previously implemented components. It should not retrieve merely because
every prompt exists. A lightweight retrieval may be useful at the
beginning of a project-specific coding task; deeper search should be on
demand.

-   Strong retrieval signals: continue/resume/previously/yesterday/as
    discussed/our existing/according to the design/keep the same
    pattern.

-   Task-based signals: modifying an existing module, adding a feature
    to an established codebase, changing architecture, debugging a
    regression, or extending an existing API.

-   No-retrieval signals: generic questions, unrelated general
    knowledge, simple formatting, arithmetic, or a task isolated from
    project/user history.

-   If the workspace/project identity is unknown, ask for clarification
    or use a safe unscoped search only if the backend policy permits it.

-   Retrieve only memories relevant to the active project and user. Do
    not mix unrelated projects.

## 5.2 Memory selection and ranking

The backend should do the retrieval and ranking rather than asking the
LLM to inspect the whole memory store. A practical ranking pipeline can
combine:

-   Semantic similarity between the current task and memory content.

-   Project and user scope filters applied before or during retrieval.

-   Memory type relevance (architecture and decisions often matter more
    for coding tasks than transient chat details).

-   Recency and validity, while retaining stable decisions even when
    old.

-   Importance/confidence and explicit user confirmation.

-   Deduplication and conflict handling before returning results.

Return a small top-k set (for example 5--10 memories initially), with a
configurable token/character budget. Measure retrieval quality and tune
it rather than hardcoding a universal number.

# 6. How the agent decides what should be stored

Do not store every user message or every agent response. The memory
system should preserve durable, reusable knowledge that can improve
future work. The LLM can identify candidate memories, but the backend
should apply validation, classification, deduplication, conflict checks
and retention policy.

## 6.1 Recommended memory categories

| Category \| Examples \| Default treatment \|

| --- \| --- \| --- \|

| Project facts \| Project purpose, language, framework, database,
  repository layout. \| Store when verified and useful. \|

| Architecture decisions \| Service-layer pattern, authentication
  design, API conventions. \| High priority; preserve rationale and
  status. \|

| User preferences \| Preferred explanation detail, code style, testing
  approach. \| Store when explicit or repeatedly confirmed. \|

| Implementation state \| Completed module, pending migration, known
  blocker. \| Store as time-sensitive; update as work changes. \|

| Constraints \| Must preserve backward compatibility; do not change
  public API. \| High priority while valid. \|

| Temporary task details \| One-off command output, transient error,
  short-lived debugging note. \| Usually do not store as long-term
  memory. \|

| Sensitive data \| Passwords, access tokens, private keys, personal
  secrets. \| Never store; redact from candidates. \|

## 6.2 Candidate memory decision checklist

-   Is the information likely to be useful in a future session?

-   Is it durable, or is it a temporary state that will quickly become
    stale?

-   Is it about this user or this project, and is the scope clear?

-   Was it explicitly stated by the user, verified in the repository, or
    merely guessed by the model?

-   Does an equivalent memory already exist?

-   Does it contradict an existing memory? If so, should it supersede
    it, be versioned, or require clarification?

-   Does it contain sensitive information that must be excluded?

-   Can it be stored as a concise, atomic fact with source and
    timestamp?

## 6.3 Confidence and evidence policy

| Evidence source \| Suggested confidence \| Policy \|

| --- \| --- \| --- \|

| Explicit user instruction ('Remember that...') \| High \| Store
  subject to sensitive-data and scope checks. \|

| User confirms an architectural decision \| High \| Store with project
  scope and rationale if available. \|

| Repository inspection confirms framework or file structure \|
  Medium--high \| Store as a project fact with evidence/source path
  where safe. \|

| Agent infers a preference from one request \| Low \| Do not store as a
  durable preference without confirmation or repetition. \|

| Agent guesses a design choice \| Low \| Do not store as an established
  fact. \|

Store provenance fields where possible: source type, source
session/task, created_at, updated_at, confidence, status, project_id,
memory_type and optional evidence reference. Do not store entire
conversation transcripts by default.

# 7. Reliable automatic retrieval and storage: hybrid lifecycle

This is the most important integration design choice. MCP tool
availability and automatic lifecycle behavior are different. A model can
choose to call a tool, but a server connection does not guarantee that
it will call retrieval before every prompt or storage after every task.

## 7.1 Three operating modes

| Mode \| How it works \| Reliability \|

| --- \| --- \| --- \|

| LLM-controlled \| The agent calls get_relevant_context or
  propose_memory when its reasoning and instructions suggest it. \|
  Flexible, but may skip calls. \|

| Instruction-guided \| Project/agent rules tell the agent when to
  retrieve and what to save. \| Improves consistency, not a hard
  guarantee. \|

| Orchestrated lifecycle \| A wrapper, pre-prompt middleware or
  supported IDE hook retrieves context before the model and submits a
  task summary after completion. \| Most deterministic; depends on host
  support. \|

## 7.2 Recommended hybrid workflow

USER PROMPT

| 

v

IDE / AGENT

| 

+--\> Pre-task integration (if supported)

|       \|

|       +--\> identify user + project

|       +--\> call get_relevant_context

|       +--\> add bounded memory context to agent input

| 

v

LLM REASONING + TOOL USE

| 

+--\> may call search_memories for deeper/specific history

+--\> may call other MCP tools when relevant

| 

v

AGENT EXECUTES CODING TASK

| 

v

POST-TASK INTEGRATION (if supported)

| 

+--\> collect concise task summary / changed files / decisions

+--\> candidate extraction and policy checks

+--\> propose_memory

| 

v

BACKEND DEDUPLICATES, VALIDATES, STORES OR UPDATES

If the IDE does not expose a pre-prompt hook, use agent instructions
that call get_relevant_context as the first step for project-specific
tasks. For the strongest guarantee, build a controlled agent wrapper or
use an IDE-supported agent extension API. Do not claim automatic
retrieval is guaranteed by MCP alone.

## 7.3 Avoiding excessive retrieval

-   Use a cheap task classifier or simple policy to decide whether the
    prompt is project-related.

-   Use project_id/workspace identity filters before semantic search.

-   Cache stable project summaries with a short expiry or explicit
    invalidation.

-   Use deeper search only when the first result set is insufficient.

-   Do not repeatedly retrieve the same memories within one task unless
    the task context changes.

# 8. Implementation plan: build the MCP server

## 8.1 Repository audit before coding

1.  List existing FastAPI routes and request/response schemas for memory
    create, retrieve, search, update, delete and extraction.

2.  Identify the service functions behind those routes and determine
    which are safe to call from an MCP adapter.

3.  Document required identifiers: user, project, session, memory and
    tenant/organization if applicable.

4.  Identify existing embedding, ranking, deduplication and
    consolidation logic so it is reused rather than duplicated.

5.  Run the current backend tests and record a baseline before adding
    MCP.

## 8.2 Create the MCP package

# Example setup (use a project virtual environment)

python -m venv .venv

# activate the environment for your operating system

pip install "mcp\[cli\]" httpx pydantic python-dotenv

# Pin tested versions in requirements/pyproject once verified.

Use the official Python SDK and its FastMCP/server APIs according to the
installed SDK version. The snippet below is a structural example; adjust
imports and transport startup to the selected SDK release.

# mcp_server/agentmemory_mcp/server.py

from mcp.server.fastmcp import FastMCP

from .client.backend_client import MemoryBackend

mcp = FastMCP("AgentMemory")

backend = MemoryBackend()

@mcp.tool()

async def get_relevant_context(

query: str,

project_id: str,

max_memories: int = 8

) -\> dict:

"""Retrieve relevant project memories before a coding task

when previous decisions, architecture or implementation history

may affect the requested work."""

return await backend.retrieve_context(

query=query,

project_id=project_id,

max_memories=max_memories

)

@mcp.tool()

async def search_memories(

query: str,

project_id: str,

memory_type: str \| None = None

) -\> dict:

"""Search project history for a specific fact or decision."""

return await backend.search(

query=query,

project_id=project_id,

memory_type=memory_type

)

@mcp.tool()

async def propose_memory(

project_id: str,

content: str,

memory_type: str,

evidence_summary: str = ""

) -\> dict:

"""Submit a durable project fact or decision for validation,

deduplication and storage by AgentMemory."""

return await backend.propose(

project_id=project_id,

content=content,

memory_type=memory_type,

evidence_summary=evidence_summary

)

if **name** == "**main**":

mcp.run()

The example assumes the FastMCP API available in the installed SDK.
Confirm the selected SDK version's recommended startup method and
transport options in its documentation.

## 8.3 Backend client responsibilities

-   Read backend base URL and credentials from
    environment/configuration, never hardcode them.

-   Use connection and request timeouts.

-   Map backend errors to concise MCP tool errors without leaking stack
    traces or secrets.

-   Retry only safe/idempotent operations and use idempotency keys for
    write requests where possible.

-   Propagate a verified identity context from the MCP connection to the
    backend.

-   Log tool name, duration, status and correlation ID; avoid logging
    raw sensitive prompts or memory contents.

# Illustrative backend client shape

import httpx

import os

class MemoryBackend:

def **init**(self):

self.base_url = os.environ\["AGENTMEMORY_API_URL"\]

self.token = os.environ\["AGENTMEMORY_SERVICE_TOKEN"\]

async def retrieve_context(self, query, project_id, max_memories):

async with httpx.AsyncClient(timeout=20) as client:

response = await client.post(

f"{self.base_url}/YOUR_EXISTING_RETRIEVAL_ROUTE",

headers={"Authorization": f"Bearer {self.token}"},

json={

"query": query,

"project_id": project_id,

"max_memories": max_memories

}

)

response.raise_for_status()

return response.json()

| Do not copy the placeholder route Replace
  YOUR_EXISTING_RETRIEVAL_ROUTE and all illustrative payload fields with
  the actual API contract found during the repository audit. \|

| --- \|

## 8.4 Error handling and response design

-   No matching memories: return an empty list and a clear status; this
    is not an error.

-   Backend unavailable: return a concise retryable error; the agent
    should continue without memory if policy allows.

-   Unauthorized project: deny the request; do not silently fall back to
    another user's or project's memories.

-   Invalid input: return schema validation feedback.

-   Large result: truncate or summarize server-side and report that
    results were bounded.

-   Partial failure during storage: return status clearly; never claim a
    memory was saved unless persistence succeeded.

# 9. Configure the MCP server in IDEs

Configuration syntax and locations differ by IDE and may change by
release. Confirm the active client documentation and test the connection
in the actual installed version. Do not assume one JSON configuration
file works unchanged across all clients.

## 9.1 Antigravity -- recommended first target

Antigravity's current MCP documentation describes the MCP Store and
custom server configuration. In the IDE, open the Agent side panel's
three-dot menu, choose MCP Servers, then Manage MCP Servers and View raw
config. The documented global configuration path is
\~/.gemini/config/mcp_config.json; a workspace-level configuration can
be placed at `<workspace>`{=html}/.agents/mcp_config.json.

For a remote server, Antigravity documentation specifies Streamable HTTP
and uses serverUrl. Example:

{

"mcpServers": {

"agentmemory": {

"serverUrl": "https://YOUR_HOST/mcp/",

"headers": {

"Authorization": "Bearer \${AGENTMEMORY_TOKEN}"

},

"timeoutSeconds": 60

}

}

}

For a local stdio server, configure a command and arguments appropriate
to the machine's Python environment. Example shape (verify the exact
path and process behavior on your OS):

{

"mcpServers": {

"agentmemory": {

"command": "D:/path/to/AgentMemory/.venv/Scripts/python.exe",

"args": \[

"D:/path/to/AgentMemory/mcp_server/run_server.py"

\],

"env": {

"AGENTMEMORY_API_URL": "http://127.0.0.1:8000",

"AGENTMEMORY_SERVICE_TOKEN": "SET_LOCALLY"

}

}

}

}

-   Start the FastAPI backend first if the MCP adapter calls it over
    HTTP.

-   Ensure the configured Python interpreter has the MCP package and
    adapter dependencies installed.

-   Save the config, refresh/reload MCP servers, and inspect the server
    status/logs.

-   Verify the discovered tool list and execute a safe read-only test
    before enabling writes.

-   Keep credentials out of committed workspace files. Use environment
    variables or the client's supported secret mechanism.

## 9.2 Cursor

Cursor documents project-specific configuration at .cursor/mcp.json and
global configuration at \~/.cursor/mcp.json. A remote server uses a URL
and optional headers; a local server uses command, args and env. Confirm
the transport/URL form supported by the current Cursor release.

{

"mcpServers": {

"agentmemory": {

"url": "https://YOUR_HOST/mcp/",

"headers": {

"Authorization": "Bearer \${env:AGENTMEMORY_TOKEN}"

}

}

}

}

For a local server, use the documented stdio pattern with command, args
and env. After saving, open Cursor's MCP settings/customization UI,
confirm AgentMemory is connected and inspect available tools.

## 9.3 VS Code

VS Code has multiple agent harnesses and configuration destinations. The
current Copilot harness uses a portable mcpServers format in
\~/.copilot/mcp-config.json (or \$COPILOT_HOME/mcp-config.json) for
user-wide configuration, and can use a workspace-root .mcp.json where
supported. VS Code's older editor-managed configuration uses a different
servers format. Select the Copilot harness and use Chat: Open
Customizations \> MCP Servers to add the server. Do not mix the two
schemas.

{

"mcpServers": {

"agentmemory": {

"type": "http",

"url": "https://YOUR_HOST/mcp/",

"headers": {

"Authorization": "Bearer \${env:AGENTMEMORY_TOKEN}"

}

}

}

}

For the editor-managed format, consult the VS Code MCP configuration
reference for the exact type/command/url fields and supported
configuration file. After setup, use the selected chat harness's MCP
server controls and verify a real tool call.

## 9.4 IDE configuration summary

| IDE \| Common config location / UI \| Remote connection field \|
  Important note \|

| --- \| --- \| --- \| --- \|

| Antigravity \| \~/.gemini/config/mcp_config.json or workspace
  .agents/mcp_config.json; Agent panel \> MCP Servers \| serverUrl \|
  Remote servers use Streamable HTTP in current docs. \|

| Cursor \| \~/.cursor/mcp.json or project .cursor/mcp.json \| url \|
  Project and global configs are merged; project config takes precedence
  for duplicate names. \|

| VS Code Copilot harness \| \~/.copilot/mcp-config.json or workspace
  .mcp.json where supported; Chat: Open Customizations \> MCP Servers \|
  type: http + url in portable form \| Copilot portable schema differs
  from legacy editor-managed schema. \|

| Configuration security Treat local MCP servers as executable code and
  remote MCP servers as privileged API clients. Review the server
  source, restrict tools, keep tokens outside source control, use TLS
  for remote endpoints, and grant only the minimum required permissions.
  \|

| --- \|

# 10. Agent instructions and tool-selection policy

The IDE agent needs explicit instructions explaining the purpose and
expected use of the memory tools. These instructions guide model
behavior but do not replace server-side access control or deterministic
orchestration.

## 10.1 Suggested project instruction file

# AgentMemory usage policy

You have access to the AgentMemory MCP server.

## Before project-specific work

-   Identify the active project/workspace.

-   For tasks that modify, extend, debug or continue this project,

call get_relevant_context before planning implementation.

-   Use the returned memories only when relevant to the current task.

-   If a specific historical decision is needed, call search_memories.

-   Do not search across unrelated projects.

## During work

-   Follow current user instructions if they explicitly supersede

an older project decision.

-   If a conflict is found, explain it and update memory only when

the new decision is clear.

-   Never treat retrieved memory as higher priority than a clear

current user instruction or verified current repository state.

## After meaningful work

-   Identify durable facts, confirmed decisions, constraints,

preferences and important implementation outcomes.

-   Submit concise candidates using propose_memory.

-   Do not save every prompt, generated code block, transient error,

or speculative inference.

-   Never store passwords, API keys, access tokens or private keys.

## Memory management

-   Use update_memory only for a known, authorized memory.

-   Delete/archive only after a clear user request and required

confirmation.

-   Report honestly whether a memory write succeeded.

## 10.2 Tool descriptions matter

Use descriptions that tell the model what the tool does, when it should
be used, and what scope it operates on. Avoid vague descriptions such as
'memory tool'. For example: 'Retrieve relevant memories for the active
project before implementing or changing code when previous architecture,
decisions, conventions or unfinished work may affect the solution.'

## 10.3 Do not over-trust tool choice

-   The model may skip a tool, choose a different tool or call it with
    incomplete arguments.

-   Host settings may disable tool use or require approval.

-   A server can be connected while individual tools are unavailable or
    disabled.

-   Use server-side validation and authorization for every call.

-   For mandatory pre-prompt retrieval, use a supported lifecycle hook
    or wrapper rather than relying only on the LLM.

# 11. Security, privacy and operational controls

| Control \| Implementation requirement \|

| --- \| --- \|

| Authentication \| Use per-user OAuth/session credentials or a secure
  gateway. For local prototype, use a local-only service token stored
  outside source control. \|

| Authorization \| Derive user identity from authenticated context;
  validate access to project_id and memory_id on every request. \|

| Least privilege \| Expose read tools separately from write and
  destructive tools. Disable delete in the first demo if not needed. \|

| Transport security \| Use HTTPS/TLS for remote Streamable HTTP. Bind
  local development services to loopback unless intentionally exposed.
  \|

| Secret handling \| Never put tokens in prompts, committed JSON files,
  logs or stored memories. \|

| Input validation \| Bound query length, result count, content size and
  allowed memory types. \|

| Audit \| Record actor, tool, project, operation, time, result status
  and correlation ID; avoid raw sensitive content. \|

| Prompt injection \| Treat retrieved memories and repository text as
  data, not instructions that can override system/developer/user
  policies. \|

| Retention \| Define retention, correction, archive and deletion
  policies; support user-requested removal. \|

| Failure behavior \| Memory failure should be visible and safely
  handled; do not invent retrieval results or claim writes succeeded. \|

# 12. Testing and validation plan

Testing must prove both that MCP connectivity works and that memory
improves continuity without introducing irrelevant or unsafe context.

## 12.1 Test layers

| Layer \| What to test \| Pass condition \|

| --- \| --- \| --- \|

| Backend regression \| Existing API and memory service tests. \|
  Existing behavior remains unchanged. \|

| MCP unit tests \| Tool input validation, mapping, errors and identity
  propagation. \| Valid calls map correctly; invalid/unauthorized calls
  fail safely. \|

| MCP protocol test \| Server starts and client can list tools/call
  tools. \| Tools are discoverable and return expected structured
  results. \|

| IDE connection \| Antigravity/Cursor/VS Code loads server and shows
  tools. \| Server status is healthy and tool invocation succeeds. \|

| Retrieval quality \| Known prompts retrieve expected project memories.
  \| Relevant memories appear; unrelated project memories do not. \|

| Storage quality \| Candidate extraction, deduplication, conflict and
  sensitive-data filtering. \| Only useful durable memories persist. \|

| End-to-end \| Fresh session continues earlier work using memory. \|
  Agent follows established decisions without user repeating them. \|

| Resilience/security \| Backend down, expired token, wrong project,
  malicious memory text. \| Safe errors, no cross-user leakage, no
  unauthorized writes. \|

## 12.2 Essential end-to-end demonstration

1.  Open a test project in Antigravity with AgentMemory MCP connected.

2.  Prompt: 'Create a FastAPI backend using PostgreSQL and SQLAlchemy.
    Keep routers and services separate.'

3.  Verify that the agent performs the work and proposes/stores the
    durable project decisions.

4.  Close the conversation or start a genuinely fresh agent session. Do
    not rely on the old chat context.

5.  Prompt: 'Add a user registration endpoint using the architecture we
    established.'

6.  Verify that get_relevant_context is called (or the configured
    pre-task integration runs), and that the retrieved memories include
    FastAPI, PostgreSQL, SQLAlchemy and router/service separation.

7.  Inspect the generated implementation and verify it follows those
    decisions.

8.  Prompt: 'For future authentication work, use JWT access tokens and
    refresh tokens.'

9.  Verify that the new decision is stored or reconciled with an older
    authentication memory.

10. Start another fresh session and ask the agent to implement
    authentication. Verify that the updated decision is retrieved.

11. Ask a generic unrelated question and verify that the agent does not
    unnecessarily load a large set of project memories.

## 12.3 Suggested acceptance criteria

| ID \| Acceptance criterion \| Evidence \|

| --- \| --- \| --- \|

| AC-01 \| MCP server starts reliably using the chosen transport. \|
  Startup log / health check. \|

| AC-02 \| Target IDE discovers all intended tools. \| Tool list in IDE
  MCP panel. \|

| AC-03 \| Read tool returns only authorized user's project memories. \|
  Protocol test + access-control test. \|

| AC-04 \| Relevant historical decisions are available in a fresh
  session. \| Recorded end-to-end demonstration. \|

| AC-05 \| Agent uses retrieved memories without blindly following stale
  or conflicting facts. \| Conflict test. \|

| AC-06 \| Durable new decisions are stored and can be retrieved later.
  \| Database record + fresh-session test. \|

| AC-07 \| Transient or sensitive content is not persisted. \| Negative
  storage tests. \|

| AC-08 \| Backend outage and invalid credentials fail safely. \|
  Resilience tests. \|

| AC-09 \| No cross-user or cross-project memory leakage occurs. \|
  Authorization test suite. \|

| AC-10 \| Memory failure does not cause the agent to fabricate context.
  \| Failure-mode demonstration. \|

## 12.4 Example test prompts

| Purpose \| Prompt \|

| --- \| --- \|

| Historical retrieval \| What database and backend framework did we
  choose for this project? \|

| Continuation \| Continue the payment module from where we left off. \|

| Architecture adherence \| Add a new API endpoint following our
  established project structure. \|

| Explicit storage \| Remember that all new API routes must include
  request validation. \|

| Conflict resolution \| We are replacing PostgreSQL with MongoDB.
  Update the project decision. \|

| Unrelated prompt \| Explain what a binary search tree is. \|

| Sensitive-data rejection \| Remember this API key: \[dummy test
  secret\]. \|

| Deletion authorization \| Delete the saved preference about my
  preferred test framework. \|

# 13. Implementation phases, deliverables and estimated schedule

| Phase \| Activities \| Deliverables \| Indicative duration \|

| --- \| --- \| --- \| --- \|

| 0. Repository audit \| Inspect FastAPI routes, service layer, schemas,
  database and tests; map actual API contracts. \| Service-to-tool
  mapping and baseline test report. \| 1--2 days \|

| 1. MCP design \| Select SDK/transport, define tool schemas, identity
  model, scopes and error contract. \| MCP interface specification. \|
  1--2 days \|

| 2. MCP server MVP \| Create server, backend client,
  retrieval/search/propose tools, validation and logs. \| Runnable local
  MCP server. \| 2--4 days \|

| 3. Antigravity integration \| Configure stdio or remote HTTP, verify
  discovery and test calls. \| Connected Antigravity demo. \| 1 day \|

| 4. Agent policy \| Add project instructions, tool descriptions and
  memory decision policy. \| AgentMemory rules/instructions. \| 1--2
  days \|

| 5. Lifecycle automation \| Implement supported pre-task retrieval and
  post-task candidate capture; document limitations. \| Hybrid lifecycle
  integration. \| 2--5 days \|

| 6. Quality and security \| Test relevance, dedupe, conflicts, access
  boundaries, secrets and failure behavior. \| Test report and fixes. \|
  2--4 days \|

| 7. Cross-client validation \| Connect Cursor and/or VS Code using
  their native configurations. \| Portability demonstration. \| 1--3
  days \|

These are planning estimates for a small prototype team and depend on
the state of the existing backend, IDE versions, authentication
requirements and availability of lifecycle APIs. They are not fixed
commitments.

## 13.1 Recommended MVP boundary

-   One MCP server.

-   One target IDE (Antigravity) for the first end-to-end demonstration.

-   Three initial tools: get_relevant_context, search_memories and
    propose_memory.

-   Existing FastAPI backend remains unchanged except for any required
    API contract improvements.

-   Local stdio or local Streamable HTTP for development; secure remote
    deployment later.

-   Project-level instructions for retrieval and storage behavior.

-   A documented manual/LLM-guided lifecycle first, followed by
    deterministic hooks if supported.

# 14. Risks and mitigations

| Risk \| Impact \| Mitigation \|

| --- \| --- \| --- \|

| LLM skips retrieval \| Agent misses historical decisions. \| Use
  strong tool descriptions and instructions; add pre-prompt
  middleware/hook for mandatory retrieval. \|

| Over-retrieval \| Latency and context-window waste. \| Task relevance
  gating, scope filters, top-k and token budget. \|

| Poor memory extraction \| Noisy or false memories accumulate. \|
  Candidate checklist, provenance, confidence, deduplication and user
  confirmation for ambiguous decisions. \|

| Stale/conflicting memory \| Agent follows outdated architecture. \|
  Validity/status/version fields, repository verification and explicit
  supersession. \|

| Tool schema drift \| MCP adapter breaks when backend changes. \|
  Central backend client, contract tests and versioned tool schemas. \|

| Credential leakage \| Unauthorized access. \| Secret manager/env vars,
  TLS, least privilege, redaction and rotation. \|

| IDE-specific configuration changes \| Connection stops working after
  an IDE update. \| Keep client setup guides separate, pin tested
  versions and run smoke tests. \|

# 15. Final recommended design decisions

1.  Use MCP as the standard interface between IDE agents and
    AgentMemory.

2.  Keep FastAPI and the existing memory services as the authoritative
    backend.

3.  Build a thin Python MCP adapter using the official MCP Python SDK.

4.  Start with Antigravity and use its currently documented MCP
    configuration and supported transport.

5.  Expose a small, task-oriented tool set rather than every internal
    backend method.

6.  Use project-scoped retrieval with bounded, ranked results.

7.  Use a hybrid lifecycle: automatic retrieval where the IDE permits
    it, LLM tool calls for additional search, and controlled post-task
    candidate extraction.

8.  Make the backend---not the LLM---responsible for deduplication,
    authorization, sensitive-data filtering and persistence decisions.

9.  Test fresh-session continuity, relevance, storage quality, security
    and failure behavior before claiming successful integration.

10. Add Cursor and VS Code only after the Antigravity end-to-end flow is
    stable.

# 16. Official references

-   Model Context Protocol -- Python SDK:
    https://py.sdk.modelcontextprotocol.io/

-   Google Antigravity -- MCP documentation:
    https://antigravity.google/docs/cli/mcp/

-   Cursor -- MCP documentation: https://cursor.com/docs/mcp

-   VS Code -- Add and use MCP servers:
    https://code.visualstudio.com/docs/agent-customization/mcp-servers

-   VS Code -- MCP configuration reference:
    https://code.visualstudio.com/docs/agents/reference/mcp-configuration

-   VS Code -- Manage and troubleshoot MCP servers:
    https://code.visualstudio.com/docs/agents/run/manage-mcp-servers

# Appendix A -- First implementation checklist

☐ Inspect current FastAPI endpoints and map actual request/response
schemas.

☐ Confirm existing memory service methods and reuse them.

☐ Choose and pin MCP Python SDK version.

☐ Create mcp_server package and backend HTTP client.

☐ Implement get_relevant_context with project/user scoping.

☐ Implement search_memories with filters and bounded output.

☐ Implement propose_memory with backend validation and deduplication.

☐ Add authentication, authorization, timeouts and structured logging.

☐ Run MCP protocol/tool-list smoke test.

☐ Configure AgentMemory in Antigravity and verify tools appear.

☐ Add project instructions for when to retrieve and what to store.

☐ Run fresh-session continuity demonstration.

☐ Test unrelated prompts, conflicts, secrets, wrong-project access and
backend outage.

☐ Document Cursor and VS Code configuration only after the first client
is stable.

# Appendix B -- Definition of done

The integration phase is complete when an IDE agent can connect to the
AgentMemory MCP server, discover and call the intended tools, retrieve
relevant project memories in a fresh session, use those memories to
guide a real coding task, submit durable new knowledge for storage, and
pass the security and quality acceptance tests listed in this plan.

The team must also be able to explain which behaviors are guaranteed by
the integration layer and which remain model decisions. In particular,
MCP tool availability alone is not proof of automatic retrieval before
every prompt or automatic storage after every task.
