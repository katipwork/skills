---
name: ddd-go-scaffold
description: Scaffold new DDD/CQRS/Event Sourcing domains in Go monorepos. Use when the user wants to create a new bounded context, scaffold a domain, add an event-sourced aggregate, or replicate the project's domain pattern. Covers commands, events (with upcasting), aggregates, projections, queries, policies, Kafka consumers, HTTP handlers, CLI wiring, and the deep-module principle.
---

# DDD Go Scaffold

Scaffolds a complete DDD/CQRS/Event Sourcing domain in a Go workspace monorepo. Every domain follows the same 13-file pattern — 4 files with business logic (domain-specific), 9 files that are purely mechanical (copy + sed).

Reference implementations in this project:
- `domains/ordering/` — canonical example with all patterns
- `domains/inventory/` — cross-domain consumer example
- `domains/billing/` — minimal domain example

## Deep Module Invariant (NON-NEGOTIABLE)

Every package MUST hide complexity behind a small interface. The deletion test: remove the module and count the duplicated lines.

| Module | Interface methods | Lines hidden |
|--------|------------------|-------------|
| `eventstore` | Load, Append, AppendWithSnapshot (3) | ~200 |
| `outbox` | Append (1) | ~80 |
| `uow` | Execute (1) | ~120 |
| `cache` | Get, Set, Invalidate (3) | ~60 |
| `db` | Register (1) | ~300 |
| `cli` | New (1), Run (1) | ~200 |
| Aggregate | Handle (1) | All business rules |

NEVER put business logic outside the aggregate. Projections, policies, and HTTP handlers are stateless adapters.

## File Checklist (13 files per domain)

| # | File | Type | Customization |
|---|------|------|--------------|
| 1 | `commands.go` | DOMAIN | Command structs + marker interface |
| 2 | `events.go` | DOMAIN | Event structs + V1→V2 UnmarshalJSON upcasting |
| 3 | `aggregate.go` | DOMAIN | Handle(cmd)→[]Event, ApplyEvent, Snapshot |
| 4 | `aggregate_test.go` | DOMAIN | Pure tests (no I/O, no mocks) |
| 5 | `setup.go` | MECHANICAL | NewDomain wiring, ExecuteCommand adapter |
| 6 | `queries.go` | MECHANICAL | QueryHandler with read-through cache |
| 7 | `projections.go` | MECHANICAL | Stateless (event, DB) → updated projection row |
| 8 | `projection_consumer.go` | MECHANICAL | Routes own-domain events → projections |
| 9 | `kafka_consumer.go` | MECHANICAL | Cross-domain event → local command translation |
| 10 | `policies.go` | MECHANICAL | Pre-command DB validations + event-driven policies |
| 11 | `http_handler.go` | MECHANICAL | Gin handlers → ExecuteCommand or QueryHandler |
| 12 | `cmd/server/main.go` | MECHANICAL | Binary: cli.New() + runServer() |
| 13 | `migrations/001_event_store.up.sql`<br>`migrations/002_outbox.up.sql`<br>`migrations/003_projections.up.sql` | MECHANICAL | Schema: events, snapshots, outbox, projections |

## Workflow

### Step 1: Create the module

```bash
mkdir -p domains/<name>/cmd/server domains/<name>/migrations
```

Create `domains/<name>/go.mod`:
```
module github.com/company/ddd-monorepo/domains/<name>

go 1.22

require (
    github.com/company/ddd-monorepo/pkg v0.0.0
    github.com/gin-gonic/gin v1.9.0
    github.com/google/uuid v1.6.0
    github.com/lib/pq v1.10.9
    go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin v0.53.0
    go.opentelemetry.io/otel/trace v1.28.0
)

replace github.com/company/ddd-monorepo/pkg => ../../pkg
```

Add to `go.work`:
```
use ./domains/<name>
```

### Step 2: Commands

File: `domains/<name>/commands.go`

