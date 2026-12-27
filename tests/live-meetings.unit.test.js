import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

/**
 * Unit tests for the Microsoft Teams Graph client.
 * fetch is mocked. No real tenant calls are made.
 */

process.env.TEAMS_ENABLED = 'true';
process.env.TEAMS_TENANT_ID = 'tenant-test';
process.env.TEAMS_CLIENT_ID = 'cid-test';
process.env.TEAMS_CLIENT_SECRET = 'secret-test';
process.env.TEAMS_ORGANIZER_USER_ID = 'organizer-test';
process.env.TEAMS_ORGANIZER_EMAIL = 'organizer@skillbee.test';

const teams = await import('../src/modules/liveMeetings/services/teams.service.js');
const liveMeeting = await import('../src/modules/liveMeetings/services/liveMeeting.service.js');

const realFetch = globalThis.fetch;
let calls = [];

function mockFetch(handler) {
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    return handler(String(url), opts);
  };
}

function jsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

beforeEach(() => {
  calls = [];
  teams.resetTeamsAuthCache();
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('teams.service', () => {
  it('reports configured status without leaking the secret', () => {
    const status = teams.getTeamsStatus();
    assert.equal(status.enabled, true);
    assert.equal(status.configured, true);
    assert.equal(status.provider, 'teams');
    assert.ok(!JSON.stringify(status).includes('secret-test'));
  });

  it('fetches a Graph token once and caches it across API calls', async () => {
    mockFetch((url) => {
      if (url.includes('/oauth2/v2.0/token')) {
        return jsonResponse(200, { access_token: 'tok-1', expires_in: 3600 });
      }
      if (url.includes('/calendar/events')) {
        return jsonResponse(201, {
          id: 'event-1',
          subject: 'Day 1',
          onlineMeeting: { joinUrl: 'https://teams.microsoft.com/l/meetup-join/abc' },
        });
      }
      if (url.includes('/onlineMeetings?')) {
        return jsonResponse(200, { value: [{ id: 'meeting-1' }] });
      }
      if (url.includes('/onlineMeetings/meeting-1')) {
        return jsonResponse(200, { id: 'meeting-1' });
      }
      return jsonResponse(200, {});
    });

    const created = await teams.createMeeting({
      subject: 'Day 1',
      startIso: '2030-01-01T10:00:00Z',
      endIso: '2030-01-01T11:00:00Z',
      timezone: 'Asia/Kolkata',
    });
    const meeting = await teams.getMeeting('organizer-test', 'meeting-1');

    assert.equal(created.meetingId, 'meeting-1');
    assert.equal(created.joinUrl, 'https://teams.microsoft.com/l/meetup-join/abc');
    assert.equal(meeting.id, 'meeting-1');

    const tokenCalls = calls.filter((c) => c.url.includes('/oauth2/v2.0/token'));
    assert.equal(tokenCalls.length, 1, 'token should be cached');
    assert.equal(calls.find((c) => c.url.includes('/calendar/events')).opts.headers.Authorization, 'Bearer tok-1');
  });

  it('creates a calendar-backed Teams meeting and enables automatic recording', async () => {
    mockFetch((url, opts) => {
      if (url.includes('/oauth2/v2.0/token')) return jsonResponse(200, { access_token: 'tok', expires_in: 3600 });
      if (url.includes('/calendar/events')) {
        const body = JSON.parse(opts.body);
        assert.equal(body.isOnlineMeeting, true);
        assert.equal(body.onlineMeetingProvider, 'teamsForBusiness');
        return jsonResponse(201, {
          id: 'event-9',
          onlineMeeting: { joinUrl: 'https://teams.microsoft.com/l/meetup-join/xyz' },
        });
      }
      if (url.includes('/onlineMeetings?')) return jsonResponse(200, { value: [{ id: 'meeting-9' }] });
      if (opts.method === 'PATCH') {
        const body = JSON.parse(opts.body);
        assert.equal(body.recordAutomatically, true);
        return jsonResponse(200, { id: 'meeting-9', recordAutomatically: true });
      }
      return jsonResponse(200, {});
    });

    const created = await teams.createMeeting({
      subject: 'T',
      startIso: '2030-01-01T10:00:00Z',
      endIso: '2030-01-01T10:30:00Z',
      timezone: 'Asia/Kolkata',
    });
    assert.equal(created.recordAutomatically, true);
  });

  it('retries on 429 then succeeds', async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url.includes('/oauth2/v2.0/token')) return jsonResponse(200, { access_token: 'tok', expires_in: 3600 });
      attempts += 1;
      if (attempts === 1) return jsonResponse(429, { error: { message: 'rate limited' } }, { 'retry-after': '0' });
      return jsonResponse(200, { id: 'meeting-5' });
    });

    const data = await teams.getMeeting('organizer-test', 'meeting-5');
    assert.equal(data.id, 'meeting-5');
    assert.equal(attempts, 2);
  });

  it('throws TEAMS_API_ERROR on non-retryable failure', async () => {
    mockFetch((url) => {
      if (url.includes('/oauth2/v2.0/token')) return jsonResponse(200, { access_token: 'tok', expires_in: 3600 });
      return jsonResponse(404, { error: { message: 'Meeting not found' } });
    });

    await assert.rejects(() => teams.getMeeting('organizer-test', 'missing'), (err) => {
      assert.equal(err.code, 'TEAMS_API_ERROR');
      return true;
    });
  });
});

describe('live meeting authorization', () => {
  it('returns a Teams join URL and ignores legacy Zoom URLs', () => {
    assert.equal(
      liveMeeting.authorizedJoinUrl({
        meetingProvider: 'teams',
        meetingJoinUrl: 'https://teams.microsoft.com/l/meetup-join/abc',
      }),
      'https://teams.microsoft.com/l/meetup-join/abc'
    );
    assert.equal(
      liveMeeting.authorizedJoinUrl({
        meetingProvider: 'zoom',
        meetingUrl: 'https://zoom.us/j/123',
        zoomJoinUrl: 'https://zoom.us/j/123',
      }),
      null
    );
  });

  it('does not treat a future class as ended before its scheduled end', () => {
    const startsAt = new Date(Date.now() + 60 * 60 * 1000);
    const endsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const { state } = liveMeeting.computeJoinState({
      startsAt,
      endsAt,
      meetingStatus: 'scheduled',
      joinWindowMinutes: 30,
    });
    assert.equal(state, 'scheduled');
  });

  it('keeps join available while the meeting is live', () => {
    const startsAt = new Date(Date.now() - 5 * 60 * 1000);
    const endsAt = new Date(Date.now() + 50 * 60 * 1000);
    const { state } = liveMeeting.computeJoinState({
      startsAt,
      endsAt,
      meetingStatus: 'live',
      joinWindowMinutes: 30,
    });
    assert.equal(state, 'live');
  });
});
