# Live Courses + Microsoft Teams

SkillBee live classes use Microsoft Teams as the only active meeting provider.
Day-wise scheduling, enrollment authorization, notifications, attendance, and
recording playback stay on the existing live-course architecture.

Historical Zoom identifiers remain on old lesson, attendance, and recording
documents. They are not converted into Teams meeting IDs, and Zoom join URLs
are not returned to students.

## Architecture

```
CourseLesson (type=live, content.liveSession)
        │
        ▼  lesson create/update/status/delete  →  ensureJobsForLesson()
LiveMeetingJob (DB-backed, restart-safe)
        │  scheduler tick every LIVE_MEETING_SCHEDULER_INTERVAL_MS
        ▼
  create_meeting job (T-30min)  →  teams.service.createMeeting()
  notify_ready job    (T-30min)  →  notifyUser()
  notify_reminder job            →  notifyUser() using LIVE_MEETING_REMINDER_BEFORE_MINUTES
  sync_status job                →  Teams meeting window → live / ended
  sync_recording job             →  Graph recording download → SkillBee local storage
        │
        ▼  optional Graph webhook POST /api/v1/webhooks/teams
  recording available → sync recording, store MP4, notify students
        │
        ▼  playback
  GET /learning/live-recordings/:id/playback → short-lived SkillBee stream URL
```

Meetings are created as calendar events on the organizer mailbox:

`POST /users/{organizer}/calendar/events` with `isOnlineMeeting: true` and
`onlineMeetingProvider: teamsForBusiness`.

The online meeting is then resolved with
`GET /users/{organizer}/onlineMeetings?$filter=JoinWebUrl eq '{joinUrl}'`.
Standalone `POST /users/{id}/onlineMeetings` is not used, because Graph
recording APIs do not support meetings that are not associated with a calendar
event.

## Environment variables

Teams credentials are separate from the existing Microsoft Graph mail settings.
Do not reuse or overwrite `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_ID`,
`MICROSOFT_CLIENT_SECRET`, or `MICROSOFT_SENDER_EMAIL`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TEAMS_ENABLED` | `false` | Master switch. Keep false until tenant consent and a real test meeting succeed. |
| `TEAMS_TENANT_ID` | — | Entra tenant for the Teams app registration |
| `TEAMS_CLIENT_ID` | — | Teams app client id |
| `TEAMS_CLIENT_SECRET` | — | Teams app client secret |
| `TEAMS_ORGANIZER_EMAIL` | — | Organizer mailbox that owns class meetings |
| `TEAMS_ORGANIZER_USER_ID` | — | Optional organizer object id; skips email lookup |
| `TEAMS_AUTO_RECORDING_ENABLED` | `true` | Request `recordAutomatically` after meeting creation |
| `TEAMS_WEBHOOK_ENABLED` | `false` | Create/renew Graph recording subscriptions |
| `TEAMS_WEBHOOK_PUBLIC_URL` | — | Public HTTPS URL of `/api/v1/webhooks/teams` |
| `TEAMS_WEBHOOK_CLIENT_STATE` | — | Shared secret echoed in Graph notifications |
| `TEAMS_ATTENDANCE_SYNC_ENABLED` | `true` | Pull attendance reports after class |
| `TEAMS_RECORDING_SYNC_ENABLED` | `true` | Poll/download recordings |
| `TEAMS_RECORDING_STORAGE_PROVIDER` | `local` | Uses existing SkillBee upload root |
| `TEAMS_RECORDING_MAX_SIZE_MB` | `2048` | Reject recordings larger than this |
| `TEAMS_API_TIMEOUT_MS` | `30000` | Graph request timeout; recording downloads use a longer timeout |
| `TEAMS_API_MAX_RETRIES` | `5` | Retry budget for 429/5xx/timeouts |
| `LIVE_MEETING_CREATE_BEFORE_MINUTES` | `30` | Auto-create meeting before start |
| `LIVE_MEETING_REMINDER_BEFORE_MINUTES` | `10` | Reminder lead time |
| `LIVE_MEETING_JOIN_WINDOW_MINUTES` | `30` | Student join window |
| `LIVE_MEETING_SCHEDULER_ENABLED` | `true` | Mongo-backed scheduler |
| `LIVE_MEETING_SCHEDULER_INTERVAL_MS` | `60000` | Scheduler interval |

## Microsoft Graph permissions

Use a dedicated app registration with application permissions and admin consent:

- `Calendars.ReadWrite` — create, update, and delete the organizer calendar event
- `OnlineMeetings.ReadWrite.All` — resolve, update, and delete the online meeting
- `OnlineMeetingRecording.Read.All` — list/download recordings and subscribe to recording notifications
- `OnlineMeetingArtifact.Read.All` — read attendance reports
- `User.Read.All` — resolve `TEAMS_ORGANIZER_EMAIL` to a user id when `TEAMS_ORGANIZER_USER_ID` is empty

Application access to another user's meetings also requires an application access policy:

```powershell
New-CsApplicationAccessPolicy -Identity SkillBee-Teams -AppIds "<TEAMS_CLIENT_ID>"
Grant-CsApplicationAccessPolicy -PolicyName SkillBee-Teams -Identity "<organizer-object-id>"
```

Policy changes can take up to 30 minutes.

## Tenant configuration still required

1. Organizer user has a Teams license and a mailbox.
2. Organizer meeting policy allows the meeting to be recorded.
3. Automatic recording is allowed if `TEAMS_AUTO_RECORDING_ENABLED=true`. Some tenants still require organizer or participant consent; SkillBee stores the policy rejection note and keeps the meeting usable.
4. Recordings are stored in the organizer OneDrive/SharePoint. The app must be allowed to read those recordings through Graph.
5. If webhooks are enabled, `TEAMS_WEBHOOK_PUBLIC_URL` must be a public HTTPS endpoint. Recording subscriptions longer than one hour require a lifecycle URL, so SkillBee keeps subscription lifetime under one hour and renews from the existing scheduler. Polling remains the fallback if a notification is missed.

## Storage

Lesson video already uses the local upload root with authenticated range streaming.
Cloudinary in this project is used for images, and account video limits were not
verified. Teams recordings are therefore stored on the existing local video
storage path and played through a signed SkillBee URL. No new storage dependency
was added.

## Security

- Students receive `joinUrl` only from the authorized live-session and schedule APIs, and only while enrolled with `active` or `completed` access during `joinable` or `live`.
- Curriculum payloads do not include raw meeting URLs or host URLs.
- Staff APIs may return the Teams join URL. Teams does not provide a separate host start URL, so staff start opens the same organizer join URL.
- Graph secrets are never returned by `/admin/teams/status`.

## API surface

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/admin/teams/status` | Teams configuration status |
| GET | `/admin/zoom/status` | Compatibility alias; returns Teams status |
| POST | `/admin/lessons/:lessonId/live-session/create-now` | Create Teams meeting for a published lesson |
| POST | `/admin/lessons/:lessonId/live-session/start` | Staff join URL |
| POST | `/admin/lessons/:lessonId/live-session/cancel` | Delete Teams meeting and clear join URLs |
| POST | `/admin/lessons/:lessonId/attendance/sync` | Sync Teams attendance report |
| GET | `/learning/lessons/:lessonId/live-session` | Authorized student session |
| GET | `/learning/live-recordings/:id/playback` | Signed playback |
| GET/POST | `/webhooks/teams` | Graph validation and recording notifications |