```go
package <name>

// ── Value objects ──────────────────────────────────────────────

// <Name>ID is a value object — equality by value, immutable.
// Wrapping the raw string prevents primitive obsession and makes
// domain intent explicit at the type level.
type <Name>ID string

func (id <Name>ID) String() string { return string(id) }

// New<Name>ID creates a validated <Name>ID.
// Called at the boundary (HTTP handler, Kafka consumer) to reject
// invalid input before it enters the domain.
// Uses %w so errors.Is(err, ErrEmpty<Name>ID) still matches.
func New<Name>ID(s string) (<Name>ID, error) {
	if s == "" {
		return "", fmt.Errorf("%w: got empty string", ErrEmpty<Name>ID)
	}
	return <Name>ID(s), nil
}

// Add corresponding sentinel error in aggregate.go:
//   ErrEmpty<Name>ID = &domainerror.Error{Code: "{{NAME}}_ID_EMPTY", Field: "{{name}}_id", Message: "..."}

// ── Command marker ─────────────────────────────────────────────

type Command interface {
    is<Name>Command()
}

// ── Commands ───────────────────────────────────────────────────

type DoSomething struct {
    ID   <Name>ID
    Data string
}
func (DoSomething) is<Name>Command() {}

// Add idempotency notes: "returns nil, nil if already done"
```

### Step 3: Events (with on-read upcasting)

File: `domains/<name>/events.go`

```go
package <name>

type Event interface {
    eventstore.Event
    is<Name>Event()
}

// Always create V2 even for the first version — makes the upcasting
// path exist from day one. If you don't need V2 yet, it's identical
// to what V1 would have been.
type SomethingHappenedV2 struct {
    ID       <Name>ID `json:"id"`
    NewField string  `json:"new_field"` // V2 addition
}

func (*SomethingHappenedV2) EventType() string { return "<name>.SomethingHappened" }
func (*SomethingHappenedV2) is<Name>Event()    {}

func (e *SomethingHappenedV2) UnmarshalJSON(data []byte) error {
    type v2 SomethingHappenedV2
    if err := json.Unmarshal(data, (*v2)(e)); err == nil {
        return nil
    }
    var v1 struct { ID string `json:"id"` }
    if err := json.Unmarshal(data, &v1); err != nil {
        return err
    }
    e.ID = <Name>ID(v1.ID)
    e.NewField = "" // default for V1→V2
    return nil
}
```

### Step 4: Aggregate (THE deep module)

File: `domains/<name>/aggregate.go`

This is where ALL business rules live. One entry point: `Handle(cmd)→[]Event`.

```go
package <name>

type <Name>State int
const (
    StateDraft <Name>State = iota
    StateDone
)

// ── Domain error (shared) ───────────────────────────────────────

// domainerror.Error is defined in pkg/domainerror/ — a single shared
// struct with Code, Field, Message. Each domain imports it to define
// its own sentinels. HTTP handlers use errors.As to unwrap it.
//
//   import "github.com/company/ddd-monorepo/pkg/domainerror"
//
//   var ErrEmpty<Name>ID = &domainerror.Error{
//       Code: "{{NAME}}_ID_EMPTY", Field: "{{name}}_id",
//       Message: "<name>: <name> ID must not be empty",
//   }
//
// ── Sentinel errors ─────────────────────────────────────────────

var (
	ErrAlreadyDone      = &domainerror.Error{Code: "ALREADY_DONE",      Message: "<name>: already done"}
	ErrInvalidTransition = &domainerror.Error{Code: "INVALID_TRANSITION", Message: "<name>: invalid state transition"}

	// Value object validation errors.
	ErrEmpty<Name>ID = &domainerror.Error{Code: "{{NAME}}_ID_EMPTY", Field: "{{name}}_id", Message: "<name>: <name> ID must not be empty"}
)

type <Name> struct {
    id      <Name>ID
    version int
    state   <Name>State
}

var _ eventstore.Aggregate = (*<Name>)(nil)

func New<Name>(id <Name>ID) *<Name> {
    return &<Name>{id: id, state: StateDraft}
}

func (a *<Name>) ID() string      { return a.id.String() }
func (a *<Name>) Version() int    { return a.version }

// Handle is the ONLY write entry point. No other public mutators.
func (a *<Name>) Handle(cmd Command) ([]eventstore.Event, error) {
    switch c := cmd.(type) {
    case DoSomething:
        return a.handleDoSomething(c)
    default:
        return nil, errors.New("<name>: unknown command type")
    }
}

func (a *<Name>) handleDoSomething(cmd DoSomething) ([]eventstore.Event, error) {
    if a.state != StateDraft {
        return nil, ErrAlreadyDone
    }
    return []eventstore.Event{
        &SomethingHappenedV2{ID: a.id, NewField: cmd.Data},
    }, nil
}

// ApplyEvent rebuilds state. Called during Load and after Handle.
func (a *<Name>) ApplyEvent(e eventstore.Event) error {
    switch e := e.(type) {
    case *SomethingHappenedV2:
        a.state = StateDone
        a.version++
    }
    return nil
}

// Snapshot + ApplySnapshot (always implement, even if empty).
func (a *<Name>) ApplySnapshot(data []byte) error {
    var snap <name>Snapshot
    json.Unmarshal(data, &snap)
    a.id = <Name>ID(snap.ID)
    a.version = snap.Version
    a.state = snap.State
    return nil
}

func (a *<Name>) Snapshot() ([]byte, error) {
    return json.Marshal(<name>Snapshot{ID: a.id.String(), Version: a.version, State: a.state})
}
```

