import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ROLE_SLUGS } from '../src/config/security.js';
import {
  emailFrontendUrlForRole,
  passwordResetUrlForRole,
} from '../src/config/emailFrontendUrls.js';
import { env } from '../src/config/env.js';

describe('email frontend URLs', () => {
  it('sends students and staff to different app origins', () => {
    const student = emailFrontendUrlForRole(ROLE_SLUGS.STUDENT);
    const instructor = emailFrontendUrlForRole(ROLE_SLUGS.INSTRUCTOR);
    const admin = emailFrontendUrlForRole(ROLE_SLUGS.ADMIN);
    const superAdmin = emailFrontendUrlForRole(ROLE_SLUGS.SUPER_ADMIN);

    assert.equal(
      student,
      (env.EMAIL_STUDENT_FRONTEND_URL || env.EMAIL_FRONTEND_URL || env.FRONTEND_BASE_URL).replace(/\/$/, '')
    );
    assert.ok(instructor);
    assert.equal(admin, superAdmin);
    assert.notEqual(student, instructor);
  });

  it('builds a role-specific password reset path', () => {
    const token = 'abc123';
    const studentLink = passwordResetUrlForRole(ROLE_SLUGS.STUDENT, token);
    const instructorLink = passwordResetUrlForRole(ROLE_SLUGS.INSTRUCTOR, token);

    assert.match(studentLink, /\/reset-password\?token=abc123$/);
    assert.match(instructorLink, /\/reset-password\?token=abc123$/);
    assert.notEqual(studentLink, instructorLink);
  });
});
