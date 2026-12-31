# The design of the interface

**Agreed with the developer on 28 December 2026.** The theme is settled. The
screens below are the base for v1: a story may improve a layout, but keeps the
theme, the words and the vocabulary of this file. A change to them is a change
to this file first.

The design was worked out as sketches on a design canvas, not in code. Every
interface story of F11 follows this file, and designs its part with the
frontend-design skill.

## Principles

- **Work moves along a line; the developer decides.** Agents move stories
  from Queued to Shipped. The interface shows where each one is, and puts the
  developer's decisions first: approve, test, look at what was sent back.
- **Tasks first, code one link away.** Features, stories and what needs the
  developer are here. Code, diffs and history are in Gitea, one link away
  ("Open in Gitea").
- **Colour says where something is in the flow.** Turquoise means it waits on
  you. Blue is the agents' work, grey is waiting or plain text, green is done.
  Red is only for something that went wrong. There is no yellow and no orange.
- **Dark, with depth, never flat.** The content sits in a raised pane with a
  fine border on a darker ground.
- **Dense and calm.** One line for one thing, few borders, no decoration that
  says nothing.
- **The product is written skáli.** The accent of the á is the wordmark's
  mark, a short turquoise dash.

## Colours

Use these roles, never a colour outside them.

| Role            | Value                                                    | Use                                                      |
| --------------- | -------------------------------------------------------- | -------------------------------------------------------- |
| Ground          | `#0D0E11`                                                | behind everything                                        |
| Pane            | `#131418`                                                | the raised content pane                                  |
| Raised          | `#16171B`                                                | cards, the board's columns, the menu                     |
| Hover, selected | `#1A1C21`                                                | a row under the pointer, the current page                |
| Border          | `#24262C`                                                | the pane, cards, chips                                   |
| Hairline        | `#1E2025`                                                | lines between rows and sections                          |
| Strong border   | `#6B6E75`                                                | the secondary button, the menu                           |
| Text            | `#ECEDEF`                                                |                                                          |
| Secondary text  | `#C9CCD3`                                                |                                                          |
| Muted text      | `#9A9DA6`                                                | notes, counts                                            |
| Faint text      | `#7C808A`                                                | labels of sections; never smaller than 12 px             |
| Needs you       | `#3FBFB0`, text `#5FCFC2`, button `#2FA899` on `#03201C` | the count, Review and Testing, the primary action, focus |
| Building        | `#7FA6E6`, bar `#4F78BF`                                 | agents at work                                           |
| Testing         | `#A9C8E8`, bar `#7FA3C6`                                 | merged, waits on a test                                  |
| Queued          | `#A3A7B0`, bar `#4A4E57`                                 | ready for an agent, or blocked                           |
| Shipped, passed | `#7CC79F`, bar and Pass `#4E9E78` on `#04170E`           | done, checks that passed                                 |
| Went wrong      | `#E58A8D`, mark `#D9787C`                                | sent back, a failed check, a bug                         |

- Tints of a role are the role at low alpha: about 5 % for a ground, 10–14 %
  for a chip, 35–45 % for its border.
- The stations that wait on you (Review, Testing) get a 5 % turquoise ground
  on the line and the board.
- Projects have a tile colour of their own, from the same roles: turquoise,
  blue, or grey for `demo`.
- Behind the pane there is one faint turquoise glow at the top, at 5 %.

Dark comes first. When the system is light, the same roles take these values;
a role that is not listed keeps the value above.

| Role            | Light                                                    |
| --------------- | -------------------------------------------------------- |
| Ground          | `#E9EAEE`                                                |
| Pane            | `#FFFFFF`                                                |
| Raised          | `#F4F5F7`                                                |
| Hover, selected | `#DFE1E6`                                                |
| Border          | `#D5D7DE`                                                |
| Hairline        | `#E7E8EC`                                                |
| Strong border   | `#84878F`                                                |
| Text            | `#17181C`                                                |
| Secondary text  | `#3A3D45`                                                |
| Muted text      | `#52565F`                                                |
| Faint text      | `#5F636D`                                                |
| Needs you       | `#1F8F81`, text `#0E665C`, button `#2C9C8E` on `#03201C` |
| Building        | `#2A549A`                                                |
| Testing         | `#3F6485`                                                |
| Queued          | `#50545D`                                                |
| Shipped, passed | `#1F7A4F`                                                |
| Went wrong      | `#B3383D`, mark `#C4474C`                                |

The shadow of the pane is `rgb(23 24 28 / 10%)` in light.