**Idempotency rule**: return `nil, nil` (not an error) for duplicate commands. The UoW short-circuits when events are empty.

### Step 5: Tests

File: `domains/<name>/aggregate_test.go`

Uses `github.com/stretchr/testify` — `require` for fatal assertions, `assert` for non-fatal.

Five test patterns to cover for every command:
1. Happy path: command → correct event type and fields
2. Invalid transition: wrong state → error
3. Idempotent: apply event, send same command → 0 events, no error
4. Event sourcing rebuild: apply N events → correct version
5. Snapshot round-trip: snapshot → rebuild → re-snapshot → identical

```go
package <name>_test

import (
    "testing"

    "github.com/stretchr/testify/assert"
    "github.com/stretchr/testify/require"

    "github.com/company/ddd-monorepo/domains/<name>"
)

func TestDoSomething(t *testing.T) {
    agg := <name>.New<Name>(<name>.<Name>ID("id-1"))

    events, err := agg.Handle(<name>.DoSomething{ID: <name>.<Name>ID("id-1"), Data: "hello"})
    require.NoError(t, err)
    require.Len(t, events, 1)

    // Type check + cast pattern (IsType doesn't return the value).
    require.IsType(t, &<name>.SomethingHappenedV2{}, events[0])
    e := events[0].(*<name>.SomethingHappenedV2)
    assert.Equal(t, "hello", e.NewField)
}

func TestDoSomething_Idempotent(t *testing.T) {
    agg := <name>.New<Name>(<name>.<Name>ID("id-1"))

    _, err := agg.Handle(<name>.DoSomething{ID: <name>.<Name>ID("id-1")})
    require.NoError(t, err)
    require.NoError(t, agg.ApplyEvent(&<name>.SomethingHappenedV2{ID: <name>.<Name>ID("id-1")}))

    events, err := agg.Handle(<name>.DoSomething{ID: <name>.<Name>ID("id-1")})
    require.NoError(t, err)
    assert.Empty(t, events)
}

func TestDoSomething_InvalidTransition(t *testing.T) {
    agg := <name>.New<Name>(<name>.<Name>ID("id-1"))
    require.NoError(t, agg.ApplyEvent(&<name>.SomethingHappenedV2{ID: <name>.<Name>ID("id-1")}))

    _, err := agg.Handle(<name>.DoSomething{ID: <name>.<Name>ID("id-1")})
    require.Error(t, err)
}

func TestEventSourcing_RebuildState(t *testing.T) {
    agg := <name>.New<Name>(<name>.<Name>ID("id-1"))
    require.NoError(t, agg.ApplyEvent(&<name>.SomethingHappenedV2{ID: <name>.<Name>ID("id-1")}))
    assert.Equal(t, 1, agg.Version())
}

func TestSnapshot_RoundTrip(t *testing.T) {
    agg := <name>.New<Name>(<name>.<Name>ID("id-1"))
    require.NoError(t, agg.ApplyEvent(&<name>.SomethingHappenedV2{ID: <name>.<Name>ID("id-1")}))

    data, err := agg.Snapshot()
    require.NoError(t, err)

    agg2 := <name>.New<Name>(<name>.<Name>ID("id-1"))
    require.NoError(t, agg2.ApplySnapshot(data))
    assert.Equal(t, 1, agg2.Version())

    data2, err := agg2.Snapshot()
    require.NoError(t, err)
    assert.Equal(t, string(data), string(data2))
}
```

### Step 6: Domain wiring

File: `domains/<name>/setup.go`

