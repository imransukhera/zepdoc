import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passwordErrors, passwordRequirements } from '../src/app/features/auth/cognito-password.ts';

for (const [password, expected] of [
  ['verylongfixture!1', ['Add an uppercase letter.']],
  ['VERYLONGFIXTURE!1', ['Add a lowercase letter.']],
  ['FixturePassword!', ['Add a number.']],
  ['FixturePassword1', ['Add a supported special character.']],
  ['Short!1', ['Use at least 15 characters.']],
  ['abc', ['Use at least 15 characters.', 'Add an uppercase letter.', 'Add a number.', 'Add a supported special character.']],
  ['Fixture Password1', []],
  ['FixturePassword\\1', []],
  [' FixturePassword!1', ['Remove leading or trailing whitespace and line breaks.']],
]) {
  test(`reports ${expected.join(' ') || 'a valid password'}`, () => assert.deepEqual(passwordErrors(password), expected));
}

test('checklist updates from incomplete to complete', () => {
  assert.equal(passwordRequirements('Abc').filter(rule => rule.met).length, 2);
  assert.ok(passwordRequirements('FixturePassword!1').every(rule => rule.met));
});
