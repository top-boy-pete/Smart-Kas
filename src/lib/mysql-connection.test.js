import assert from "node:assert/strict";
import test from "node:test";
import { getMysqlConnectionOptions } from "./mysql-connection.js";

test("enables certificate-verified TLS for TiDB strict connections", () => {
  const options = getMysqlConnectionOptions(
    "mysql://root:secret@gateway.example:4000/test?sslaccept=strict",
  );

  assert.equal(options.host, "gateway.example");
  assert.equal(options.port, 4000);
  assert.equal(options.database, "test");
  assert.equal(options.connectTimeout, 10000);
  assert.deepEqual(options.ssl, { rejectUnauthorized: true });
});

test("keeps local MySQL connections unencrypted unless requested", () => {
  const options = getMysqlConnectionOptions(
    "mysql://app:secret@localhost:3306/smart_kas",
  );

  assert.equal(options.ssl, undefined);
});

test("retains the existing ssl=true TLS option", () => {
  const options = getMysqlConnectionOptions(
    "mysql://app:secret@db.example:3306/smart_kas?ssl=true",
  );

  assert.deepEqual(options.ssl, { rejectUnauthorized: true });
});

test("rejects TLS modes that do not verify the server certificate", () => {
  assert.throws(
    () => getMysqlConnectionOptions("mysql://root:secret@db.example:4000/test?sslaccept=accept_invalid_certs"),
    /only sslaccept=strict/,
  );
});
