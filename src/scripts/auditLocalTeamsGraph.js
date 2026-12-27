/**
 * Graph configuration audit for isolated local testing.
 * Prints presence, identifiers, roles, and HTTP statuses only.
 * Never prints secrets or access tokens.
 *
 * Usage: npm run audit:local-teams
 */
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';

const REQUIRED_ROLES = [
  'Calendars.ReadWrite',
  'OnlineMeetings.ReadWrite.All',
  'OnlineMeetingRecording.Read.All',
  'OnlineMeetingArtifact.Read.All',
  'User.Read.All',
];

function assertIsolatedLocalTesting() {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') {
    throw new Error('Refusing Graph audit: SKILLBEE_LOCAL_TESTING is not true.');
  }
  assertLocalTestingDatabase(env.MONGODB_URI);
}

function present(value) {
  return Boolean(String(value || '').trim());
}

function decodeJwtPayload(token) {
  const payload = token.split('.')[1];
  if (!payload) throw new Error('Token payload missing');
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(normalized, 'base64').toString('utf8'));
}

async function graphGet(token, path) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 180) };
  }
  return { status: res.status, body };
}

async function graphSend(token, method, path, body) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { raw: text.slice(0, 180) };
  }
  return { status: res.status, body: parsed };
}

function applicationAccessPolicyWouldPass(status) {
  return status === 200;
}

function graphError(body) {
  return {
    code: body?.error?.code || null,
    message: body?.error?.message ? String(body.error.message).slice(0, 240) : null,
  };
}