```go
package <name>

type Domain struct {
    DB           *sql.DB
    Store        eventstore.EventStore
    Outbox       outbox.Outbox
    Registry     eventstore.Registry
    Poller       *messaging.Poller
    QueryHandler *QueryHandler
    UoW          *uow.UnitOfWork
}

func NewDomain(db *sql.DB, kafka messaging.Publisher, c cache.Cache, tracer trace.Tracer) *Domain {
    d := &Domain{DB: db, QueryHandler: &QueryHandler{DB: db, Cache: c}}

    d.Registry = eventstore.Registry{
        "<name>.SomethingHappened": func() eventstore.Event { return &SomethingHappenedV2{} },
    }

    baseStore := eventstore.NewPostgres(db, d.Registry, eventstore.Config{SnapshotFrequency: 100})
    d.Store = eventstore.NewTracingStore(baseStore, tracer)
    d.Outbox = outbox.NewPostgres(db)
    tracedKafka := messaging.NewTracingPublisher(kafka, tracer)
    d.Poller = messaging.NewPoller(db, tracedKafka)
    d.UoW = uow.New(db, d.Store, d.Outbox, tracer)
    return d
}

// ExecuteCommand is a THIN adapter. All complexity is in uow.Execute.
func (d *Domain) ExecuteCommand(ctx context.Context, cmd Command) ([]eventstore.Event, error) {
    streamID := extractStreamID(cmd)
    return d.UoW.Execute(ctx, streamID,
        func() eventstore.Aggregate { return New<Name>(streamID) },
        func(agg eventstore.Aggregate) ([]eventstore.Event, error) {
            return agg.(*<Name>).Handle(cmd)
        },
        func(events []eventstore.Event) ([]outbox.Record, error) {
            return d.eventsToOutboxRecords(events), nil
        },
    )
}

// streamIDer interface: implement on every command and event.
type streamIDer interface { streamID() string }

func (c DoSomething) streamID() string { return c.ID.String() }
// ... repeat for every command and event

func extractStreamID(cmd Command) string {
    if s, ok := cmd.(streamIDer); ok { return s.streamID() }
    return ""
}

func (d *Domain) eventsToOutboxRecords(events []eventstore.Event) []outbox.Record {
    // Marshal event → outbox.Record with Topic=e.EventType(), Key=u.UUID, Payload=json
    // Copy the pattern from domains/ordering/setup.go
}
```

### Step 7: Projections + Queries

**Projections** (`projections.go`): stateless (event, DB) → updated row. One method per event type.

```go
type <Name>Projection struct { DB *sql.DB }

func (p *<Name>Projection) OnSomethingHappened(ctx context.Context, msg messaging.Message) error {
    var e SomethingHappenedV2
    json.Unmarshal(msg.Payload, &e)
    _, err := p.DB.ExecContext(ctx,
        `INSERT INTO <name>_summaries (id, data, updated_at)
         VALUES ($1, $2, now()) ON CONFLICT (id) DO UPDATE SET data = $2, updated_at = now()`,
        e.ID.String(), e.NewField)
    return err
}
```

**Queries** (`queries.go`): read from projection tables with read-through cache.

```go
type QueryHandler struct {
    DB    *sql.DB
    Cache cache.Cache
}

func (q *QueryHandler) GetByID(ctx context.Context, id string) (*Summary, error) {
    // 1. Cache hit? return
    // 2. Cache miss → DB query → cache set → return
}
```

### Step 8: Consumers

**ProjectionConsumer** (`projection_consumer.go`): consumes OWN domain's topic, routes to projections.

```go
type ProjectionConsumer struct { domain *Domain; proj *<Name>Projection }

func (c *ProjectionConsumer) Handle(ctx context.Context, msg messaging.Message) error {
    switch msg.Headers["event_type"] {
    case "<name>.SomethingHappened":
        c.proj.OnSomethingHappened(ctx, msg)
        return c.invalidateCache(ctx, msg)
    }
    return nil
}
```

**KafkaEventConsumer** (`kafka_consumer.go`): consumes OTHER domains' topics, translates to local commands.

```go
func (c *KafkaEventConsumer) HandleOtherDomainEvent(ctx context.Context, msg messaging.Message) error {
    switch msg.Headers["event_type"] {
    case "otherdomain.EventName":
        var event struct { ID string `json:"id"` }
        json.Unmarshal(msg.Payload, &event)
        _, err := c.domain.ExecuteCommand(ctx, DoSomething{ID: <Name>ID(event.ID)})
        return err
    }
    return nil
}
```