## Type

- **Geist**, one family, served by the interface itself (from
  `@fontsource-variable/geist`), with `system-ui` as the fallback.
- Body 14 px. Labels and notes 12–13 px. Section headings 16 px, weight 600.
  Page titles 30–32 px, weight 700, letter spacing −0.03 em, `text-wrap:
balance`.
- Figures are tabular (`font-variant-numeric: tabular-nums`). No monospace
  face.
- Sentence case everywhere. No labels in capitals.

## Shapes

- Radius 7 px for sidebar items, 8 px for buttons and inputs, 9–10 px for
  cards, 12 px for the pane, 14 px for the menu, full round for chips and tabs.
- The pane has a 1 px border and a soft shadow (`0 24px 60px` at 35 %).
- **The status ring** is the one icon of a stage: a circle with a filled pie
  inside, more filled the further along: Queued empty, Building 40 %, Review
  60 %, Testing 80 %, Shipped full. It always comes with the stage's name or
  colour, never alone.
- Icons are thin line icons (1.6–2 px). No emoji.

## Words

The five **stations** are the same on every screen:

| Station  | In Gitea                                                        |
| -------- | --------------------------------------------------------------- |
| Queued   | open, in _Todo_                                                 |
| Building | in _In progress_ with no open pull request, or only drafts      |
| Review   | in _In progress_, with an open pull request that is not a draft |
| Testing  | in _To test_                                                    |
| Shipped  | closed, in _Done_                                               |

A closed story is Shipped. An open pull request counts before the board: a
story with one that is not a draft is in Review, and one whose open pull
requests are all drafts is in Building, as for `skali-work feature stories`.

- A story is "Story 58", a feature "Feature F9". No `#` in front of numbers.
- The developer's decisions are named by what they do: "Approve and merge",
  "Request changes", "Pass", "Fail with a note". The result says the same
  words: "Merged into main", "Passed".
- What waits on the developer is **Needs you**; what the agents do is
  **Agents at work**.
- A note says the state in plain words: "Check passed", "Tests running, 2 of
  3", "worker-1, 14 min", "Waits on 58", "Failed a test: the email showed the
  old time".

## The shell

```
+--------------+------------------------------------------------------+
| skáli  Ctrl K| skáli › The line              [Line] [Stories] [...]  |
|              |------------------------------------------------------|
| Needs you  4 |                                                      |
| Agents at    |                     the page                         |
| work       3 |                                                      |
|              |                                                      |
| Projects     |                                                      |
| [s] skáli    |                                                      |
|  | The line  |                                                      |
|  | Stories   |                                                      |
|  | Features  |                                                      |
|  |  | Game.. |                                                      |
| [f] skali-.. |                                                      |
| [d] demo     |                                                      |
+--------------+------------------------------------------------------+
```

- **The sidebar** (230–250 px) is on the ground, not in the pane. At the top
  the wordmark and the button for the command menu, then Needs you and Agents
  at work with their counts, then **Projects**.
- Each project is a row with its tile and name. What belongs to it is indented
  under it with a guide line on the left: its views, and under Features its
  features, each with a small progress ring. `demo` says "made-up data".
- **The pane** has a top bar: a breadcrumb on the left, the views of the page
  as round tabs on the right, and "Open in Gitea" where there is one thing to
  open.
- Below 768 px the sidebar goes above the pane and the columns of a page stack.

## Screens

### The line and Needs you (a project's start)

- The project's title, one line on what it is, and chips: its features, its
  stories, and how many need you (turquoise).
- **The line**: one lane per feature, five station columns. A lane shows the
  feature's title, a thin bar split by station, and "F9, 4 of 20 shipped".
  The stories are small number tokens in the station they are in; a cell
  shows a few and then "+6". Clicking a token selects that story.
- **Needs you**, on the right, across all projects, grouped: Approve, Test,
  Sent back, then Agents at work, dimmed. A row has its ring, number, title
  and a note. Clicking a pull request opens its checks in the row, with
  Approve and merge and Request changes; a story to test gets Pass and Fail
  with a note.

### Needs you (the start page)

- What waits on the developer in all projects, under Approve, Test and Sent
  back. A group with nothing in it is not shown.
  - Approve: each open pull request that is not a draft and has the line
    `For <project>/plan#N`.
  - Test: the stories in Testing.
  - Sent back: the open stories in _Todo_ with a merged pull request.
