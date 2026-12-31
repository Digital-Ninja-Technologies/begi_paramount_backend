import test from "node:test";
import assert from "node:assert/strict";
import { SignupValidator } from "../modules/auth/validators/auth.validator";
import { PartnerCompany, RegistrationType } from "../modules/auth/models/auth.model";

const baseSignup = {
  name: "Ada Okafor",
  organization: "Begi Partners",
  phoneNumber: "+2348012345678",
  email: "ada@example.com",
  registrationType: RegistrationType.AGENT,
  acceptedReferralTerms: true,
};

test("signup accepts agent/referrer details and required terms consent", () => {
  for (const registrationType of Object.values(RegistrationType)) {
    const result = SignupValidator.safeParse({ ...baseSignup, registrationType });
    assert.equal(result.success, true);
  }
  assert.deepEqual(Object.values(PartnerCompany), ["BEGI_PARAMOUNT", "BFM", "BEGI_CLEAN", "GAVIKINA_ENERGY"]);
});

test("signup accepts an omitted password and validates one when provided", () => {
  assert.equal(SignupValidator.safeParse(baseSignup).success, true);
  assert.equal(SignupValidator.safeParse({ ...baseSignup, password: "secure123" }).success, true);
  assert.equal(SignupValidator.safeParse({ ...baseSignup, password: "123" }).success, false);
});

test("signup rejects missing phone number or referral terms consent", () => {
  assert.equal(SignupValidator.safeParse({ ...baseSignup, phoneNumber: undefined }).success, false);
  assert.equal(SignupValidator.safeParse({ ...baseSignup, acceptedReferralTerms: false }).success, false);
});
