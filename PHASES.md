# Delivery Milestones

This roadmap implements the active Crystal MCP v1 plan. Detailed acceptance criteria are in [CRYSTAL_MCP_V1_PLAN.md](CRYSTAL_MCP_V1_PLAN.md).

Status refreshed 2026-10-20 from the [completion record](docs/v1-completion-2026-10-20.md). Sanitized real-report regression fixtures are excluded by user request. The [v2 editing plan](CRYSTAL_MCP_V2_PLAN.md) is in progress; the first local text/save-as slice is experimental and disabled by default.

## Milestone 0: Planning alignment

Status: Complete

- Establish Crystal MCP v1 as the active objective.
- Document the open-source/commercial boundary.
- Make stdio the first local worker transport.
- Defer the universal Report IR and generalized platform infrastructure.
- Replace stale planning and tracking documents.

## Milestone 1: `read_report` vertical slice

Status: Local vertical slice verified, including fresh npm-consumer discovery and unchanged real-report source hashes. Cleared fixtures are excluded; deployment-owner licensing confirmation remains external.

- Version the Node-to-worker protocol.
- Make the worker path configurable.
- Start and supervise the worker from Node.
- Validate allowed paths and tool inputs.
- Connect the MCP `read_report` handler to the worker.
- Validate and redact the returned report model.
- Map runtime, file, timeout, and worker errors.
- Add a mock-worker end-to-end test.
- Verify one real `.rpt` on a licensed Windows environment.

Definition of done: an external MCP client reads a real report and receives validated JSON without manually starting the worker.

## Milestone 2: Complete read-only extraction

Status: Implemented for the supported SDK surface, including added groups/sorts/selection/summaries/defaults/static formatting and explicit conditional-formatting warnings. Sanitized fixture matrix is excluded.

- Metadata and page settings.
- Data sources, tables, fields, joins, commands, and SQL.
- Parameters and formulas.
- Sections, groups, sorts, and selection formulas.
- Report objects, geometry, and supported formatting.
- Subreports and links.
- Summaries and running totals.
- Explicit warnings for unsupported or incomplete mappings.
- Golden JSON fixtures for representative report categories.

Definition of done: the supported extraction surface is accurate, stable, secret-safe, and regression-tested.

## Milestone 3: Intelligence layer

Status: Implemented and verified through deterministic acceptance questions, MCP integration and private real-report runs

- Dependency graph.
- Markdown documentation.
- In-report search.
- Multi-report deterministic search and incremental indexing.
- AI workflows for explaining report purpose, data lineage, parameters, and formulas.

Definition of done: an agent can answer representative business and maintenance questions using MCP outputs.

## Milestone 4: Setup and remote workers

Status: Local setup, authenticated HTTPS, portable stdio proxy and optional SCM launcher implemented. Real Windows HTTPS, native Linux MCP access and launcher console lifecycle verified; native macOS CI execution and actual target SCM/account deployment remain operational checks.

- `rip doctor` diagnostics.
- Crystal runtime and worker discovery.
- Local installation guidance or automation.
- Optional Windows service mode.
- Authenticated remote Windows worker transport.
- Linux/macOS host verification against the remote worker.

Definition of done: local Windows and remote cross-platform deployments use the same MCP contracts.

## Milestone 5: Safe editing

Status: Experimental local save-as/text slice implemented in a separate private build, with MCP preview/apply, SDK comparisons and operation recovery. Disabled by default; Community stays read-only. Formula/parameter/formatting edits and release qualification remain pending. See [experimental setup](docs/experimental-editing.md).

- Save-as by default.
- Formula updates.
- Parameter updates.
- Text-object updates.
- Narrow formatting updates.
- Reopen and read-after-write comparison.
- Recovery and backup behavior.

Definition of done: supported edits produce reopenable reports, preserve the source by default, and contain no unintended structural changes.

## Milestone 6: Template-based generation

Status: Future

- Approved template catalog.
- Crystal-oriented generation specification.
- Template binding and controlled modification.
- Reopen, validate, and render preview.
- Optional vision-assisted layout feedback.

Definition of done: an agent can generate useful reports from approved templates reproducibly.

## Milestone 7: Multi-engine platform

Status: Deferred

- Add a second report engine.
- Compare real common concepts and incompatibilities.
- Design a versioned Report IR from observed needs.
- Generalize plugin isolation, process management, and conversion workflows where evidence justifies them.

Definition of done: the second engine works without coupling the core to either vendor, and the shared model is based on tested interoperability requirements.
