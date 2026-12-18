# Live Courses + Zoom Automation

End-to-end live class system: day-wise scheduling, automatic Zoom meeting
creation, secure student join authorization, attendance tracking, cloud
recording sync and playback.

## Architecture

```
CourseLesson (type=live, content.liveSession)
        │
        ▼  lesson create/update/status/delete  →  ensureJobsForLesson()
LiveMeetingJob (DB-backed, restart-safe)
        │  scheduler tick every LIVE_MEETING_SCHEDULER_INTERVAL_MS
        ▼
  create_meeting job (T-30min)  →  zoom.service.createMeeting()
  notify_ready job    (T-30min)  →  notifyUser() to enrolled students
  notify_reminder job (T-10min)  →  notifyUser() to enrolled students
  sync_status job     (periodic) →  Zoom meeting status → lesson.liveSession
        │
        ▼  Zoom webhooks (POST /api/v1/webhooks/zoom, raw-body HMAC verified)
  recording.completed → LiveRecording + notifyUser(recording ready)
  meeting.ended       → attendance reconcile + recording sync
  participant events  → LiveAttendance upsert
        │
        ▼  playback
  GET /learning/live-recordings/:id/playback → fresh Zoom download URL
```

## Environment variables

| Var | Default | Purpose |
|---|---|---|
| `ZOOM_ENABLED` | `false` | Master switch |
| `ZOOM_ACCOUNT_ID` | — | S2S OAuth account id |
| `ZOOM_CLIENT_ID` / `ZOOM_CLIENT_SECRET` | — | S2S OAuth app credentials |
| `ZOOM_HOST_EMAIL` | — | Zoom user that hosts every class |
| `ZOOM_API_BASE_URL` | `https://api.zoom.us/v2` | API base |
| `ZOOM_TOKEN_URL` | `https://zoom.us/oauth/token` | OAuth token endpoint |
| `ZOOM_WEBHOOK_SECRET_TOKEN` | — | Webhook signature secret |
| `LIVE_MEETING_CREATE_BEFORE_MINUTES` | `30` | Auto-create lead time |
| `LIVE_MEETING_REMINDER_BEFORE_MINUTES` | `10` | Reminder lead time |
| `LIVE_MEETING_JOIN_WINDOW_MINUTES` | `30` | Student join window before start |
| `LIVE_MEETING_SCHEDULER_ENABLED` | `true` | Scheduler on/off |
| `LIVE_MEETING_SCHEDULER_INTERVAL_MS` | `60000` | Scheduler tick |

## Zoom app setup (one-time)

1. Create a **Server-to-Server OAuth** app in the Zoom Marketplace.
2. Scopes needed: `meeting:write:meeting`, `meeting:read:meeting`,
   `cloud_recording:read:recording`, `report:read:list_meetings:admin`
   (attendance reports need a Pro+ plan).
3. Copy Account ID, Client ID, Client Secret → env vars above.
4. Add `ZOOM_HOST_EMAIL` = the licensed Zoom user that will host classes.
5. **Webhook**: add endpoint `https://<api-host>/api/v1/webhooks/zoom`,
   event notification → copy the **Secret Token** into
   `ZOOM_WEBHOOK_SECRET_TOKEN`. Subscribe to:
   - `meeting.created`, `meeting.updated`, `meeting.deleted`
   - `meeting.started`, `meeting.ended`
   - `recording.completed`
   - `meeting.participant_joined`, `meeting.participant_left`
   Zoom verifies the endpoint with `endpoint.url_validation` (handled).
6. In the Zoom user settings enable **Cloud Recording** for the host.

## Data model

- `CourseLesson.content.liveSession` — schedule (`startsAt`, `endsAt`,
  `dayNumber`, `durationMinutes`, `joinWindowMinutes`, `instructorId`,
  `timezone`, `instructions`) + Zoom fields (`zoomMeetingId`,
  `zoomMeetingUuid`, `zoomJoinUrl`, `zoomStartUrl`, `zoomPassword`,
  `zoomMeetingStatus`, `recordingStatus`, `recordingAvailableAt`).
  `toLearnerLiveSession()` strips `zoomStartUrl`/`zoomPassword` — host
  credentials never reach students.
