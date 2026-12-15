# Product usage data and diagnostics

ADCode Studio sends lightweight product usage events and relay connection traces to keep the app reliable and fast. Prompts, responses, file contents, and credentials are never included (unless you explicitly approve an [agent feedback](#agent-feedback) card with conversation text attached).

## Product usage events

Under **Settings → About**, **Share anonymous usage stats** controls product events for the selected server. Release builds send these events to ADCode at `adcode.bluethenics.com/v1/product/batch/` by default. ADCode counts active installations using a hashed installation ID. Events cover server starts, new threads, agent requests, tool use and feature use. They can include the provider, catalog model, request outcome, duration, release channel and token counts.

## Disable telemetry

- **Server / CLI**: Set `ADCODE_TELEMETRY_ENABLED=false` or `DO_NOT_TRACK=1` before starting (`DO_NOT_TRACK=1` takes precedence). CI environments (`CI`, `GITHUB_ACTIONS`, `GITLAB_CI`, `JENKINS_URL`) disable telemetry by default unless `ADCODE_TELEMETRY_ENABLED=true`.
- **Desktop app**. To stop both product events and **Help improve ADCode**, set `ADCODE_TELEMETRY_ENABLED=false` or `DO_NOT_TRACK=1` in the environment that launches ADCode and restart. You can also turn off the two switches separately.
- **Managed policy**: Administrators can set `"telemetry": false` in [managed policy](./managed-policy.md#other-capabilities) for servers and desktop apps.
- **Mobile app**: Toggle **Send crash reports** and **Send connection traces** separately in **Settings → About ADCode Studio → Diagnostics**.

## Help improve ADCode

In the desktop app, **Help improve ADCode** (**Settings → ADCode account**, on by default) sends the ADCode team:

- With your ADCode account: active time per day, when sessions start and end, milestones such as first launch, sign-in, first message and first applied edit (each at most once a day), and problems by kind, such as a failed CLI agent turn, a usage limit, a slow first answer, a crash or a failed update (at most 20 of each kind a day).
- ADCode stores daily counts of browser and computer tools, plus the model name, outcome and duration of requests to ADCode models, without your account ID.

None of this includes prompts, responses, code, file paths or project names. Turning off **Help improve ADCode** discards pending usage reports. It leaves the separate setting under **About** unchanged. A system opt-out or an organization policy that disables telemetry also disables this switch. Sponsored card receipts and feedback you choose to send are separate.

## Reports to the ADCode team

Open **Settings → ADCode account → Write to us** to send a report with your app version and operating system. Choose **Review diagnostics** to see a summary of the app and system architecture, updater and model service. You can copy it or save it as a JSON file. ADCode includes the summary only when you check **Include these diagnostics in my report**. To leave it out, uncheck the box or hide the preview before sending.

## Relay connection diagnostics

ADCode Connect sends connection timings, request paths, environment/thread IDs, and error types (no addresses, logs, or stack frames) to Axiom. Disabled by the server telemetry opt-outs above or by `ADCODE_OTEL_SDK_DISABLED` / `OTEL_SDK_DISABLED`.

## Agent feedback

Optional tool for agents to report ADCode Studio bugs or missing capabilities. Configure in **Settings → Labs → Agent feedback**:

- **Off** (default): Feedback tools and `adcode-studio feedback` are disabled.
- **When I ask**: Agents submit a report only when you ask, shown as an interactive approval card before anything leaves your machine.
- **Automatic**: Also sends minimal automated reports (problem kind + tool/command name only—no text or conversation) when an agent hits an ADCode tool failure; enables `adcode-studio feedback` CLI reporting (up to 10/hour).

Approval cards show exact payloads (expected/actual/workaround, turn outline with no text, and optional **Include the conversation** up to 16 KB). File paths, usernames, hostnames, git remotes, and secret-like strings are scrubbed before saving, and reports use one-off random IDs. Inspect local reports with `adcode-studio feedback list [--json]`.

## Agent activity for mobile notifications

**Settings → Sharing & access → Publish agent activity** sends project/thread titles, model names, and turn status to the ADCode Connect relay for [mobile notifications and live activities](./mobile-notifications.md). This is independent of telemetry—turn it off directly on the host if you don't want it.

## Export diagnostics to your own OpenTelemetry receiver

Open **Settings → Maintenance → Diagnostics** (per environment) and enter OTLP HTTP endpoints (e.g. `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to verify connectivity.

`ADCODE_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` env vars override saved settings (use `ADCODE_OTLP_HEADERS` / `ADCODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents for auth and protobuf). Saved endpoints are sent without headers (neither `ADCODE_OTLP_HEADERS` nor `OTEL_EXPORTER_OTLP_*HEADERS`). For a collector that needs auth headers, set its endpoint with `ADCODE_OTLP_*_URL` plus `ADCODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