### Step 9: HTTP handlers

File: `domains/<name>/http_handler.go`

Gin handlers that call ExecuteCommand (write) or QueryHandler (read). Map domain errors to HTTP status codes (422, 409, 500). See `domains/ordering/http_handler.go` for the exact pattern.

### Step 10: main.go

File: `domains/<name>/cmd/server/main.go`

```go
package main

import (
    "context"
    "github.com/company/ddd-monorepo/domains/<name>"
    "github.com/company/ddd-monorepo/pkg/cli"
    "github.com/company/ddd-monorepo/pkg/messaging"
)

func main() {
    cli.New(cli.Opts{
        Name:          "<name>",
        Description:   "<Name> domain service",
        MigrationsDir: "domains/<name>/migrations",
        Serve:         runServer,
    }).Run()
}

func runServer(ctx context.Context, deps cli.Dependencies) error {
    domain := <name>.NewDomain(deps.DB, deps.Kafka, nil, deps.Tracer)

    go func() { domain.Poller.Start(ctx) }()

    // Own-domain projection consumer
    projConsumer := messaging.NewKafkaConsumer(deps.Config.KafkaBrokers, "<name>.events", "<name>-projections")
    tracedProj := messaging.NewTracedConsumer(projConsumer, deps.Tracer)
    projHandler := <name>.NewProjectionConsumer(domain)
    go func() { tracedProj.Consume(ctx, projHandler.Handle) }()

    // Cross-domain consumers (one per external domain)

    // Gin HTTP server with otelgin middleware

    <-ctx.Done()
    // Graceful shutdown
}
```

### Step 11: Migrations

Split into separate files (one per concern):

**`domains/<name>/migrations/001_event_store.up.sql`**:
```sql
CREATE TABLE IF NOT EXISTS events (...) -- same schema as other domains
CREATE TABLE IF NOT EXISTS snapshots (...)
```

**`domains/<name>/migrations/002_outbox.up.sql`**:
```sql
CREATE TABLE IF NOT EXISTS outbox (...)
```

**`domains/<name>/migrations/003_projections.up.sql`**:
```sql
CREATE TABLE IF NOT EXISTS <name>_summaries (...) -- domain-specific projection
```

Optionally, `migrations/004_policy_tables.up.sql` for policy-specific tables.

Copy the DDL from `domains/ordering/migrations/` or `domains/inventory/migrations/`. The events, snapshots, and outbox tables are identical across domains.

### Step 12: Add to Makefile

```
run-<name>:
    cd domains/<name> && ... go run ./cmd/server serve

migrate-<name>:
    cd domains/<name> && ... go run ./cmd/server migrate --dir migrations
```

## Cross-Domain Communication Pattern

```
Domain A emits events → outbox table → Poller → Kafka topic "A.events"
    → Domain B's KafkaEventConsumer.HandleAEvent()
    → deserialize foreign event → translate to local command
    → domain.ExecuteCommand → aggregate.Handle → event store + outbox
```

The consumer is a pure adapter: deserialize → map → ExecuteCommand. No business logic.

## Wiring Order in main.go (INVARIANT)

The `cli` package handles this via `runServe`. If bypassing cli, the order is:
1. telemetry.Init
2. db.Register + sql.Open
3. messaging.NewKafkaPublisher
4. domain.NewDomain
5. Poller.Start (goroutine)
6. Own-domain projection consumer (goroutine)
7. Cross-domain consumers (goroutines)
8. Policies consumer (goroutine)
9. Gin HTTP server with otelgin middleware
10. signal.NotifyContext → graceful shutdown

## Guardrails

- **No business logic outside the aggregate**. If you write `if state == ...` in a projection, policy, or handler, move it to `aggregate.go`.
- **ExecuteCommand is always a thin adapter**. It delegates to `uow.Execute`. Never put tx logic there.
- **Projections are stateless**. `(event, DB) → updated row`. No if-else on business state.
- **Idempotency returns nil, nil**. Never return an error for a duplicate command.
- **Every event type must be in the Registry**. Missing types cause "unknown event type" at runtime.
- **Snapshot + ApplySnapshot always implemented**. Even if empty initially.
- **Upcasting on read**. Always deserialize into the latest version (V2). V1→V2 in UnmarshalJSON.