- It reads the open pull requests, and of the closed ones only those that
  changed in the last 90 days, a merge or a comment included, so that a refresh
  costs the same with a long history. A story sent back with an older pull
  request is not under Sent back; it is on Stories as Queued. A story whose
  card is in _To test_ is under Test however old its pull request is. One whose
  card was left in _In progress_ after an older merge is not.
- A row: ring, number, type letter, title, note, project, and Open in Gitea,
  which leads to the pull request or the story. The note is the pull request,
  "Test by hand", "Merged, waits on your test" or "Failed a test", in red.
- A row opens the story panel. The address names the project too
  (`?story=58&project=skali`).
- The number of rows is beside Needs you in the sidebar, and in the tab's title
  on every page: "(3) skali-factory", and "skali-factory" when nothing waits.
  In a hidden tab it is read anew once a minute, so that it is seen from
  another tab.
- With nothing to do, the page says "Nothing waits on you."

### Refreshing

- Every page reads Gitea anew every 15 seconds while its tab is visible, at
  once when the tab or its window gets the focus, and right after the
  developer's own action. A hidden tab reads only what Needs you is made of,
  once a minute, for the count in its title.
- A refresh says nothing: no spinner, no "updated" note. What is on the page
  stays until the new answer is there.
- A refresh that fails takes nothing away. The error goes above what was read,
  in the error look, under the title, and says when that was read: "Could not
  refresh, showing what was read at 14:02: …", with "Try again". The time is
  local, in hours and minutes, with the day when it was not today: "read on 29
  Dec 2026 at 23:59". It goes by itself when a later read succeeds, within one
  poll. A view has one such box, also when several of its reads failed, with
  the time of the oldest. In a story's panel it is above the pull requests,
  under the chips and Pass and Fail.
- A view that has never read anything shows "The stories could not be read: …"
  on its own, with no time. So does a part that was never read, above what was.
- Approve and merge keeps what it last read too, with the same words above the
  button, in a small box. The button is off, also if the check had passed,
  until a read succeeds. The box is its description, for a screen reader.
- An error from the developer's own action is shown where the action is, as
  under Actions.

### Story

- Breadcrumb project › feature › story, "3 of 4 in Needs you" with ↑ ↓ to go
  to the next decision, and Open in Gitea.
- Title, then chips: the stage (in its colour, "Review, waits on you"), type,
  repo, the agent that built it.
- **Where it is**: the story's own line through the five stations, with when
  and by whom each was reached. The current station is lit.
- **The pull request** comes before the text, because the decision comes
  first: branch, commits, files, the checks one per line, and the actions.
  While it waits on you its border is turquoise. After the merge it says so
  and offers Pass and Fail with a note.
- **What it does**: the story's text and its acceptance criteria, each with
  the test that covers it.
- **Activity**: a timeline of what the agents and the developer did, notes
  in a box, and a comment field at the end.
- On the right: the feature with its progress, what it builds on, what waits
  for it, its labels.

### Story panel

- A story that is opened from a list, a board or a feature's page shows in a
  panel on the right, over the list, which stays in sight, dimmed. Close,
  Escape, Back and a press beside the panel return to the same place. The
  address names the story (`?story=58`). An address that names no story number
  opens no panel; a number that no story has opens one that says so.
- Focus is on Close every time the panel opens, never on a link that leaves the
  interface.
- Top bar: the ring, "Story 58", Open in Gitea and Close.
- Title, then chips: the stage, the feature and the labels. Then what blocks
  it, the pull requests, the text and the comments.
- The feature and label chips are links, with a control's border; the stage is
  none. The feature's leads to its page. A repo's or a type's leads to Stories
  filtered on it; any other label's to the stories with it in Gitea, shipped
  ones too.
- What blocks it, by the rule of the feature's page and `skali-work`: "Waits
  on 3 …", marked, while the blocker's work is not merged, and a grey "After
  3 …" once it is, also while it is in testing. A shipped story waits on
  nothing: all its blockers are "After". A blocker of another feature ends in
  ", in F1".
- Labels in words, as the lists say them: `repo/web` is "web", `type/story`
  is "Story", `type/bug` "Bug", `type/test` "Test by hand".
- A pull request: its title, repo and number, its state (Open, Draft, Merged,
  Closed) and the check on its newest commit: "Check passed", "Check failed",
  "Check running", "Not checked", each with a mark of its own. Its border is
  turquoise while it waits on you.
- An open pull request whose check passed with a main that has changed since
  says "Passed on an older main", in secondary text, as `skali-work` calls it
  outdated. It is tested again before a merge. A merged or closed one is not
  compared with main.
