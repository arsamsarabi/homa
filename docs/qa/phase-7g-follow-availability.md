# QA: following availability (phase 7g)

A hand test of following a person: a level per person, the layer in the calendar, the private feed link, and subscribing to it in Apple Calendar and Google Calendar. The design is in [phase-7g-follow-availability.md](../design/phase-7g-follow-availability.md).

## Before you start

- Run the dev stack on the branch you're testing and open `http://localhost:5181`. Confirm `GET /api/ready` answers.
- **Ada** is the follower and **Bob** is the person followed, each in their own browser profile. A third account, **Cy**, only needs to exist (for the "nothing shared" and level checks).
- Give Bob two calendars with a few events, one with a recurring event and one all-day event, in the coming 30 days. Leave Bob's sharing default on Only me.
- Dev feed links use `HOMA_URL` (`http://localhost:5180` in the dev compose). Apple Calendar on this Mac can reach that. Google Calendar cannot: for section 7 expose the stack on a public HTTPS address and set `HOMA_URL` to it first, or skip section 7.
- Needs no SMTP and no calendar provider.

Tick each line as you go. Note anything odd next to it, with a screenshot.

## 1. Sharing settings (Bob)

- [ ] Settings → Sharing starts with the **Sharing default** radios, then **People**, then **Who follows you**. General no longer has the Sharing default.
- [ ] Changing the default and pressing **Save sharing default** says "Settings saved", and a reload keeps it.
- [ ] **People**: add Ada at **Free/busy**. She appears with a level picker and **Remove Ada**. The picker doesn't offer yourself or people already listed.
- [ ] Changing a level saves at once. **None**, **Free/busy** and **Details** are all offered, never Edit.
- [ ] On one of Bob's calendars, open its Sharing section and give Ada Details there. The section says it overrides Ada's level for all calendars.

## 2. Following (Ada)

- [ ] Settings → People has a **Follow someone** list with Bob and Cy, not Ada. Press **Follow Bob**: it turns to **Following** and stays pressed after a reload.
- [ ] **Follow Cy**, who shares nothing: a note says Cy hasn't shared anything, and nothing is followed.
- [ ] Settings → Calendars has a **Shared by Bob** card with a **Follow Bob** button that matches the list above.
- [ ] Pressing the pressed button again unfollows.

## 3. The calendar layer (Ada)

- [ ] **Calendars** in the toolbar shows a **People** group with Bob's row, a checkbox **Show Bob's calendars** (on) and an **Actions for Bob** button.
- [ ] Bob's calendars are grouped under that row, not listed again one by one under "Shared by Bob".
- [ ] Unchecking the box hides all of Bob's events in Week, Month and Agenda. Checking it brings them back. A reload keeps the choice.
- [ ] At Free/busy his events show as striped "Busy" blocks with no title. At Details they show titles.
- [ ] Someone you follow who later shares nothing shows the text **Nothing shared**.
- [ ] **Unfollow Bob** in the Actions menu removes the row and the events.

## 4. Levels change what Ada sees

- [ ] Bob sets Ada to **Details**. After Ada reloads, titles show on every calendar, including a calendar Bob creates afterwards.
- [ ] Bob sets Ada to **Free/busy**: titles turn into "Busy" again. The one calendar with its own Details grant still shows titles.
- [ ] Bob sets Ada to **None**: Bob's events vanish for Ada and his row shows **Nothing shared**.
- [ ] Bob removes Ada's level: Ada sees what Bob's sharing default gives.
- [ ] Bob's sharing default set to Free/busy: Ada sees Busy blocks even with no level for her.

## 5. Feed link (Ada)

- [ ] **Actions for Bob → Get feed link for Bob** opens **Feed link for Bob**, with a **Get link** button.
- [ ] **Get link** shows the address in **Feed link** and a **Copy** button. The address starts with `HOMA_URL` and ends in `/feeds/….ics`.
- [ ] **Copy** says it copied. On plain `http` it says to copy by hand and selects the link.
- [ ] Open the link in a private window (no login): a calendar file downloads. Its name is "Bob (Homa)". At Free/busy the events are called "Busy" with no title, place or description.
- [ ] Close and reopen the dialog: the link isn't shown again, only **Make a new link** and **Turn off link**.
- [ ] **Make a new link** asks first (**Replace link** or **Cancel**). After **Replace link** the old address answers 404 and the new one works.
- [ ] **Turn off link**: the address answers 404.
- [ ] Bob has an event 40 days back and one 200 days ahead: neither is in the file. Events from 30 days back to 180 days ahead are, including the recurring and all-day ones.

## 6. Apple Calendar

- [ ] In Calendar on the Mac: File → New Calendar Subscription, paste the link. The calendar arrives named "Bob (Homa)" with its own colour.
- [ ] Bob's events show as "Busy" blocks (or titles at Details). Add an event in Homa and use Calendar → Refresh Calendars: it appears.
- [ ] Bob lowers Ada's level, then refresh in Calendar: the titles turn into "Busy" (allow the 5 minute cache).
- [ ] Bob removes Ada as a follower (section 8), then refresh: the subscription errors or empties instead of showing events.

## 7. Google Calendar (needs a public HTTPS `HOMA_URL`)

- [ ] Google Calendar → Other calendars → **+** → From URL, paste the link. The calendar is added as "Bob (Homa)".
- [ ] Events show after Google's first fetch (it can take hours to refresh, so check the first load only). They are "Busy" at Free/busy.
- [ ] With an `http` or localhost `HOMA_URL`, Google refuses the URL or shows no events. That is expected: the self-hosting docs say so.

## 8. Who follows you, and revocation (Bob)

- [ ] Settings → Sharing → **Who follows you** lists Ada with her level and "Since" date. With no followers it says **Nobody follows you yet.**
- [ ] **Remove Ada as a follower** opens **Remove Ada as a follower?** and does nothing until you confirm. **Cancel** keeps her.
- [ ] A banned follower's or banned person's feed link answers 404, and you can't follow a banned person.
- [ ] After removing, Ada's feed link answers 404, and Bob's row disappears from her Calendars filter after a reload.
- [ ] Ada can follow Bob again if she still has access. With her level at **None** following Bob gives "nothing shared".
- [ ] Revocation also holds when: Ada unfollows, Ada makes a new link, or Ada's account is deleted (old link answers 404).

## 9. Rate limit

- [ ] Fetch the feed link 70 times in a minute (`for i in $(seq 70); do curl -s -o /dev/null -w '%{http_code}\n' LINK; done | sort | uniq -c`): the first 60 answer 200 and the rest 429. A minute later it answers 200 again.
- [ ] A made-up address `/feeds/<43 random characters>.ics` answers 404, and counts toward the same per-address limit.

## 10. Farsi, RTL and keyboard

- [ ] In Farsi, Settings → Sharing and the **Follow someone** list mirror correctly and read as Farsi. Levels, the **Sharing default** options and the Remove dialog are translated.
- [ ] In Farsi, the Calendars filter's People group, the Actions menu and the Feed link dialog mirror, and the link field stays left-to-right.
- [ ] Keyboard only: Tab reaches **Follow Bob** and Space toggles it; in the Calendars filter Tab reaches the checkbox and **Actions for Bob**; Enter opens the menu, arrows move, Enter picks; Esc closes the menu and the dialog and returns focus to **Actions for Bob**.
- [ ] A screen reader says "Follow Bob, toggle button, pressed" and announces "Show Bob's calendars" for the checkbox.
- [ ] In the Remove dialog focus lands inside it and returns to **Remove Ada** on Cancel.
