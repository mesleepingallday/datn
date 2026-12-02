# 2. Assistant LLM provider: provider-neutral client, Gemini free tier first, tool use instead of text-to-SQL

Date: 2026-12-02

## Status

Accepted. Supersedes the "Sonnet 5.5 for chat" line in `docs/superpowers/specs/2026-11-25-mvp-design.md`.

## Context

The MVP spec chose Sonnet 5.5 for the chat assistant. That needs a paid Anthropic API key, and the project has no payment card. We need an LLM that is free to call, handles Vietnamese, and supports function calling and streaming, without tying the app to one vendor. The assistant must never invent train times: every fact has to come from the timetable data.

## Decision

1. **Gemini via a Google AI Studio free-tier API key is the first provider.** It needs no card and supports function calling and streaming. The model name comes from the `GEMINI_MODEL` env var, with no hardcoded default, so a model can be swapped (or retired by Google) without a code change.

2. **The server talks to the LLM through a provider-neutral `LlmClient` interface.** Adding Claude or Ollama later means writing one adapter. Nothing else changes.

3. **The LLM never writes SQL. It calls five typed tools:** `search_trains`, `get_train`, `get_station`, `nearest_stations`, `booking_link`. The tools run the same query code as the REST API, so the assistant and the app always agree and times come from the database, not from the model.

4. **A scripted fake `LlmClient` is used in tests and in a future demo replay.** They run with no network and no cost.

5. **The server is stateless.** The app sends the conversation (capped number of turns) with each request. The server stores no chat history.

## Considered options

- **NVIDIA auto-ontology-eval (text-to-SQL).** A Python evaluation harness that needs an LLM API and pgvector. It scores text-to-SQL, it is not a chatbot, and model-written SQL can return wrong times. Rejected.
- **Claude API.** Best fit with the original spec, but needs a paid key. Rejected for now; possible later as an adapter.
- **Local Ollama model on the laptop (RTX 3060 6GB).** Free and offline, but weaker Vietnamese and tool calling at sizes that fit 6GB. Rejected for now; possible later as an adapter.

## Consequences

- Free-tier limits apply: low rate limits, and Google may use prompts for training. Prompts must not contain personal data; the tools take only stations, dates and train numbers.
- Free-tier quota can run out during a demo. A fake-client replay is the planned fallback (M3b); it does not exist yet.
- Tool use limits the assistant to what the five tools can answer. New question types need new tools.
