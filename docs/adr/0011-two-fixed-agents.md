# 11. Two separate AI agents, no orchestrator and no framework

Date: 2026-12-24

## Status

Accepted. Extends ADR-0002 (the assistant) and ADR-0007 (news). The call log comes in a later PR.

## Context

Two features use an LLM: reading incident news and answering passengers. They differ in what goes wrong when the model is wrong. A wrong news reading is published to everyone with no person in between; a wrong answer is seen by one passenger, who can ask again. Both run on the free tier of the Gemini API, whose quota is counted per project and per model.

## Decision

1. **The LLM never creates data.** It turns an article into fields and tool results into sentences. Schedules, checks and database writes are code. There is no public source of train positions, so an LLM asked for one would invent it.
2. **The news agent takes fixed steps**: extract, code checks, a second independent reading, merge, publish. The model cannot choose, skip or repeat a step. It gets at most three calls per article: two, and one more when the first reading quoted a poor passage.
3. **Only the assistant chooses its steps**: which read-only tools to call, for at most 4 rounds.
4. **No agent above them.** The runner starts the news agent by the clock, and a passenger's message starts the assistant. They share the database and nothing else.
5. **No agent framework.** `LlmClient` (one method) and `runAgent` (one loop) are enough, and the scripted fake keeps the tests off the network.
6. **One Gemini model per agent, free tier only.** `GEMINI_MODEL_NEWS` is that of the news agent. News can wait for a slower model, the assistant cannot. No billing account is linked to the project. Without quota, news waits for the next sync and the assistant says it is busy; timetables and the map do not depend on either.

## Considered options

- **An orchestrating agent** that decides when to fetch news and passes findings to the assistant. It would spend quota on decisions a timer and a query already make, and its choices could not be tested as code.
- **LangChain or a similar framework.** It adds an abstraction over two small loops, and would have to be explained and kept up to date.
- **More API keys in one project** to get more quota. Quota belongs to the project, so this gives nothing.
- **Asking one model to extract and check in one call.** Cheaper, but in a trial of the checks with a model that was wrong on purpose, all 20 of 20 new bad sentences passed. A reading that does not see the first one's answers is a separate chance to refuse.

## Consequences

- An article that passes the checks costs two calls, or three after a second try, so the news agent's share of the quota has to be capped once both agents run all day.
- On the free tier, Google may use what is sent to improve its products, passengers' questions included. The privacy page has to say so.
- Each agent is measured on its own cases, with its own goal: no wrong publication for news, no invented time for the assistant.