async function main() {
  assertIsolatedLocalTesting();

  const config = {
    teamsEnabled: Boolean(env.TEAMS_ENABLED),
    tenantIdPresent: present(env.TEAMS_TENANT_ID),
    clientIdPresent: present(env.TEAMS_CLIENT_ID),
    clientSecretPresent: present(env.TEAMS_CLIENT_SECRET),
    organizerEmailPresent: present(env.TEAMS_ORGANIZER_EMAIL),
    organizerUserIdPresent: present(env.TEAMS_ORGANIZER_USER_ID),
  };

  if (!config.tenantIdPresent || !config.clientIdPresent || !config.clientSecretPresent) {
    console.log(JSON.stringify({ config, auth: { ok: false, reason: 'missing_credentials' } }, null, 2));
    process.exit(1);
  }

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(env.TEAMS_TENANT_ID)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.TEAMS_CLIENT_ID,
        client_secret: env.TEAMS_CLIENT_SECRET,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials',
      }),
    }
  );
  const tokenBody = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenBody.access_token) {
    console.log(
      JSON.stringify(
        {
          config,
          auth: {
            ok: false,
            status: tokenRes.status,
            error: tokenBody.error || null,
            errorDescription: tokenBody.error_description
              ? String(tokenBody.error_description).slice(0, 180)
              : null,
          },
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const claims = decodeJwtPayload(tokenBody.access_token);
  const roles = Array.isArray(claims.roles) ? claims.roles : [];
  const missingRoles = REQUIRED_ROLES.filter((role) => !roles.includes(role));
  const token = tokenBody.access_token;

  const auth = {
    ok: true,
    tenantMatches: claims.tid === env.TEAMS_TENANT_ID,
    clientMatches: claims.appid === env.TEAMS_CLIENT_ID || claims.azp === env.TEAMS_CLIENT_ID,
    audience: claims.aud || null,
    roles,
    missingRoles,
  };

  let organizerId = env.TEAMS_ORGANIZER_USER_ID || null;
  let organizer = { ok: false };
  if (env.TEAMS_ORGANIZER_EMAIL || organizerId) {
    const lookup = organizerId
      ? `/users/${encodeURIComponent(organizerId)}?$select=id,mail,userPrincipalName,accountEnabled,displayName`
      : `/users/${encodeURIComponent(env.TEAMS_ORGANIZER_EMAIL)}?$select=id,mail,userPrincipalName,accountEnabled,displayName`;
    const userRes = await graphGet(token, lookup);
    organizerId = userRes.body?.id || organizerId;
    organizer = {
      ok: userRes.status === 200 && Boolean(organizerId),
      status: userRes.status,
      accountEnabled: userRes.body?.accountEnabled ?? null,
      mailMatchesConfiguredEmail: env.TEAMS_ORGANIZER_EMAIL
        ? [userRes.body?.mail, userRes.body?.userPrincipalName]
            .filter(Boolean)
            .map((value) => String(value).toLowerCase())
            .includes(String(env.TEAMS_ORGANIZER_EMAIL).toLowerCase())
        : null,
      error: userRes.status === 200 ? null : graphError(userRes.body),
    };
  }

  let license = { ok: false };
  let calendarRead = { ok: false };
  let calendarWrite = { ok: false };
  let applicationAccessPolicy = { ok: false };

  if (organizerId) {
    const licenseRes = await graphGet(
      token,
      `/users/${encodeURIComponent(organizerId)}/licenseDetails`
    );
    const plans = (licenseRes.body?.value || []).flatMap((item) => item.servicePlans || []);
    const teamsPlans = plans.filter(
      (plan) =>
        /TEAMS/i.test(plan.servicePlanName || '') &&
        String(plan.provisioningStatus || '').toLowerCase() === 'success'
    );
    license = {
      ok: licenseRes.status === 200 && teamsPlans.length > 0,
      status: licenseRes.status,
      teamsPlanCount: teamsPlans.length,
      error: licenseRes.status === 200 ? null : graphError(licenseRes.body),
    };

    const calendarRes = await graphGet(
      token,
      `/users/${encodeURIComponent(organizerId)}/calendar?$select=id,name`
    );
    calendarRead = {
      ok: calendarRes.status === 200,
      status: calendarRes.status,
      error: calendarRes.status === 200 ? null : graphError(calendarRes.body),
    };

    const probeStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const probeEnd = new Date(probeStart.getTime() + 15 * 60 * 1000);
    const created = await graphSend(
      token,
      'POST',
      `/users/${encodeURIComponent(organizerId)}/calendar/events`,
      {
        subject: 'SkillBee local testing calendar probe',
        start: { dateTime: probeStart.toISOString().slice(0, 19), timeZone: 'UTC' },
        end: { dateTime: probeEnd.toISOString().slice(0, 19), timeZone: 'UTC' },
        isOnlineMeeting: false,
      }
    );
    let deleted = false;
    if (created.status === 201 && created.body?.id) {
      const del = await graphSend(
        token,
        'DELETE',
        `/users/${encodeURIComponent(organizerId)}/events/${encodeURIComponent(created.body.id)}`
      );
      deleted = del.status === 204 || del.status === 200;
    }
    calendarWrite = {
      ok: created.status === 201 && deleted,
      createStatus: created.status,
      deleted,
      error: created.status === 201 ? null : graphError(created.body),
    };

    const probeJoinUrl =
      'https://teams.microsoft.com/l/meetup-join/' +
      '19%3ameeting_skillbeelocalpolicycheck%40thread.v2/0?context=' +
      encodeURIComponent(
        JSON.stringify({
          Tid: env.TEAMS_TENANT_ID,
          Oid: organizerId,
        })
      );
    const policyFilter = encodeURIComponent(`JoinWebUrl eq '${probeJoinUrl.replace(/'/g, "''")}'`);
    const policyRes = await graphGet(
      token,
      `/users/${encodeURIComponent(organizerId)}/onlineMeetings?$filter=${policyFilter}`
    );
    const policyMessage = policyRes.body?.error?.message || '';
    const policyMissing =
      policyRes.status === 403 ||
      /application access policy|No application access policy/i.test(policyMessage);
    // A filtered lookup that returns 200 or 404 means Graph authorized the organizer query.
    // 404 is expected when the probe meeting does not exist.
    const policyAuthorized =
      policyRes.status === 200 ||
      (policyRes.status === 404 && /not found|3004/i.test(`${policyRes.body?.error?.code || ''} ${policyMessage}`));
    const policyInconclusive = !policyAuthorized && !policyMissing;
    applicationAccessPolicy = {
      ok: policyAuthorized,
      status: policyRes.status,
      missing: policyMissing,
      inconclusive: policyInconclusive,
      error: policyRes.status === 200 ? null : graphError(policyRes.body),
      requirement: policyMissing
        ? 'Grant a Teams application access policy for this app on the configured organizer, then wait for policy propagation.'
        : policyInconclusive
          ? 'Application access policy could not be confirmed from Graph. Do not create a meeting until a filtered onlineMeetings lookup succeeds for the organizer.'
          : null,
    };
  }

  const readyForMeeting =
    auth.ok &&
    auth.tenantMatches &&
    auth.clientMatches &&
    missingRoles.length === 0 &&
    organizer.ok &&
    license.ok &&
    calendarRead.ok &&
    calendarWrite.ok &&
    applicationAccessPolicy.ok;

  console.log(
    JSON.stringify(
      {
        database: 'skillbee_local_testing',
        config,
        auth,
        organizer,
        license,
        calendarRead,
        calendarWrite,
        applicationAccessPolicy,
        readyForMeeting,
      },
      null,
      2
    )
  );

  if (!readyForMeeting) process.exit(2);
}

main().catch((err) => {
  console.error('GRAPH AUDIT FAILED:', err.message);
  process.exit(1);
});
