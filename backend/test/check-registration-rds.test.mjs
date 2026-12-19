import assert from "node:assert/strict";
import test from "node:test";
import { checkRegistrationRds, classifyRdsDiagnosticError } from "../src/diagnostics/check-registration-rds.ts";

test("classifyRdsDiagnosticError maps failures to sanitized categories", () => {
  assert.equal(classifyRdsDiagnosticError(new Error("Invalid Sydney RDS configuration")), "CONFIGURATION_ERROR");
  assert.equal(classifyRdsDiagnosticError(new Error("Invalid RDS CA bundle")), "CONFIGURATION_ERROR");
  assert.equal(classifyRdsDiagnosticError(Object.assign(new Error("auth failed"), { code: "28P01" })), "AUTHENTICATION_ERROR");
  assert.equal(classifyRdsDiagnosticError(Object.assign(new Error("cert mismatch"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" })), "TLS_ERROR");
  assert.equal(classifyRdsDiagnosticError(Object.assign(new Error("connect timeout"), { code: "ETIMEDOUT" })), "NETWORK_ERROR");
  assert.equal(classifyRdsDiagnosticError(new Error("Connection terminated unexpectedly")), "NETWORK_ERROR");
  assert.equal(classifyRdsDiagnosticError(new Error("unexpected db failure")), "DATABASE_ERROR");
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
    assert.deepEqual(errors, ["CONFIGURATION_ERROR"]);
    assert.equal(process.exitCode, 1);
  } finally {
    console.error = originalError;
    process.exitCode = originalExitCode;
  }
});
