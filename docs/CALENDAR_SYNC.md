# Calendar sync deployment

The HH release uses the production Supabase project and the existing production Google OAuth client. Hummel Home TEST keeps its own credentials and connection state.

Live sign-in starts on app.hhfamily.ca and returns there. Existing installs on the original GitHub Pages HH address can still start sign-in and return to that address. Provider registrations continue to use the production Supabase callbacks at https://njpdqiwrwgoothkstoql.supabase.co/functions/v1/google-calendar/callback and https://njpdqiwrwgoothkstoql.supabase.co/functions/v1/outlook-calendar/callback.

### Google verification

Google’s published branding uses the verified `hhfamily.ca` domain. Keep the homepage, Privacy and Terms pages publicly reachable over HTTPS with `noindex`. The [published Privacy policy](https://hhfamily.ca/privacy.html#google-calendar) must describe the requested Google Calendar data uses before submitting the data access review.

The dedicated calendar uses `calendar.app.created`. The existing calendar connection uses `calendar.calendarlist.readonly` and `calendar.events` so a member can choose a calendar they own or can edit. The separate one-time import uses `calendar.calendarlist.readonly` and `calendar.events.readonly`. Declare each scope used by the app in Google Auth Platform.

Record the English Google consent screen and how each permission is used with fictional TEST calendar data. Include the explicit household-sharing confirmation, changes in both directions, and disconnect. Submit the approved unlisted demo and scope justification through the production project’s Verification Center.

For an existing Google calendar, explain that `calendar.events.owned` would exclude calendars shared with the member as an editor. For a dedicated HH calendar, `calendar.app.created` limits access to calendars created by HH. Explain that one-time import reads only from the selected calendar and keeps no refresh token. Identify the separate TEST project in the submission because its Google consent screen displays the TEST host.

### Release after Google approval

1. Apply the personal Google calendar and two-way sync migrations in timestamp order. Confirm the existing `home_together_api_url` and `hummel_push_cron` Vault entries are configured for live HH. The new workers run only for connected accounts on that project.
2. Deploy `google-calendar` and `outlook-calendar` to live HH with their checked-in settings. Keep the existing Google OAuth credentials and callback. The personal Google and Outlook endpoints remain unavailable until the Admin release worker records V3.5 as published after verifying both live addresses.
3. Use a separate Microsoft Entra Web client for personal Microsoft accounts with the live Outlook callback `https://njpdqiwrwgoothkstoql.supabase.co/functions/v1/outlook-calendar/callback`. Store its app ID and credential in `HH_OUTLOOK_CLIENT_ID` and `HH_OUTLOOK_CLIENT_SECRET`. Replace the credential before it expires.
4. Verify the production Google branding and calendar-event scope in Google Auth Platform. Verify the publish gate is closed during staging. The production Google client continues to support older household Google connections and the one-time import. Set `HH_GOOGLE_TWO_WAY_ENABLED` to `false` only to pause personal Google sync.
5. Verify OAuth return routing and complete both provider smoke tests on TEST with disposable calendars. Confirm the live OAuth clients, required secret names and the closed publish gate before preparing the build in Admin → Releases. After the administrator publishes V3.5, verify the gate opened and perform a limited live connection smoke test.

The Microsoft registration uses standard Microsoft Graph Calendar endpoints. The Edge Functions and scheduled workers run in Supabase.