- A draft's title is shown without Gitea's "WIP:" or "[WIP]": its state says
  "Draft".
- At the end of the comments, a field "New comment" and the secondary button
  "Comment". The button is off while the field is empty, and while the comment
  is sent. A sent comment joins the list and the field is emptied; one that
  Gitea refuses stays in the field, under "The comment was not sent: …".

### Stories

- Filters as chips under the top bar: feature (with counts), type (Story, Bug,
  Test by hand). The chip that is on is turquoise. On the right, how many are
  shown.
- **List**, grouped by what it needs, most urgent first: Review, Testing,
  Building, Queued, Shipped. Groups fold; Shipped is folded at first. A row:
  ring, number, a type letter (S, B in red, T), title, feature chip, note.
- **Board**: the five stations in the order of the line, read-only. Review
  cards have a turquoise border; Shipped shows a few and "3 more shipped".
- A row or a card opens the story.

### Feature

- Its number and title, and one sentence on what it brings.
- **Progress**: one wide bar split by station, and the counts under it.
- **Order of work**: the stories with dependencies, in columns by what blocks
  what: "Can start now", "After those", "Then", "Last". A card shows its
  stage and what it comes after. Selecting one lights it, what it builds on
  and what waits for it; the others dim. Stories with no order are a link to
  Stories.
  - A story holds another back until its work is merged, as for `skali-work`.
    Shipped stories are left out of the columns, and the section says how many.
  - A blocker in another feature or repo is not a card: the card that waits on
    it says where it is, and is not under "Can start now" while it is held.
  - Stories that wait on each other, or on one that does, are shown apart under
    the columns.
- Its stories by station, as on Stories, each with what blocks it. By the same
  rule: "Waits on 3 …", marked, while the blocker's work is not merged, and a
  grey "After 3 …" once it is, also while it is in testing. A shipped story
  waits on nothing: all its blockers are "After". A blocker of another feature
  ends in ", in F1".
- **The text**: the feature's file (`features/F9.md`), its first part, and
  "Read the whole text".
- On the right: what needs you in this feature, the agents at work, its
  repos, when it was planned, and what done means for it.

### The command menu

- Opens with Ctrl K (⌘K on a Mac) over the page, which stays dimly visible.
- One field: "Jump to a story, feature or project, or type what to do". It
  finds numbers (58, F9) and words, in all projects.
- Results grouped: **Needs you** first, as actions that Enter carries out
  ("Approve and merge: …"), then Stories, Features, Projects and Go to.
  With an empty field it shows the decisions, the active stories and Go to.
- On the right a preview of the selected item: its stage, one sentence, and
  what Enter will do.
- At the bottom: ↑ ↓ move, Enter opens or does, Esc closes.
- So far the menu jumps to a story, a feature or a project: its field says
  "Jump to a story, feature or project", and with nothing typed it shows the
  stories in Building, Review and Testing, and the projects. The actions, the
  preview and Go to are not built. The button at the top of the sidebar opens
  it too, for a screen with no keyboard.

## Login

- With no login, the interface does not show its Log in page: it goes to Gitea
  and back to the page that was opened. Nothing is drawn meanwhile.
- The Log in page shows after Log out, and with the reason after Gitea
  refused. Neither starts a login by itself.
- Log out ends the interface's login, not Gitea's.

**What the browser keeps.** The tokens are in the tab's `sessionStorage`: no
other tab reads them, and they are gone when the tab closes. A new tab gets its
own through Gitea. `localStorage`, which all tabs share and which outlives the
browser, holds only the note that the developer logged out.

**Why that is safe enough.** Gitea and the interface listen on 127.0.0.1 only.
The interface's address serves only its own build: no script or font comes from
elsewhere, and the text of a story or a feature is shown without raw HTML. The
login uses PKCE, and the interface takes only the answer to a login that it
started.

**Approved once.** Gitea asks a person to approve the interface the first time
only (`skip_secondary_authorization`, set by `just dev`). The answer goes only
to the interface's registered address. What this gives up: a program on this
machine that takes over the interface's port while it is stopped can get a
login without Gitea asking, if the developer's browser opens its page.

## Actions

- **Approve and merge** is on each pull request in Approve on Needs you, and on
  each open or draft one in a story's panel. It is enabled only when the pull
  request is open, not a draft, has no conflicts, and its check passed on its
  newest commit with the main of now. Otherwise the button is off, and beside it
  is why, in one sentence: "Tests are still running", "The check failed", "The
  check is on an older commit", "The check passed on an older main", "It
  conflicts with main", "It is a draft", "It has not been checked".
