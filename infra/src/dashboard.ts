import type { DashboardProps } from "@alchemy.run/axiom";

import { Array, pipe } from "effect";

import { operationField } from "@cs-grenade/observability/dependency";
import { outcomeField } from "@cs-grenade/observability/outcome";
import { requestDuration, requestFields } from "@cs-grenade/observability/policy";
import { fields, metrics, zeroCache } from "@cs-grenade/server/telemetry-names";
import { browser } from "@cs-grenade/web/browser-telemetry-names";

interface Datasets {
  readonly logs: string;
  readonly metrics: string;
}

const quoted = (name: string) => `\`${name}\``;

const chartsOf = (datasets: Datasets) => {
  const metric = (name: string) => `${quoted(datasets.metrics)}:${quoted(name)}`;
  const sumBy = (tags: ReadonlyArray<string>) =>
    `align to 5m using sum | group by ${pipe(tags, Array.map(quoted), Array.join(", "))} using sum`;
  const requests = `${metric(requestDuration)} | where \`axiom.histogram\` == "count"`;
  const percentilesOf = (name: string, { by }: { readonly by: string }) =>
    `${metric(name)} | bucket by ${quoted(by)} to 5m using interpolate_delta_histogram(0.75, 0.95)`;
  const countOf = (name: string, tags: ReadonlyArray<string>) => `${metric(name)} | ${sumBy(tags)}`;
  const mutationFailuresWhere = (condition: string, tags: ReadonlyArray<string>) =>
    `${metric(metrics.mutationFailures)} | where ${condition} | ${sumBy(tags)}`;

  return [
    {
      id: "requests",
      name: "Requests by service",
      type: "TimeSeries",
      query: { mpl: `${requests} | ${sumBy(["service.name"])}` },
    },
    {
      id: "server-errors",
      name: "5xx responses by route",
      type: "TimeSeries",
      query: {
        mpl: `${requests} | where ${quoted(requestFields.status)} >= "500" | ${sumBy(["service.name", requestFields.route])}`,
      },
    },
    {
      id: "request-duration",
      name: "Request duration by route, p75 and p95 (s)",
      type: "TimeSeries",
      query: { mpl: percentilesOf(requestDuration, { by: requestFields.route }) },
    },
    {
      id: "database-duration",
      name: "Database duration by operation, p75 and p95 (s)",
      type: "TimeSeries",
      query: { mpl: percentilesOf(metrics.databaseDuration, { by: operationField }) },
    },
    {
      id: "mutation-failures",
      name: "Mutation failures by error",
      type: "TimeSeries",
      query: {
        mpl: mutationFailuresWhere(`${quoted(fields.rejection)} == null`, [
          fields.mutation,
          requestFields.errorType,
        ]),
      },
    },
    {
      id: "mutation-refusals",
      name: "Mutation refusals by reason",
      type: "TimeSeries",
      query: {
        mpl: mutationFailuresWhere(`${quoted(fields.rejection)} != null`, [
          fields.mutation,
          fields.rejection,
        ]),
      },
    },
    {
      id: "browser-mutation-failures",
      name: "Browser mutation failures by error",
      type: "TimeSeries",
      query: { mpl: countOf(browser.metrics.mutationFailures, [requestFields.errorType]) },
    },
    {
      id: "query-failures",
      name: "Sync query failures by reason",
      type: "TimeSeries",
      query: {
        mpl: `${metric(metrics.syncFailures)} | where ${quoted(fields.syncKind)} == "QueryResponse" | ${sumBy([requestFields.errorType])}`,
      },
    },
    {
      id: "refused-connections",
      name: "Sync connection refusals",
      type: "TimeSeries",
      query: { mpl: countOf(metrics.refusedConnections, [fields.refusal]) },
    },
    {
      id: "cold-starts",
      name: "Wait for zero-cache by outcome, p75 and p95 (s)",
      type: "TimeSeries",
      query: { mpl: percentilesOf(zeroCache.metrics.readiness, { by: outcomeField }) },
    },
    {
      id: "container-starts",
      name: "zero-cache container starts",
      type: "TimeSeries",
      query: { mpl: countOf(zeroCache.metrics.starts, ["service.name"]) },
    },
    {
      id: "sync-connect-duration",
      name: "Sync connect time in the browser, p75 and p95 (s)",
      type: "TimeSeries",
      query: { mpl: percentilesOf(browser.metrics.sync, { by: browser.fields.syncPhase }) },
    },
    {
      id: "browser-exceptions",
      name: "Browser exceptions by error and page",
      type: "TimeSeries",
      query: {
        mpl: countOf(browser.metrics.exceptions, [requestFields.errorType, browser.fields.page]),
      },
    },
    {
      id: "largest-paint",
      name: "Largest Contentful Paint by page, p75 and p95 (s)",
      type: "TimeSeries",
      query: { mpl: percentilesOf(browser.metrics.LCP, { by: browser.fields.page }) },
    },
    {
      id: "interaction-delay",
      name: "Interaction to Next Paint by page, p75 and p95 (s)",
      type: "TimeSeries",
      query: { mpl: percentilesOf(browser.metrics.INP, { by: browser.fields.page }) },
    },
    {
      id: "layout-shift",
      name: "Cumulative Layout Shift by page, p75 and p95",
      type: "TimeSeries",
      query: { mpl: percentilesOf(browser.metrics.CLS, { by: browser.fields.page }) },
    },
    {
      id: "media-load-duration",
      name: "Media load time in the browser, p75 and p95 (s)",
      type: "TimeSeries",
      query: { mpl: percentilesOf(browser.metrics.media, { by: browser.fields.mediaInitiator }) },
    },
    {
      id: "problems",
      name: "Warnings and errors",
      type: "LogStream",
      query: {
        apl: `['${datasets.logs}'] | where severity_text in ("Warn", "Error", "Fatal") | sort by _time desc`,
      },
    },
  ] satisfies DashboardProps["dashboard"]["charts"];
};

const columns = 2;
const width = 6;
const height = 6;

export const dashboardOf = (name: string, datasets: Datasets): DashboardProps["dashboard"] => {
  const charts = chartsOf(datasets);

  return {
    name,
    // Axiom accepts only an empty owner from an API token; see node_modules/@alchemy.run/axiom/src/Dashboard.ts.
    owner: "",
    charts,
    layout: Array.map(charts, ({ id, type }, index) =>
      type === "LogStream"
        ? { i: id, x: 0, y: Math.ceil(index / columns) * height, w: columns * width, h: height }
        : {
            i: id,
            x: (index % columns) * width,
            y: Math.floor(index / columns) * height,
            w: width,
            h: height,
          },
    ),
    refreshTime: 60,
    schemaVersion: 2,
    timeWindowStart: "qr-now-24h",
    timeWindowEnd: "qr-now",
  };
};
