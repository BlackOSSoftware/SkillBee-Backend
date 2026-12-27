import { env } from './env.js';
import { ROLE_SLUGS } from './security.js';

function trimUrl(value) {
  return String(value || '').trim().replace(/\/$/, '');
}

function firstUrl(...values) {
  for (const value of values) {
    const url = trimUrl(value);
    if (url) return url;
  }
  return '';
}

/** Student app origin used in student emails and public learner links. */
export function studentEmailFrontendUrl() {
  return firstUrl(env.EMAIL_STUDENT_FRONTEND_URL, env.EMAIL_FRONTEND_URL, env.FRONTEND_BASE_URL);
}

/** Instructor console origin used in instructor emails. */
export function instructorEmailFrontendUrl() {
  return firstUrl(
    env.EMAIL_INSTRUCTOR_FRONTEND_URL,
    env.EMAIL_ADMIN_FRONTEND_URL,
    'http://localhost:3001'
  );
}

/** Admin / super-admin console origin used in staff emails. */
export function adminEmailFrontendUrl() {
  return firstUrl(
    env.EMAIL_ADMIN_FRONTEND_URL,
    env.EMAIL_INSTRUCTOR_FRONTEND_URL,
    'http://localhost:3001'
  );
}

/**
 * Role-specific app origin for transactional email links.
 * Students stay on the learner app. Instructors and admins use the staff console.
 */
export function emailFrontendUrlForRole(roleSlug) {
  if (roleSlug === ROLE_SLUGS.INSTRUCTOR) return instructorEmailFrontendUrl();
  if (roleSlug === ROLE_SLUGS.ADMIN || roleSlug === ROLE_SLUGS.SUPER_ADMIN) {
    return adminEmailFrontendUrl();
  }
  return studentEmailFrontendUrl();
}

export function passwordResetUrlForRole(roleSlug, rawToken) {
  const base = emailFrontendUrlForRole(roleSlug);
  if (!base || !rawToken) return '';
  return `${base}/reset-password?token=${encodeURIComponent(rawToken)}`;
}