- On a pull request by whoever is logged in it is always off, since Gitea
  refuses that review: "It is your own pull request". That is said before any
  other reason, as no change to the pull request lifts it.
- Gitea calls a pull request not mergeable also while it looks for conflicts
  anew, as after a merge. So "It conflicts with main" is said only when Gitea
  still says so after ten seconds. What the button showed before stays until
  then, and an action does not wait for it.
- It asks first, in a small dialog: the commit's title, which is the pull
  request's with its number, where the story goes, "Review to Testing", and the
  commit message, which can be changed. It starts as the opening summary of the
  pull request's text, the paragraphs before the first heading, list, image,
  table, code, quote or HTML, or else as its first paragraph, such as the one
  under a heading. That first paragraph is never a tool's footer, such as
  "Generated with Claude Code". Its lines `For <project>/plan#N` end the message, after a
  blank line. Comments are left out. A text with no paragraph and no such line
  gives an empty message. Ctrl Enter (⌘ Enter) in the dialog is the same as
  its button.
- It approves the pull request, squash-merges it, removes its branch and moves
  its story's card to _To test_. The story stays open. The result is one line:
  "Merged into main: app 1. Story 5's card is in To test." When a step fails,
  the dialog stays and lists every step as done, failed, with what Gitea said,
  or not done. Nothing is tried again by itself.
- **Request changes** is the secondary button left of Approve and merge, on
  each open pull request that is not a draft, whatever its check says. On a
  pull request by whoever is logged in it is off, in the same outline as
  Approve and merge, with "It is your own pull request" under it too, since
  Gitea refuses that review. It opens
  a small dialog with a field for what the agent should change, which must be
  filled in, and sends it with "Send and set back to draft": a review that
  requests changes, and then the title gets "WIP:", as `gt pr ready --undo`
  does. No key sends it. The result is one line: "Changes requested: app 1 is
  back to draft." The pull request leaves Needs you, and the story goes to
  Building, unless another of its pull requests is still ready. When a step fails, the dialog stays and lists the steps, as for
  Approve and merge.
- **Pass** and **Fail with a note** are on a story in Testing, in its row on
  Needs you and in its panel, only while its card is in _To test_.
  `skali-work story pass` and `story fail` also take a manual test in _In
  progress_; the interface does not, since it shows that as Building. A story
  in Testing with its card elsewhere has no buttons, and its panel says why:
  "No Pass or Fail: its card is not in To test."
  Each asks for a note in a small dialog that shows where the story
  goes, "Testing to Shipped" or "Testing to Queued". Fail needs the note. While
  a story that it builds on is open, the dialog names it and Pass is off. The
  result is one line: "Passed: story 58.", "Failed: story 58 is back in
  Queued."
- The Pass button is `#4E9E78` with `#04170E` in both themes, with a border in
  the Shipped colour; Fail is the secondary button.
- After an action the screen shows the result at once: the story moves on the
  line, the row leaves Needs you, the activity gets a line.

## Keyboard

- Ctrl K (⌘K) opens the command menu.
- ↑ ↓ or `j` `k` move in a list, Enter opens.
- Ctrl Enter (⌘ Enter) works only inside the confirmation of Approve and merge,
  as its button. No key opens that dialog.
- In the menu, two keys go to a place: G then N for Needs you, G then A for
  Agents at work.
- No global key does anything destructive.

## Accessibility

- Text at least 4.5:1 against its ground; dimmed items stay above that.
- What marks a control, such as a button's fill or border, at least 3:1
  against its ground, in both themes.
- Stages are told apart by the ring's fill and the name, not by colour alone.
- Every control is a real button, link or input; icon buttons have a label.
- A visible focus ring, 2 px turquoise.
- Targets at least 40 px high for actions, 44 px where touch matters.
- With Reduce Motion on, nothing moves by itself.

## How it is set up

React, Vite, Tailwind CSS and TypeScript, with `react-router` for the pages and
Geist from an `@fontsource` package. The README says how it is set up in full.

- **It follows skali's frontend** in its install function, versions, Node and
  pnpm, ESLint, Prettier and TypeScript settings, recipes, routing and
  self-hosted fonts.
- **It differs on purpose:** TanStack Query for Gitea's data, no API client
  package, one package and no workspace, Playwright inside `just test`, the
  build in `ui/dist`, Node from a checked archive, the react-hooks and
  unused-code checks, no lint rules of skali's own, and no Dependabot.
- **The theme is this file's own.** skali's kit is not used.
