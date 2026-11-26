# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + TypeScript + Vite + Tailwind CSS, React Router, Axios, Recharts, Lucide React icons (user-specified). Frontend lives in `frontend/`. Backend (planned, not yet built): Python FastAPI, PostgreSQL + pgvector, MongoDB.

## Users

- **Primary right now:** the student team presenting to their project mentor. The mentor needs to understand, in a live walkthrough on a laptop/projector, what AgentMemory does and why its adaptive memory governance differs from a plain vector store.
- **Product users (from the PRD):** AI agent developers, software development teams and research teams. They inspect, search, monitor and manage the memories their agents store and retrieve.

## Product Purpose

AgentMemory is agent-agnostic, persistent, adaptive memory infrastructure for AI agents. Agents propose candidate memories through MCP or REST. The Memory Engine validates, classifies, scores, embeds, deduplicates, resolves conflicts and decides what to persist. Retrieval combines semantic similarity with importance, recency, confidence and access frequency. Memory Observatory is the web dashboard where people inspect all of this.

Success for this surface: the mentor leaves understanding the lifecycle and adaptive ranking, and every screen is fully working on demo data.

## Positioning

"The agent proposes. AgentMemory governs the memory lifecycle." A plain vector database only stores and returns embeddings. AgentMemory governs whether a memory is accepted, how it ranks, when it is superseded, and who may see it (personal vs shared project scope).

## Operating Context

The main use is a live, guided mentor demo built around one scenario: the project "AgentMemory Platform Development", in which Developer A's Coding Agent stores the database architecture, Developer B's Frontend Agent retrieves it, Developer C's Testing Agent stores a bug fix that another agent reuses, and an architecture update supersedes an older memory.

## Capabilities and Constraints

- Nine modules (PRD FR-13): Overview, Memory Explorer, Semantic Search, Projects, AI Agents, Retrieval Traces, Memory Lifecycle, Analytics, Settings.
- Ranking formula: FinalScore = w1·Similarity + w2·Importance + w3·Recency + w4·Confidence + w5·AccessFrequency, with configurable weights.
- Lifecycle: Candidate → Validated → Active → Updated → Superseded / Consolidated / Decayed / Deleted.
- MCP tools: memory_store, memory_search, memory_get, memory_update, memory_delete, memory_consolidate, memory_feedback. REST: /v1/memories endpoints.
- The backend is not connected yet. All data is demonstration data and must be labeled as such. Health indicators must not imply live connectivity.

## Evidence on Hand

- `AgentMemory_PRD.md` is the only source document.
- There are no real metrics, users or benchmarks yet. Evaluation numbers (Precision@K, Recall@K, MRR) shown in the UI are illustrative demo figures and must be labeled that way.
- Personas use invented names (user-confirmed).

## Product Principles

1. Explain the mechanism: every score shown can be broken down into its parts.
2. Be honest about state: demo data is always labeled as demo data.
3. Keep personal and shared scope visibly distinct.
4. Make one coherent scenario traceable across every screen.
