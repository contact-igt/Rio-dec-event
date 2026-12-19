import assert from "node:assert/strict";
import test from "node:test";
import { checkRegistrationRds, classifyRdsDiagnosticError, sanitizedRdsErrorCode } from "../src/diagnostics/check-registration-rds.ts";

test("classifyRdsDiagnosticError maps failures to sanitized categories", () => {
  assert.equal(classifyRdsDiagnosticError(new Error("Invalid Sydney RDS configuration")), "CONFIGURATION_ERROR");
  assert.equal(classifyRdsDiagnosticError(new Error("Invalid RDS CA bundle")), "CONFIGURATION_ERROR");
  assert.equal(classifyRdsDiagnosticError(Object.assign(new Error("auth failed"), { code: "28P01" })), "AUTHENTICATION_ERROR");
  assert.equal(classifyRdsDiagnosticError(Object.assign(new Error("cert mismatch"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" })), "TLS_ERROR");
  assert.equal(classifyRdsDiagnosticError(Object.assign(new Error("connect timeout"), { code: "ETIMEDOUT" })), "NETWORK_ERROR");
  assert.equal(classifyRdsDiagnosticError(new Error("Connection terminated unexpectedly")), "NETWORK_ERROR");
  assert.equal(classifyRdsDiagnosticError(new Error("unexpected db failure")), "DATABASE_ERROR");
});

test("sanitizedRdsErrorCode returns allowlisted codes across cause, AggregateError, and circular refs", () => {
  assert.equal(sanitizedRdsErrorCode(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })), "ETIMEDOUT");
  assert.equal(sanitizedRdsErrorCode(Object.assign(new Error("tls"), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" })), "DEPTH_ZERO_SELF_SIGNED_CERT");
  assert.equal(sanitizedRdsErrorCode(Object.assign(new Error("auth"), { code: "28P01" })), "28P01");

  const withCause = new Error("outer", { cause: Object.assign(new Error("inner"), { code: "ECONNREFUSED" }) });
  assert.equal(sanitizedRdsErrorCode(withCause), "ECONNREFUSED");

  const aggregate = new AggregateError([
    new Error("no code"),
    Object.assign(new Error("unreachable"), { code: "ENETUNREACH" }),
  ], "all failed");
  assert.equal(sanitizedRdsErrorCode(aggregate), "ENETUNREACH");

  assert.equal(sanitizedRdsErrorCode(Object.assign(new Error("non-allowlisted"), { code: "EACCES" })), "UNKNOWN");
  assert.equal(sanitizedRdsErrorCode(new Error("no code")), "UNKNOWN");

  const circular = {};
  circular.cause = circular;
  assert.equal(sanitizedRdsErrorCode(circular), "UNKNOWN");
});

test("checkRegistrationRds fails closed with CONFIGURATION_ERROR on empty env", async () => {
  const originalExitCode = process.exitCode;
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => {
    errors.push(args.map(String).join(" "));
  };
  try {
    await checkRegistrationRds({});
    assert.deepEqual(errors, ["CONFIGURATION_ERROR", "UNKNOWN"]);
    assert.equal(process.exitCode, 1);
  } finally {
    console.error = originalError;
    process.exitCode = originalExitCode;
  }
});
