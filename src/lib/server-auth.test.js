import assert from "node:assert/strict";
import test from "node:test";
import { assertSameOrigin, requireStaffRole } from "./server-auth.js";

function makeRequest({ origin, host = "localhost:3001", protocol = "http:", fetchSite }) {
  const headers = new Map([
    ["host", host],
    ["origin", origin],
    ["sec-fetch-site", fetchSite],
  ].filter(([, value]) => value));

  return {
    headers: { get: name => headers.get(name.toLowerCase()) || null },
    nextUrl: { protocol },
  };
}

test("accepts a browser origin matching the request host when Next binds to 0.0.0.0", () => {
  const request = makeRequest({ origin: "http://localhost:3001" });
  assert.doesNotThrow(() => assertSameOrigin(request));
});

test("rejects origins that do not match the request host", () => {
  const request = makeRequest({ origin: "https://attacker.example" });
  assert.throws(() => assertSameOrigin(request), /Cross-origin requests are not allowed/);
});

test("rejects cross-site requests that omit the Origin header", () => {
  const request = makeRequest({ fetchSite: "cross-site" });
  assert.throws(() => assertSameOrigin(request), /Cross-origin requests are not allowed/);
});

test("uses the forwarded protocol for requests behind TLS proxies", () => {
  const request = makeRequest({
    origin: "https://shop.example",
    host: "shop.example",
    protocol: "https:",
  });
  assert.doesNotThrow(() => assertSameOrigin(request));
});

test("technical control passes staff authorization checks across sections", () => {
  const user = { staffRoles: [{ role: "technical_control" }] };
  assert.doesNotThrow(() => requireStaffRole(user, "catalog_reviewer"));
  assert.doesNotThrow(() => requireStaffRole(user, "finance_approver"));
});

test("regular staff roles remain restricted to their assigned permissions", () => {
  const user = { staffRoles: [{ role: "support_agent" }] };
  assert.doesNotThrow(() => requireStaffRole(user, "support_agent"));
  assert.throws(() => requireStaffRole(user, "account_manager"), /do not have permission/);
});
