/**
 * graphql.js
 *
 * Queries the Cloudflare GraphQL Analytics API for month-to-date
 * bandwidth (edgeResponseBytes) and total HTTP requests.
 */

const CF_GRAPHQL_ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';

const USAGE_QUERY = `
  query GetUsage($zoneTag: String!, $start: Time!) {
    viewer {
      zones(filter: { zoneTag: $zoneTag }) {
        httpRequestsAdaptiveGroups(
          limit: 1
          filter: { datetime_geq: $start }
        ) {
          sum {
            edgeResponseBytes
          }
          count
        }
      }
    }
  }
`;

/**
 * Returns the ISO-8601 datetime string for midnight on the 1st of the current month (UTC).
 */
function startOfMonth() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/**
 * Fetches month-to-date bandwidth and request counts from the Cloudflare GraphQL API.
 *
 * @param {object} env  - Worker environment bindings
 * @returns {{ bandwidthBytes: number, requests: number }}
 */
export async function fetchUsage(env) {
  const response = await fetch(CF_GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.CF_API_TOKEN}`,
    },
    body: JSON.stringify({
      query: USAGE_QUERY,
      variables: {
        zoneTag: env.CF_ZONE_ID,
        start: startOfMonth(),
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`GraphQL HTTP error: ${response.status} ${response.statusText}`);
  }

  const result = await response.json();

  // Surface GraphQL-level errors clearly
  if (result.errors?.length) {
    throw new Error(`GraphQL errors: ${JSON.stringify(result.errors)}`);
  }

  const zone = result.data?.viewer?.zones?.[0];
  if (!zone) {
    throw new Error('No zone data returned. Check that CF_ZONE_ID is correct.');
  }

  const groups = zone.httpRequestsAdaptiveGroups ?? [];
  const bandwidthBytes = groups.reduce((acc, g) => acc + (g.sum?.edgeResponseBytes ?? 0), 0);
  const requests       = groups.reduce((acc, g) => acc + (g.count ?? 0), 0);

  return { bandwidthBytes, requests };
}