- `LiveMeetingJob` — scheduler jobs (`create_meeting`, `notify_ready`,
  `notify_reminder`, `sync_status`, `sync_recording`) with dedupe keys,
  atomic claim, retry/backoff. Restart-safe: pending jobs survive restarts.
- `LiveAttendance` — participant join/leave/duration per lesson
  (webhook `participant_*` events + Zoom report reconciliation).
- `LiveRecording` — per-lesson recording metadata; playback URLs are
  fetched fresh from Zoom at request time (they expire).

## API

### Student (`/api/v1/learning`, authenticated)

| Method | Path | Description |
|---|---|---|
| GET | `/lessons/:lessonId/live-session` | Join-authorized session state. Returns `joinUrl` only inside the join window with an active enrollment. |
| GET | `/live-recordings/:recordingId/playback` | Fresh short-lived playback URL (enrollment-gated). |

### Admin / instructor (`/api/v1`, permission-gated)

| Method | Path | Permission |
|---|---|---|
| GET | `/admin/courses/:courseId/live-sessions` | courses.read / instructor.courses.read |
| GET | `/admin/lessons/:lessonId/live-session` | read — includes host `startUrl` |
| POST | `/admin/lessons/:lessonId/live-session/start` | manage — returns host start URL |
| POST | `/admin/lessons/:lessonId/live-session/cancel` | manage |
| POST | `/admin/lessons/:lessonId/live-session/create-now` | manage |
| GET | `/admin/lessons/:lessonId/attendance` | read |
| POST | `/admin/lessons/:lessonId/attendance/sync` | manage |
| GET | `/admin/live-recordings?courseId=&lessonId=` | read |
| GET | `/admin/live-recordings/:recordingId/playback` | read |
| GET | `/admin/zoom/status` | read |

### Webhook (public, signature-verified)

`POST /api/v1/webhooks/zoom` — mounted **before** `express.json()`;
verifies `x-zm-signature` = `v0=` + HMAC-SHA256(secret,
`v0:{timestamp}:{rawBody}`) with a 5-minute replay window. Handles
`endpoint.url_validation`, `recording.completed`, `meeting.ended`,
`meeting.participant_joined/left`.

## Security notes

- `zoomStartUrl` and `zoomPassword` are stored server-side only; the
  learner serializer strips them. Students get `joinUrl` only after the
  backend authorizes the join window + active enrollment.
- Webhook signature verification uses `crypto.timingSafeEqual`.
- Recording playback URLs are never persisted — always re-fetched from
  Zoom with the S2S token at request time.
- Scheduler jobs are claimed atomically (`findOneAndUpdate`) so multiple
  replicas cannot double-create meetings; dedupe keys prevent duplicate
  jobs per lesson+type+start.

## Notifications

Sent via the existing `notifyUser` pipeline (in-app + push, `eventKey`
dedup so restarts/retries never double-send):

- `live_class_ready` — T-30 min, meeting created
- `live_class_reminder` — T-10 min
- `live_class_started` — meeting.started webhook
- `live_class_completed` — meeting.ended webhook
- `live_recording_ready` — recording.completed webhook

Recipients: active enrollments of the course (+ staff for ops events).

## Frontend

- **Super-admin** → *Live Sessions* (`/live-sessions`): pick a
  LIVE_SESSION course → per-lesson state, Start (opens host controls),
  Create now, Cancel, Attendance dialog (sync from Zoom), Watch recording.
  Lesson editor (`type=live`) has day number, duration, join window,
  instructor, timezone, schedule fields + read-only Zoom status.
- **Student dashboard** → lesson panel *Live session* card: schedule,
  state badge, Join button (enabled only inside the authorized window),
  Watch recording (fresh playback URL on click).

## Testing

`tests/live-meetings.unit.test.js` — Zoom client unit tests (token
caching, secure meeting settings, 429 retry, error mapping) with mocked
fetch. Run: `node --test tests/live-meetings.unit.test.js`.
