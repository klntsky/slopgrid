# Slopgrid requirements

This document defines Slopgrid's product behavior and user experience.

## Website metadata

1. Provide Open Graph link previews using `slopgrid` as the title and site name, the site description, and the same grid screenshot shown in the README. Use the exact site description as the preview image alt text.
2. Provide search engines with structured metadata identifying the Slopgrid website and browser-based application as related entities. Reuse the site name, description, public URL, and application screenshot, and make the metadata available in the initial HTML.
3. Serve a concise `/llms.txt` guide linking to the homepage and source repository. Lead with no-code use, no required email signup, straightforward setup, flexible benchmarking layouts, generation of images, SVGs, entire conversations, and static websites, and criteria-based LLM judging with charts. Keep inference prerequisites and publication rules available after the benefits.
4. Serve `/robots.txt` with a general crawler policy that permits public pages and frontend assets and excludes API, generated-output, and offline-data paths.
5. Include an absolute, page-specific canonical URL in the initial HTML of successful page responses. Use the configured site origin. Prefer a published grid's slug when present, otherwise its grid ID URL. Retain public-list pagination in homepage canonical URLs while omitting tracking and private-list parameters.
6. Permanently redirect `/index.html` and `/grids` to `/`, preserving query parameters.
7. Return HTTP 404 for missing grids and slugs and for private grids unavailable to the visitor. Keep the application error page available, omit its canonical URL, and mark it as not indexable.

## Presentation and interaction requirements

The following numbered requirements define the visible layout and interaction contract.

1. Center ordinary pages in a readable content column. Keep the cases table at the normal content width while its columns fit. Expand only the cases table as far as its content requires, up to the available desktop viewport, then scroll overflowing content locally. Keep surrounding form controls at their normal width. On phones, retain page gutters and local table scrolling.
2. Use 48px medium-weight page headings, reducing to 38px on phones, and 19px medium-weight section headings.
3. Use the warm beige and olive light palette and warm charcoal dark palette, including all panel, border, selection, link, and icon colors.
4. Use an 88px ordinary-page navbar with 5vw horizontal margins on desktop and a compact 64px minimum-height grid navbar. Phone navigation wraps with 20px ordinary-page and 10px grid-page horizontal padding.
5. For anonymous users, show the labeled GitHub sign-in button before Billing and Settings on desktop.
6. Underline the active Billing or Settings navigation link.
7. Anchor the touch navigation trigger at the right edge, with a 300px popup constrained to the viewport and separated from its trigger by 4px.
8. Include account controls, Billing, and Settings in the touch popup, and change the open menu trigger to a close icon.
9. Use the established filled primary buttons and borderless secondary actions, with matching padding, dimensions, hover states, and rounding.
10. Use a 2px themed keyboard focus outline with a 3px offset on interactive controls.
11. Present output formats as five equal vertical cards, with icons above labels, changing to two equal columns on phones.
12. Use file-text, image, code-file, browser-window, and chat-message format icons at 44px with a 1.5px stroke in the format cards.
13. Mark the selected format with a tinted fill and reinforced outline.
14. Separate creation sections with horizontal rules and small muted two-digit numbers, beginning with What do you want to generate? and numbering provider setup consecutively.
15. Keep the layout heading and its explanatory subtitle at the same size and weight, wrapping together.
16. Show the selected row count, column count, and generation count using the same layout summary with or without judging. Count equivalent judged generation setups once and ordinary cells independently.
17. Place the model-filter funnel icon and clear control inside its input boundary, retaining the established results-panel typography, fill, border, and spacing.
18. Show selected models as filled removable chips.
19. Enclose preset checkboxes in a bordered panel and use the theme accent for checked states.
20. Align the axis swap control with desktop selectors and rotate its arrows vertically when axes stack on phones.
21. Stretch common image options across equal desktop columns and stack full-width controls on phones.
22. Show image attachments above the text in their prompt, message, or numbered case field. Use previews three times their previous size, without visible filenames, and retain compact individual removal controls and accessible image names.
23. Present the prompt and chat editors as follows:
    - For prompt-based output, use a six-row textarea with the placeholder Describe what you want to generate and the section heading Enter your prompt. The heading serves as its visible label.
    - For Markdown, Image, SVG, and Static website, place an icon-only image file picker inside the prompt textarea. Use the existing attachment styling, previews, individual removal controls, and image paste behavior.
    - For Chat completion, show the two-column editor headed Enter chat history. Keep the drag handle and role badge in the compact first column and the message input in the second, including inside case cells.
    - Preserve the established fixed role column, badge styling, role colors, and alignment. Keep the previous Chat editor presentation unchanged apart from its parameter menu.
    - Start multiline inputs at one line and automatically grow and shrink them to fit content, including wrapped lines. Keep scrolling in the editor rather than inside individual inputs, and size inputs automatically rather than with a resize handle.
    - Span insertion controls across compact gaps between messages, with plus icons between the badge and input columns. Keep the icon-only append control and immediately focus new inputs or unfilled role badges.
    - Reveal insertion controls and input deletion controls on hover or keyboard focus. Keep insertion controls available on touch devices and devices without hover.
24. Place the budget below the provider connection and keep its dollar icon inside the input boundary.
25. Show the provider logo, OpenRouter name, and stacked connection status in a bordered identity card, with actions beside them and a visible logo in both themes.
26. Expand API-key entry inline within the provider card, use its available width, and disable Connect until a nonempty key is supplied.
27. Make Generate full-width with a 24px diagonal arrow at the right, 13px vertical padding, and 16px horizontal padding.
28. Separate Settings sections with 28px vertical padding, use a 320px theme selector constrained to the available width, and show account controls, including the filled account sign-in button for anonymous users, Inference heading, and small muted provider explanation.
29. Use the established medium-weight grid title, muted prompt, starting position, and spacing.
30. Place Pause or Resume after the title/prompt and before Edit.
31. Display model IDs in grid axes with copy feedback and a chain link icon, rotating icons together with row text.
32. Left-align column labels on a tinted background, using 8px vertical and 16px horizontal header padding and a narrow row-label strip of approximately 35px at normal scale.
33. Dragging a column boundary must resize that column by the pointer displacement, including when the initial grid fits the viewport, on desktop and touch devices.
34. Begin with columns at least 340px wide and rows at least 390px high, distributing additional desktop workspace across cells. Fit the whole table width on touch devices by scaling it uniformly, leaving unused workspace below a short grid.
35. Put output controls in a bordered group 8px from the top and right, with 10px rounding, 2px padding and gaps, and 36px buttons. Use diagonal expand arrows and a slash-containing code icon.
36. Use a 52px output footer with a top border, 9px vertical and 12px horizontal padding, muted 32px actions, a diagonal open-output icon, and token arrows following their counts.
37. Hide output footers while a cell is expanded and give the released space to the preview. Expanded content fills the workspace below the complete navbar, with controls at normal scale even when the underlying grid is zoomed. Expansion and collapse preserve the website browsing context, interactive state, and preview viewing state without reloading the output.
    - In expanded output views, use Left and Right arrow keys to move to the adjacent column and Up and Down arrow keys to move to the adjacent row. Keep the current cell at grid edges or when the adjacent cell cannot be expanded. Preserve each preview's state, focus the new cell's collapse control, and return focus to that cell's expand control on collapse.
    - Support navigation from website preview content while preserving arrow-key behavior in editors, interactive controls, and open dialogs. Modified arrow keys keep their normal behavior. Arrow keys outside expanded output views keep their normal behavior.
38. Use medium-weight Markdown headings, 24px preview padding, and clearance beside the first heading for the toolbar. Within grid cells, tables stretch across the preview with rows matching the grid's row height; in expanded views, tables use their natural content size. Scale the document to fit its natural width, including code and table content.
39. Center the generation spinner and Generating label together inside the cell.
40. Center Queued and Paused labels inside cells and omit an active spinner while paused.
41. Edit titles in an inline input occupying 40 percent of the title line, committing with Enter or blur and cancelling with Escape, without separate Save title or Cancel controls. Restore focus to the title action after cancellation.
42. Show the visible progress-count breakdown when hovering or focusing the progress bar.
43. Use a 490px publication dialog constrained to the viewport, with 32px desktop or 24px phone padding, a translucent backdrop, a 23px medium-weight heading, a filled primary Save action, and a borderless Cancel action, without a separate close icon.
44. Place output-format cards above Your grids on the home page, followed by Public grids. Omit the entire Your grids section when the user has no grids.
45. Place each grid-list format icon before its title, retain status at the right, and use unadorned dark titles with the established row spacing.
46. Place the icon-only billing refresh action beside its heading and combine input/output counts in one Tokens column with following arrows.
47. Use the small muted billing introduction and omit the unavailable-charge notice when its count is zero.
48. Keep navigation, theme, and dialog-close controls free of tooltips. Preserve contextual tooltips on output, grid, and axis actions that had them in the original interface. Copy actions retain their existing tooltip while pending and show success or failure feedback afterward, without an additional pending tooltip.
49. Keep the entire navigation popup above the generation progress bar, grid headers, resize handles, output controls, and expanded previews, including its padding and spaces between links. The progress bar occupies the navbar's bottom edge and must not paint across an open menu. Grid layers must remain below navigation while their internal ordering is preserved.
50. Preserve phone page spacing, including the vertical spacing between grid-list sections and stacked axis controls. Truncate untitled grid prompts to one line with an ellipsis, while explicitly saved titles wrap.
51. Keep the grid navbar's bottom border, 36px action buttons with 4px gaps, and a non-shrinking prompt-copy control. Stacked phone axes use 10px gaps.
52. Show a left chevron before Previous and a right chevron after Next in grid-list and billing pagination, retaining the text labels.
53. Opening a grid from a scrolled list must show the grid header at the top of the viewport, including on mobile browsers in desktop mode. Returning to the list through browser history restores its previous scroll position.
54. Keep chat drag handles muted, with grip icons inset within their badge-height containers. Dim the source row immediately when its handle is pressed, before movement, and restore its appearance when dragging ends or is cancelled. During dragging, show an insertion line in the destination gap, using the upper or lower half of a row to select the gap before or after it. Dropping inserts the message at that gap, including at the start and end of the history; clear the marker when dragging ends or leaves the editor. On touch devices, reveal a message's deletion control while its input is focused.
55. For chat messages containing more than five whitespace-separated words, tapping the deletion cross reveals a large red Delete button immediately to its left. Only activating that button deletes the message. Messages containing five words or fewer delete immediately. Dismiss the confirmation when focus leaves the message, Escape is pressed, or the history is edited or reordered.
56. Present standalone errors with an exclamation-mark emoji (U+2757), red-toned text and fill, and a diagonally dashed left stripe. Present standalone warnings with the warning emoji (U+26A0 U+FE0F), yellow-toned text and fill, and the same stripe treatment. Use shared presentation components independently of message contents, retaining compatibility-grid indicators.

See [README.md](README.md) for an introduction, [ARCHITECTURE.md](ARCHITECTURE.md) for architectural responsibilities and boundaries, and [DEVELOPMENT.md](DEVELOPMENT.md) for development and validation guidance.

## 1. Product

### Product goal

> we want to make anything possible in openrouter possible in the app, with warnings and disclaimers

Status: high level product goal that is not a requirement (not achieved yet).

### 1.1. Benchmarking model outputs

1. Slopgrid lets people submit a prompt and compare generated outputs in a two-dimensional grid whose row and column meanings they choose.
2. Support model and case axes for every output type, generator thinking-effort axes for text outputs, and size, aspect ratio, quality, and background axes for images. Cases can contain complete generator inputs and optional text-and-image fields. Judged outputs also support judge model and judge thinking-effort axes as specified in section 3.8.
3. Offer five output types in this order: Markdown, Image, SVG, Static website, and Chat completion. Image generation uses image-capable models; static websites may contain multiple files, which are served without server-side execution. Chat completion uses the MessagesSquare icon and accepts an ordered chat history with optional unfilled messages, using the same text grid dimensions and output controls. Each supplied message has an editable body and a clickable role badge cycling through system (red), user (blue), assistant (grey), and unfilled (purple). Allow insertion at any position, deletion, and drag reordering, with keyboard reordering available on the drag handle. Preserve message roles, order, and body whitespace through saving, Edit, and Fork, and expand grid variables within each message.

   The editor always offers the unfilled role. Inserting or appending after a user message defaults to unfilled; other insertion positions default to user. Focus the new message's editable body, or its role badge when it is unfilled. Selecting unfilled temporarily captures the body and replaces its input with "The model will fill this message with an assistant response." Switching back restores the captured text, including whitespace, for as long as that history editor remains open. Reloading while unfilled restores an empty message. Require a supplied message before the first blank; supplied messages require nonempty bodies except for user messages with attached images. Allow histories without explicit blanks, consecutive blanks, and supplied messages after the final blank.

   Enable provider prompt caching for Chat completion requests. Preserve reusable image and history prefixes as conversations grow, including long runs of supplied messages. Keep each message's images before its own text without changing their message positions. Keep stable routing per cell. Cache availability remains provider-controlled.

   - Attach images directly to individual supplied user messages, with previews above their text and individual removal controls. Accept pasted clipboard images in each user-message input while preserving normal text-only paste. Place an icon-only paperclip file chooser inside the message input, immediately left of the delete cross and with the same styling. Allow image-only user messages. Before changing an attached message's role, require removing its images and show "Remove images before changing this message's role." in the role badge's tooltip, including when its button is disabled.
   - Preserve attachments with their messages through reordering, draft reloads, provider authorization, format switches, Edit, and Fork. Removing a message also removes its attachments from the history.
   - Apply the image upload, local persistence, access, and content-sharing rules in section 3.7 to Chat attachments. Chat completion uses text grid dimensions, accepts images only as inputs, and produces text responses.
   - Reserve each rendered attachment's space from its saved proportions before it loads. In interactive chat views, keep a spinner centered over the gradually loading image without hiding it, and remove the spinner when loading succeeds or fails. Preserve the image's proportions in narrow and expanded views and standalone downloads.

   Fill blanks sequentially within each cell, using only the preceding messages and earlier generated answers. Insert each answer as an assistant message and generate exactly once per blank. If the final template message is a supplied user, assistant, or system message, run one additional inference call using the complete filled history and append its assistant response. A template ending in an unfilled message finishes with that blank's response. Render the completed conversation as messenger-style bubbles without visible role labels: assistant messages on the left, user messages on the right, and centered system messages with a subtle red tint. Preserve Markdown formatting and attached images within their respective messages, including trailing supplied messages. Use the same conversation view while streaming, when expanded, and when opening an output directly. Raw view, copying, and JSON downloads preserve ordered message roles, text, and message-specific image references, with downloads using a .json extension. Stream the completed prefix and current answer. Retain the partial conversation after failure, and restart from the first blank on retry. Saved inputs, Edit, and Fork retain the template rather than generated answers.

   Apply the shared Chat completion budget requirements in section 3.5. Aggregate usage across calls and keep thinking separate from the transcript. Reuse requires valid reported input-token counts for every required call and every generated answer to fit its destination call allowance at current prices. Use the original output token limit when reported output usage is unavailable, and regenerate when a required call or input-token count is unavailable.

4. Show generation progress as it happens, retain completed results, and let owners publish their grids afterward.
5. Keep all calls needed to produce a cell's output within one generation attempt.
6. Apply sensible request and generation rate limits without imposing deadlines on accepted inference.
7. When a user action receives HTTP 429, show the rate-limit message, preserve their inputs and completed results, and leave the action available for an explicit retry. Validation, admission, and rate-limit rejection before a grid is saved must leave the user on the form without creating a grid.
8. Retrying the same grid-creation submission after a lost response or reload must recover the existing grid rather than create a duplicate. Once a grid is saved, open that grid even if generation cannot start or its startup acknowledgement is lost. Recover its current generation state before offering Resume, and do not restart inference merely by replaying creation.

## 2. Interface, navigation, and presentation

### 2.1. Visual language

1. Use a dim, slightly warm light theme and a subtly warm dark theme. Settings offers System, Light, and Dark; System is the default and follows system appearance. On desktop, show a sun icon in dark mode and a moon icon in light mode; activating it immediately switches to and saves the opposite theme.
2. Show the custom 5x5-cell SVG project mark to the left of the website name on every page, including mobile and touch devices at every width and orientation. Give the word "grid" the same accent color as the logo squares.
3. Use permissively licensed stock interface icons alongside official OpenRouter and GitHub brand assets. Brand icons must remain recognizable and uncropped.
4. Keep buttons consistent throughout the interface, with restrained borders, padding, and corner rounding. Secondary buttons, including the hamburger and theme controls, have no borders. Output-type cards should have larger icons and labels without excessively rounded corners.
5. Use concise, distinct headings and labels without repeating information already visible in the section.
6. Explicit theme changes use the polygon reveal from https://theme-toggle.rdsx.dev/, reversing direction for light and dark, regardless of motion preferences. Switch immediately when view transitions are unavailable.

### 2.2. Navigation and page layout

Show a small-text footer on every page except the grid page, with "source code" linking to https://github.com/klntsky/slopgrid, "follow @klntsky for updates", and "contact" linking to mailto:klntsky+slop@gmail.com, separated by centered dots. Only "@klntsky" in the updates text links to https://twitter.com/klntsky.

1. The logo opens `/`, which combines output-format selection, Your grids when populated, and Public grids. Selecting a format opens `/create` with that format selected.
2. Keep navbar link labels uppercase, with readable desktop text and enough space for grid information. Use matching gaps between the brand, action buttons, and title/prompt group.
3. For navigation, use the primary input capability independently of viewport width or orientation. Touch-primary devices use a hamburger menu anchored close to its button and keep theme selection in Settings. Mouse-primary devices show navigation links directly alongside the theme toggle, including when secondary touch support is reported. Keep compact grid action buttons on the first navbar row where they fit. At widths of 480px or more, place the grid title, prompt, and byline in the center of that row between the logo and actions; below 480px, give that information a full-width second row.
4. Give "Your grids" and "Public grids" matching large heading styles. Keep separators only between grid entries in the lists.
5. Billing and Settings use the ordinary centered content-column layout.
6. Convey publication state through the available grid actions, placement in the public list, and a lowercase "published" label in the owner's grid list. Unpublished entries show their lowercase generation status.
7. A missing grid should show its 404 promptly without retrying. Keep the error message focused on the missing grid.
8. Connection loss appears as a small bottom-right label with a rotating preloader and must not shift page layout. Generation preloaders must visibly spin.
   - During temporary network, timeout, rate-limit, or service failures, retain any loaded grid and show this connection indicator instead of a page error.
   - Automatically recover the current grid state and live updates through brief or sustained outages, including when opening or reloading a grid during an outage. Recovery refreshes state without replaying user actions.
   - Suspend background recovery while the page is hidden or offline. Resume when the page becomes usable, respecting any server-requested cooldown.
   - Authentication and permission failures show their error instead of retained protected content.
   - Offline access uses available cached grid data. Without cached data, retain the existing offline error and manual retry while offline, then automatically load the grid when connectivity returns.
9. In the Public grids heading, show "See what others have created" after a centered dot, using a smaller font size than the heading. Introduce the billing history with "Each inference attempt appears here, including retries, failures, and cancellations. OpenRouter bills your account directly."
10. Failed grid-list requests offer a retry for the affected list without reloading the page. Failed GitHub sign-in and OpenRouter authorization show visible failure feedback and retain the corresponding sign-in or connection action for retry.
11. Paginate Your grids and Public grids independently with 20 entries per page, newest first and grid ID ascending for equal creation times. Show Previous, Next, and the visible range and total only when a list has more than one page. Disable unavailable directions and pagination while fetching. Preserve each list's page in the home URL through refresh and browser history navigation. Clamp pages beyond the available results to the last page, and omit Your grids when its total is zero. Keep pagination buttons at the same screen position after page changes, including transitions to and from a shorter last page.
12. Show available grid lists and their confirmed star states on the initial home-page render and keep upcoming pages ready for navigation. Returning home from creation or a grid should reuse available list data and prepare missing favorites before showing the home listings. Keep personalized data scoped to the requesting user.

### 2.3. Tooltips

1. Tooltips have consistent behavior and a pitch-black background with white text in both themes. Show them only on controls and indicators specified to have a contextual hint. Showing or hiding a tooltip must not shift the surrounding layout, including the cost and spent values. Keep tooltips within the viewport, outside clipping containers, repositioning as needed during scrolling and resizing. Support hover and keyboard focus. Escape dismisses either kind of tooltip without moving keyboard focus.
2. Use hints only to explain a non-obvious action, icon, or value, consistently across the frontend.
3. Explain the budget as "Used to calculate each output's token limit." Use the cost and spent hints specified in section 7.1.
4. Give token-arrow indicators "Input tokens" and "Output tokens" hints. Supported compatibility checkmarks do not get tooltips.
5. Budget hints use field-level interaction.
6. Use the current pause hint specified in section 6.3.
7. When Generate is disabled, its tooltip explains the current blocking reasons and works on hover and keyboard focus. Omit it when Generate is enabled.

### 2.4. Clipboard actions

1. Copy actions show pending, success, and failure feedback, announce their state to assistive technology, and retain a stable accessible action name. Prevent duplicate writes while a copy is pending and allow retry after failure. Apply this behavior to prompt, output, link, and model-ID copying.

## 3. Grid creation

### 3.1. Form and output selection

1. The creation-page call to action is "Create your own AI model benchmark". The layout heading is "Specify grid layout", followed by a centered dot and "What should the rows and the columns of the grid be?". Put fixed model, thinking effort, and image settings outside the row and column axes in a separate "Specify common parameters" section between the layout and prompt sections. Use uniform typography for all common-parameter names. Make the Rows and Columns labels larger without enlarging their controls, with each label followed by a colon and its parameter-type dropdown on the same line on desktop and mobile. Separate common parameters with whitespace, not divider lines. Omit this section when it has no parameters, keeping subsequent section numbers consecutive. Arrange common Size, Aspect ratio, and Background inputs in a single row that wraps on smaller screens, with Quality below when present.
2. `/create` owns the complete creation form, including output-format selection. Opening it directly restores the saved draft or starts with SVG selected. Clicking the selected output type deselects it and returns to `/`, preserving the draft inputs. Clicking a different output type changes the selection within `/create`. Home always shows discovery independently of the saved draft, with all output types unselected. Preserve the creation page's scroll position on refresh and browser history navigation, while new route visits start at the top.
3. Preserve the in-progress setup through provider authorization and restore the applicable setup when editing or forking. These flows return to `/create`.
4. Put an icon-only swap button between the row and column selectors. It has no border and swaps axis types, selected values, and corresponding prompt-variable references together.
5. New image grids start with Model rows and Quality columns, with Auto as the only selected quality and no models selected. SVG and Website grids start with unselected model rows and thinking-effort columns with Model default checked. Markdown grids start with thinking-effort rows with Model default checked and unselected model columns. Restored drafts, Edit, and Fork preserve their saved layout and selections. Every generation must use an explicitly selected model, including when model is a fixed setting rather than an axis.
6. Grid creation has no application limit on prompt length, axis-value length, model-ID length, submission size, number of axis values, cells, or requested parallel workers. Accept these inputs subject to OpenRouter's limits. Actual concurrency follows the shared worker allocation policy.
7. Arrange short axis choices, including aspect ratios, size presets, quality, background, and thinking efforts, as inline checkboxes that wrap onto additional rows as needed. Keep each checkbox and its label together.
8. Clear the creation draft after successful grid creation so the next format selection starts a fresh setup. Preserve drafts through failed or unacknowledged creation attempts. Edit and Fork explicitly restore the selected grid's setup.
   - Keep the submitted setup unchanged while image uploads or grid creation are pending. Leaving the creation page preserves any newer draft and navigation choice when an earlier request finishes.
9. Markdown, Image, SVG, and Static website prompts accept image attachments alongside their text. Preserve compatible complete inputs through reload, authorization, format changes, Edit, and Fork. A prompt and its images are one user-message input; changing to Chat completion preserves that message and its attachments. Merge attached images with referenced case-field images for generation, and include the resulting input context when judging supported output types. Markdown, SVG, and Website support image-only prompts; Image generation retains its nonempty instruction requirement.
10. Each applicable parameter has exactly one source: common, rows, or columns. An ordinary dimension compares one parameter using the existing model selector, checkboxes, or custom-size controls beneath its native Rows/Columns dropdown. Keep the swap control between the two ordinary axis-control areas.
    - Always offer selectable "Single row" and "Single column" modes in their respective dropdowns, and label the case-dimension choice "Multiple cases".
    - Use the Rows and Columns dropdowns to replace an ordinary dimension or return it to a single position. Keep those controls as the sole ordinary-axis conversion actions; case-table parameter headers retain their individual return-to-common crosses.
    - Put a compact "define multiple cases" button in each common parameter's header, including prompt/history and judge fields, with an enumerated-list icon before the label and an upward-turning arrow after it. With one active case dimension, apply the parameter directly. With both active, offer an anchored destination menu containing "Row cases" and "Column cases". Disable empty destinations and disable the action until a nonempty case dimension exists, with the tooltip `Select "Multiple cases" for rows or columns first` available while disabled. Support keyboard navigation, Escape dismissal, and focus restoration.
    - Only selecting "Multiple cases" enables case editing, independently for rows and columns. Case mode is independent of numbered fields. Put case tables below and outside the Rows/Columns control container, under the separate "Define your eval cases." section heading. Stack "Row cases" before "Column cases" when both are active, without tabs. Use the same large numbered heading style and separator width as "Specify grid layout" and advance following section numbers when it is present. Ordinary dimensions retain their controls outside the tables.
    - Show each case table whenever at least one case exists, including a single blank case. Hide only an empty table and keep its "new case" action available. Ordinary model counts, image attachments, and enabling judging do not enable a case table. Show one overall row, column, and output-count summary after the case editors.
    - Include all parameters owned by each case dimension in its table. Row cases run down the table; column cases run across it. Equal or blank values do not change the editor or merge cases. Cases on both axes produce their Cartesian grid of outputs.
    - Keep case labels and parameter headers visually distinct from editable cells. Rotate complete row-heading groups, including their controls, with text and controls aligned along the same axis. Size the rotated header strip to its contents with little horizontal padding. Use compact action groups and inputs that grow with their contents without resize handles. Grow case rows to contain input text, attachments, and feedback, keeping neighboring cells and following rows clear.
    - Fill case-table prompt and numbered-variable cells with borderless text inputs while retaining a visible focus outline. Keep normal visible borders on dropdowns and model-selection filters.
    - Reorder row and column cases with draggable handles, retaining keyboard reordering and moving each complete case together. Put each handle before its case name, below the name in rotated row headings. Put the plus-icon "new case" and "new variable" buttons together below the table, in that order, without separate header add buttons. Keep both actions reachable by keyboard and touch, including repeated additions and horizontal scrolling. Keep the last remaining case protected from deletion.
    - Within each table, append new cases by duplicating the case most recently focused in that table. With no surviving focused case, duplicate its last case; with no existing cases, use normal initial values. Preserve all parameters, complete prompts or Chat histories, numbered-field values, images, and generator/judge model search filters. Copies are independently editable and retain shared image identities. Copying, deleting, and reordering in one table preserve the other table.
    - Keep case and parameter labels visible while scrolling horizontally or vertically within each distinctly named, keyboard-accessible table region, including labels for tall Chat histories. Preserve matrix orientation on phones. Each table scrolls independently without expanding the other table or removing page gutters.
    - Let vertical touch gestures continue scrolling the page when the case table has no remaining vertical scroll range. Keep horizontal panning local to the table and reserve drag capture for explicit reorder handles.
    - Place setup summaries about empty cases and missing case parameters beside the affected table. Place missing ordinary-axis selection feedback beneath its owning selector. Retain field-local validation beside its owning controls as specified in section 3.4, including the deferred empty-model feedback in section 3.2. Tell the user to add a case, add a variable or parameter, or select an axis value as appropriate. For missing case parameters, show "Add a variable or click \"define multiple cases\" for a parameter.", with the action's enumerated-list icon before its name. Combination-dependent validation retains feedback at the responsible fields without adding case coordinates to the message.
    - Within each case field, show compatibility feedback as a warning icon followed by the direct reason. Keep tabular compatibility feedback for common and ordinary-axis parameters.
    - Retain the shared Chat history editor in case cells. Align criterion and YES/NO controls with a quiet Add criterion action. Use one uniform delete-cross control in case-table headers, with precise tooltips distinguishing case deletion, field deletion, image removal, and returning a parameter to common; retain keyboard and touch access. Label prompts and Chat histories directly, and use "common parameters" in their controls.
    - Ordinary dimension dropdown selections replace their parameter. Defining multiple cases for a common parameter adds it alongside the existing case settings and copies its value into every case. Complete generator inputs and judge criteria move only into an existing case dimension.
    - Use an icon-only delete cross in the case-table parameter header to return that parameter to common, with an accessible name describing the action. Returning a case parameter to common preserves identical values. Confirm before dropping differing values and restoring the normal common default; cancellation preserves the complete setup. An ordinary dimension with no remaining parameter has one neutral position.
    - Leaving case mode confirms loss of populated numbered-field text or images, including a single case or several identical cases. Return other case settings to their normal common controls using the same preservation and confirmation rules. Numbered fields have no common-value control.
    - Selecting a single mode returns all parameters owned by that axis to common using the preservation and confirmation rules above, removes its numbered fields, and leaves one neutral position. Preserve the opposite axis unchanged. Keep template text unchanged; references to removed variables block generation until corrected. Selecting single mode on both axes produces a 1x1 grid.
    - Focus the newly available editor after a conversion without taking focus away from an input the user has already started editing.
11. Edit and Fork restore the selected grid's setup as an editable draft, preserving its layout, complete inputs, parameter selections, attachments, and judge criteria. Apply normal validation before Generate. Previously saved grids remain editable and forkable after upgrades, as specified in section 9.
12. Output-format changes preserve compatible parameter selections, case identities and ordering, field contents, and attachments. Confirm incompatible or differing values that must be discarded in one dialog before changing the setup; cancellation preserves all values. An untouched form uses the newly selected format's normal defaults. Axis swaps move the complete case setup and rewrite its template tokens together.

### 3.2. Model and thinking-effort selection

1. Model lists are filterable and alphabetically ordered, with a tall selection area that makes multiple options visible at once.
2. The filter has a funnel icon, the placeholder "Search models," and an always-visible clear cross.
3. Initialize model-axis and fixed-model searches to an empty string for Image and to `latest` for every other output type. This filter must not select a model automatically.
   - For an empty ordinary model dimension, show "Select at least one model" beneath that axis's model selector only after Generate is attempted, including when the opposite axis contains cases. Allow that local validation attempt without uploading files or creating a grid, and clear the feedback when a model is selected. Keep other parameter validation behavior unchanged.
4. Show selected models as removable badges under multi-model lists, including selections currently hidden by the filter. Model-axis badges support mouse and touch dragging and focused arrow-key movement to reorder selections. While dragging, highlight the insertion space between badges, including the positions before the first and after the last badge, and insert the dragged badge there on release. The insertion marker follows the pointer across wrapped badge rows. Insert each newly selected model beside the selected model closest to it in the complete, unfiltered list, before or after that neighbour according to catalog order. Resolve equal distances toward the earlier catalog entry and preserve the relative order of existing selections, including manual reordering. Neither the badge's model name nor its remove button has a tooltip. Removing a model does not focus the model filter; clearing the filter does.
5. Shift-click selects or clears a range of visible model checkboxes according to the clicked checkbox's new state.
6. Use the term "thinking effort." Order efforts by their semantic levels rather than alphabetically or by selection order, and let the effort selector expand to its full content height without an inner scrollbar.
7. A model or effort that is not an axis applies as a fixed selection to the grid. Use the same searchable model selector for the fixed model, with radio buttons allowing one selection. Keep "Model default" thinking distinct from automatic model selection: the former leaves the model's thinking configuration unspecified.
8. Make the complete model catalog, image pricing, and image capabilities available when the page first appears, and keep the catalog current.

9. Show right-aligned input and output prices per million tokens beside text models in both axis and fixed-model selectors. Tooltips show the full input and output rates and any published per-request charge. Preserve published zero prices, and show "Price unavailable" when pricing is missing.

10. Resolve published model alias targets before saving a grid. For catalog aliases without a published target, retain and submit the selected alias. When such a selected alias has a canonical slug, show: "The model alias <alias> is a reference to <canonical slug here>, which is not an established model snapshot. In the future, the alias may move its target without the ability to refer to the old snapshot". Substitute the catalog values in both fixed-model and model-axis selectors. Use the shared standalone warning presentation.

### 3.3. Case inputs and variables

1. Support multiple variable cases independently on rows, columns, or both simultaneously. Each case may own a complete generator input, other case parameters, and optional variable fields. New fields use `$ROW1`, `$ROW2`, and subsequent row tokens or `$COLUMN1`, `$COLUMN2`, and subsequent column tokens. Fields belong to their axis-local case; adding a field does not add grid cells. Ordinary parameters retain exactly one owner.
2. Include variable fields in their axis's layout-parameter table, with their current token names as headers.
   - Row cases occupy rows, with "Case 1", "Case 2", and so on as default row headers and variable tokens as column headers.
   - Column cases occupy columns, with default numbered case headers above them and variable tokens as row headers.
   - Rotate row headers 90 degrees, matching the result grid.
   - Each cell has a text input that grows and shrinks to fit its contents and available width, without manual resize handles. Include a compact image file chooser, attachment previews, and individual removal. Accept text, images, or both, including pasted images.
   - Enter variable references directly in prompt, Chat, judge-system-prompt, and judge-criteria text. Complete inputs and judge text owned by either axis can reference fields from both axes. Below a common prompt or Chat editor, show the active variable names in one comma-separated list prefixed with "Variables available: ".
   - Rename variables from their token headers. Variable names contain only uppercase Latin letters, digits, and underscores, and are unique across both axes. Convert lowercase Latin letters to uppercase when saving a name. Reject other characters and duplicate names without changing the variable or its references. Clearing a name restores its default token when that name is available.
   - Renaming a variable updates its references in common and case-owned prompts, Chat messages, judge system prompts, and judge criteria together. Preserve its values and images, including literal variable-like text inside its values.
   - Rename cases from their case headers. Case names are independent of variable names and parameter values. Clearing a case name restores its default numbered editor label.
3. Offer "new case" and "new variable", with controls to remove cases and fields while retaining at least one case. Variable fields are optional, including after removing the last active field. Keep table overflow locally scrollable on narrow screens. Start with one empty case and no variable fields; impose no application limit on either count.
4. Replace each variable token with that field's text at its exact position. Treat inserted field text literally rather than expanding it recursively. Attach a referenced field's images once to the merged message, even when its token occurs repeatedly. Keep attachments on their referencing messages.
   - Keep default numbered token identities stable when fields are deleted. Remaining numbers may have gaps. Added fields receive new numbers rather than reusing deleted numbers, and references to deleted fields block generation until corrected.
   - Recognize references as complete tokens. `$ROW1` and `$ROW10` refer to different fields, while lookalike text such as `$ROW1suffix` remains literal. An uppercase reference must name an active field. This includes `$ROW` and `$COLUMN` if used as explicit names. Unknown names and deleted fields block generation until corrected.
5. Expand variables independently in generator prompts, Chat messages, and judge criteria. A field used only in judge criteria supplies its reference text and images to the judge without exposing them to the generator.
6. Before generation, require each active case dimension independently to own a consumed generator or judge parameter, or to have variable fields referenced by the generator or judge. Case-owned complete inputs do not require dummy variable references. Require every referenced field to exist on its referenced axis. Unused fields are allowed. Validate generator inputs and judge criteria against every row-column combination, including user-only image substitutions.
   - For unused-variable feedback, use "<variable> is not used anywhere", replacing `<variable>` with the actual token, for example "$ROW3 is not used anywhere".
7. Preserve case names, variable names, field text, and attachments through reload, authorization, format changes, axis swaps, Edit, and Fork. Swapping axes exchanges default numbered template references, including judge criteria, without rewriting literal text inside fields. Custom variable names follow their fields.
8. Previously saved variable setups retain their default numbered names without changing their effective generator inputs or judge criteria.
9. Complete generator input has one source: common, row cases, or column cases.
   - Keep a common prompt or Chat history in its existing input section. Its "define multiple cases" button follows the destination-selection rules in section 3.1.
   - Once case-owned, show the complete editor in each case cell under "Prompt" or "Chat history", and remove the common editor. Prompt-based formats retain their text-and-image editor. Chat cases retain the full role, message, unfilled-message, and attachment editor; histories may have different roles, lengths, and generated-turn positions.
   - Moving input into cases copies the complete value, including image references. The header's delete cross returns it to common using the preservation and confirmation rules in section 3.1; clearing images does not make otherwise identical inputs differ.
   - Select the input for each cell before expanding its variable references once. A case-owned prompt or message body may itself be a template, while text inserted from a variable field remains literal.
   - Keep the output format global. Preserve single-user inputs and their images between prompt-based formats and Chat completion. Changing a multi-message or non-user history to a prompt requires one atomic loss confirmation and resets only the incompatible input values; cancellation preserves the setup.

### 3.4. Compatibility presentation

1. Expand final cell parameters, verify their compatibility, then apply warnings and validity to the form. Use the same compatibility checks for authoritative submission after resolving model aliases. Perform these checks during setup, not later execution stages.
2. Check only actual row/column intersections. Attribute each conflict to its affected cells and controls, including common parameters, case values, numbered prompt fields, message attachments, prompt images, and judge criteria. Show feedback beside each owning control, including ordinary axis controls when no case table is present. Case-owned judge feedback belongs in the layout table, and common judge feedback belongs in the Judge section.
   - Route canonical validation failures through the same field paths for common values and case values. Show all failures beside their owning controls, including individual criterion questions, Chat messages, numbered fields, model selectors, and image settings. Keep case-owned errors in their case cells. Expose invalid state and the local feedback description on the actual input control, including numbered-variable text inputs, so assistive technology announces the error while editing. Editing, reordering, and ownership changes update the feedback immediately.
   - Deduplicate each control's error messages by their text, independently of the case that produced them. Show each distinct message in a separate error block. Error text omits case coordinates, and each input describes all of its local error blocks for assistive technology.
3. Preserve compact model-by-value compatibility tables for thinking effort and image settings. Use a dash for combinations absent from the resolved grid and an explicit Mixed result when the same model/value pair has different outcomes in its actual cases. Show affected case coordinates and reasons in details. Use case-specific feedback for structured inputs that do not fit this matrix.
4. Show advisory tables when a known unsupported combination exists, retaining unknown results within that table. Also show blocking eligibility feedback when required capability support is unverified. Keep Model default selectable and omit it from thinking-effort tables because it leaves the provider's effort unchanged.
5. Use checkmarks for supported combinations, warning icons for unsupported combinations, and a question mark for unknown support. Supported checkmarks have no tooltip. Warning details identify the selected conflicting values and affected cases; unknown results identify missing support information. Accessible names include the model, value, and support status.
6. Check complete image settings against individual provider endpoints, including consumed image counts. One provider must support the complete combination; support split across different providers is insufficient. Attribute combination conflicts only to the involved settings and attachment fields. Size/aspect mismatch feedback remains available while unrelated inputs are unfinished.
7. Thinking-effort and image-setting compatibility remains advisory. Required generator image-input capability and judge eligibility are blocking, including when required support is unverified. Check consumed attachments throughout Chat templates, including future supplied turns, before allowing generation. Unreferenced fields and judge-only images do not require generator vision. Missing ordinary pricing or capability metadata does not invent a generation prohibition.

### 3.5. Budget and automatic parallelism

1. Text generation requires a per-cell monetary budget, defaulting to $3 per attempt. Preserve saved budgets. It covers estimated total cost, including input, output, and thinking. Image generation does not require a text budget; a missing or invalid text budget must not block image generation after a format change or draft restoration.
2. Label the compact field "Budget limit per cell," prepend a dollar icon, and reserve enough input padding to keep the value clear of the icon. It must not stretch across the form's full width.
   - Budget is an inference setting below provider setup, not a common parameter or a row/column choice.
3. Translate each call's monetary allowance into an output-token limit after reserving a conservative estimate of input cost and any known request fee at applicable model prices. Respect the model's completion limit and remaining context capacity, using context capacity when the completion limit is unavailable. Output and thinking share the output-token allowance. Reject a call before sending it when its calculated allowance cannot cover input and at least one output token. Constrain provider routing to the unit prices used for the calculation when available. The budget controls the requested token limit; actual charges depend on provider usage and pricing, and streaming cost estimates do not stop a running call. A retry gets a new attempt allowance. Missing pricing or context limits, including Auto Router metadata, must not block generation; the creation form's existing warning is sufficient. When a budget cannot be calculated, let the provider determine the output allowance for the selected model.
4. The creation form chooses parallelism automatically from available balance and estimated unfinished work, using conservative estimates when information is unavailable. Judging does not introduce displayed cost estimates or spending caps.
5. The request is a concurrency ceiling, subject to backend capacity and fair allocation, rather than a reservation of workers.
6. Recalculate automatic text concurrency from unfinished cells after artifact reuse and on Resume; retain existing grids' saved explicit counts on Resume. New form submissions use automatic selection, including Edit and Fork. Initial recommendations do not guarantee sufficient balance for later calls.
7. Show advisory text warnings near the budget, listing affected models and their highest estimated maximum call costs across expanded prompts. Prefix each model warning with the same warning icon used in compatibility tables. Group repeated models across thinking efforts and other axes into one warning per model. Show unknown estimates explicitly, including when the same model also has calculated warnings. The $3 fallback is not a calculated model maximum.
8. Use this tooltip for a calculated reduction, filling only the placeholders: "The max cost you specified ($<insert here>) is lower than the cost of this model's available max_output_tokens at the current price ($<calculate here>). This causes slopgrid to set max_output_tokens for an inference call to a lower value than what the model supports, effectively increasing the chance of a failure due to insufficient tokens to produce a response. Consider increasing your inference cost limit: model providers charge for failed requests anyway."
9. For Chat completion, share the cell budget across every generated reply, including the final completion when needed. Before each call, divide the remaining budget equally among the remaining calls and calculate its token limit using the accumulated history, including earlier generated replies. Carry unused allowance forward to subsequent calls.
10. After each successful Chat completion call, subtract its provider-reported cost when available. Otherwise, use reported input and output token counts at that call's prices, including any known request fee; if those are unavailable, use its latest streaming cost estimate. Reserve the entire allocated share when no cost estimate is available, and keep the remaining budget at or above zero.
11. For Chat completion that requires one inference call, calculate preflight costs and budget reductions from each cell's expanded input history. Include every supplied message consumed by that call, including variable interpolation. Use these calculated costs for automatic parallelism and the usual per-model budget warnings.
12. For Chat completion that requires multiple inference calls, reserve the full cell budget for automatic parallelism. Show one pipeline warning for the setup rather than repeating it per model. Count generated replies, including the final completion when needed; use the largest per-cell count when case histories differ. Keep model-specific warnings for missing pricing or token limits. Preserve provider-controlled token limits when the metadata needed to calculate a call's limit is unavailable.
    - Use this warning, replacing `<N>` with the call count: 'This setup uses <N> "unfilled" chat history entries. Inference will run <N> times. We can't pre-compute a hard max_output_tokens limit in advance based on the budget, because we don't know how many tokens will be produced by the first run (next run's inputs are previous run's outputs + new messages). For this reason, we can't guarantee that the budget limit per cell will be enough to cover the whole pipeline. However, we do guarantee that the total budget limit will not be exceeded: for subsequent calls, max_output_tokens is computed based on the remaining cell budget'

### 3.6. Inference-provider setup

1. Provider connection controls belong in the creation form and Settings. Label the section "Inference provider setup" and use a compact OpenRouter status row with the provider identified once.
2. Show Connect when disconnected. In creation, a connected row links to Settings; in Settings, offer Disconnect and a less prominent Change connection action.
3. The connection row shows the connection-checking state while a check is pending and offers retry when a check fails. Generate's blocking tooltip says "Connect OpenRouter." whenever no connection is confirmed, including while the initial check is pending or after it fails.
4. Offer both manual API-key entry and OpenRouter OAuth.
5. Use this Settings note: "More providers coming in the future. For now, use bring-your-own-key feature on OpenRouter to get inference without paying OpenRouter's markup".

### 3.7. Image generation and attachments

1. Image dimensions can compare Size, Aspect ratio, Quality, or Background alongside models and complete input cases. Keep the selected model explicit when neither dimension contains models.
2. Size offers resolution presets and a Custom option with Width and Height fields. Common Size has one pair; a size dimension supports multiple pairs alongside selected presets. Both dimensions must be positive whole numbers before generation. Aspect ratio, quality, and background remain selectable when capability warnings exist.
3. Attach images to common or case-owned prompts, individual supplied user Chat messages, or numbered case fields. A mentioned field contributes its text at the token and its images once to that message. Fields used only in judge criteria supply their images only to the judge.
4. Keep selected files in the browser until Generate. Retain them across reloads and authorization, report local storage failures, and upload only on submission. Reuse existing uploads for Edit and Fork; after a failed upload, retry only remaining files, including after reload.
5. Save attachments with the grid. Private images remain accessible to their owner or through an owned grid using them; publishing shares that grid's attached images. Image settings affect inference parameters without being inserted into the prompt.
6. Unnamed case headers show variable field text and small image previews in field order. Explicit case names take priority as specified in section 4.3. Clicking a preview opens the full-page image view, with the same collapse and Escape behavior as generated images.
7. Right-align OpenRouter's published image output rates in model lists, preserving per-image and per-megapixel units and displaying token rates per million tokens. Show ranges within the same unit and keep different units separate. Tooltips list providers, additional charges, and pricing tiers. Missing prices display "Price unavailable"; rates are independent of selected settings.
8. Accept PNG, JPEG, and WebP uploads up to 20 MiB per file. Reject unsupported formats and oversized uploads visibly.
9. Scalar image settings start at Auto, leaving the choice to the provider. Common/case source changes follow section 3.1, and swaps preserve selected values.
10. Store identical image bytes once across uploads and grids using content-addressed storage. Record proportions once per distinct content, preserve filenames and access permissions, and retain explicit grid/image links so future deletion can identify shared content.

### 3.8. Judged output

A case is one grid-axis configuration and can own generator parameters, judge
parameters, and a rubric. A criterion is one yes/no question within that rubric;
adding a case and adding a criterion are separate operations. Case additions
follow section 3.1 and copy the source case's complete configuration, including
its rubric when criteria belong to that case dimension. Adding a criterion
appends one empty question with expected answer YES to the selected rubric.

1. Add optional judging as the numbered second-to-last creation section, immediately before "Inference provider setup", headed "Add a LLM judge" followed by a middle dot and "evaluates the output".
   - Enable or disable judging with a checkbox slightly larger than inline checkboxes, using the existing themed checkbox styling. Clicking the complete heading toggles it.
   - Keep the heading at the same viewport position when toggling adds or removes common parameters above it. Keep section numbering consecutive.
   - Checking creates one empty criterion with Correct answer Yes, an unselected judge model, and Model default thinking effort. Disable the checkbox for Website output.
2. Display criteria in an unruled table layout with the following controls:
   - Each criterion has an editable question with placeholder "a yes-or-no question about the output." and a clickable badge toggling its boolean correct answer between green YES and red NO, defaulting to YES.
   - Match the answer badge to role-switch badge styling and the initial single-line input height, retaining that height for longer questions.
   - "Add criterion" has a plus icon and appends an empty question with Correct answer YES.
   - Support pointer and keyboard reordering with the chat editor's move handles, keeping each question and answer together.
   - Use the chat editor's deletion cross and flow: five or fewer whitespace-separated words delete immediately; longer questions require inline "Delete" confirmation, dismissed by Escape, editing, or leaving the input.
   - Removing the last shared criterion disables judging and unchecks the section header. Removing a case's last criterion keeps judging enabled and requires completing that case before generation.
3. Keep common judge model, thinking effort, system prompt, and criteria controls in the Judge section. Label the editable, growing text-only system-prompt field "Judge system prompt" and initialize it with the existing judging instructions. An empty value omits that system message. Ordinary judge-model and judge-effort dimensions use the normal axis selectors outside the case table. Edit judge parameters assigned to a case dimension in that dimension's single layout table. Per-case system prompts and criteria require a case dimension, not numbered fields. Without a judge, disable its dimensions and omit its settings. Reuse searchable model selection, effort ordering, alias warnings, and advisory effort compatibility. Judge selectors use text-model pricing even for image grids, with "Search judge models" and "Clear judge model filter".
4. Preserve the judge system prompt, criteria text, and boolean answers, including No, through draft reload, authorization, Edit, and Fork. Format changes follow section 3.1, preserving compatible judge settings and confirming incompatible data loss. Website removes judging and shows "Websites do not support a judge." Unchecking the judge checkbox removes only judge parameters and preserves generator cases. An ordinary dimension left without parameters has one neutral position; common generator settings remain common.
5. Require at least one nonempty yes/no criterion, a boolean correct answer on every criterion, an effective judge model, valid efforts, and exclusive parameter ownership. Eligible judge models have verified text output and structured-output support; SVG and Image outputs, image-bearing generator context, and image-bearing judge criteria also require image input. Offer judging for Markdown, Chat completion, SVG, and Image. Image grids offer thinking effort for the judge.
   - Validate generator and judge model eligibility once during setup against the images each consumes and the output type, including attachments on future Chat turns.
6. Use "Add at least one criterion." for an empty criteria table and "Enter a yes-or-no question for each criterion." for a blank question. Use "Select a judge model.", "Add a judge to use judge dimensions.", "No compatible judge models are available for this output type.", "The judge model must support structured outputs.", and "The judge model must support image inputs for SVG and Image outputs." for the corresponding validation failures.
   - Use "The judge model must support image inputs." when a judge cannot receive images in its input context or criteria.
   - Require criteria for every case owned by the selected criteria source, with a valid question and expected answer in each rubric.
7. Show "Judge calls are not counted towards the generation budget." Execute judge calls independently of generation-budget limits and record their actual charges in Billing.
8. Show criterion results in the cell's judgment view.
9. Keep exactly one source for each judge parameter: shared by all cells, or owned by row or column cases. Each case may have its own system prompt, questions, criterion count, and expected YES/NO answers. Judge model and thinking effort follow the same exclusive-source rules.
   - Copy a shared rubric into the selected row or column cases using the destination-selection rules in section 3.1, focus the first criteria editor, and retain a single active source.
   - Edit per-case criteria within the same layout table as that case's generator input, optional numbered fields, and other parameters. Row cases run down the table, and column cases run across it, matching the grid orientation. Use the existing criterion controls within each case, with accessible groups named "Row case N judge criteria" or "Column case N judge criteria". Case additions, removals, and swaps update all of their parameters together.
   - Returning per-case criteria to common follows section 3.1: preserve identical rubrics, or confirm dropping differing rubrics and restore the normal empty criterion. Keep no inactive competing source or case-selection fallback.
   - Preserve rubric association when adding or removing cases and swapping axes. New cases follow the case-copy rules in section 3.1, retaining their source case's questions and YES/NO answers; when no source case exists, use the normal empty YES criterion. Replacing a dimension uses the same confirmed value-dropping rules as other case parameters.
   - Resolve the selected rubric against each row-column combination, including variable text and images from either axis. Match result counts, expected answers, and displayed questions to that cell. Changing only its rubric leaves generator artifact reuse available.

### 3.9. Skills

1. Put the optional Skills section immediately above Judge. Show repositories in an unnumbered list with a cross button for each entry. Accept up to ten public GitHub repositories by web URL or raw Git URL in each setup. The editable URL field offers presets for pstack, gstack, superpowers, and icare.how skills. Selecting a preset fills its URL, revision, and subfolder; all three remain editable.
2. Share one complete skills setup across the grid or assign one complete setup to each row or column case. A setup includes both the repository list and Skill context. A case may use no repositories.
3. Each repository has a revision and a subfolder. A blank revision uses the default branch. The subfolder starts at `skills`; clearing it selects the repository root. Revisions accept text variables from either axis.
4. Resolve each cell's effective revisions to commit hashes before saving the grid. Edit and Fork keep literal revisions pinned and offer the original branch when known. Keep variable revision templates editable, and resolve them again when creating a new grid. Compare pinned commits, selected folders, and Skill context when deciding whether to reuse an output.
5. Reject grid creation if any selected checkout exceeds 2 MB. Load valid Agent Skills from the selected subfolder and skip invalid skill folders. Reading a checkout does not execute repository code.
6. Offer these Skill context modes for generation:
   - "Include every skill" adds each skill's full instructions to the initial context.
   - "Load on demand" adds only skill names and descriptions. During text inference the model can read a skill by name. Image generation supports only "Include every skill".
7. When a completed output used on-demand skills, show an icon next to Open output in its cell footer. Hover on desktop or tap on mobile to see the unique names of the skills the model read. Reopening or reusing the output preserves the list.

## 4. Grid layout and metadata

### 4.1. Table geometry and gestures

1. The grid fills the page below the navbar, with the same overall layout during generation and after publication. Both row and column headers remain sticky, and the top-left corner cell is empty.
2. Rotate row labels 90 degrees counterclockwise and keep header/cell text readable. The row-label column should fit its contents.
3. Keep the first row compact in height and the label column compact in width through restrained header padding. Size output cells independently.
4. Page-height filling may expand output rows, but must never stretch the header row. Its height stays natural through viewport fitting, zoom, resizing, and restoration of saved sizes.
5. Users resize output columns and rows through their corresponding header edges. Each shared edge controls the column to its right or row below it, including the last output row. The header row and label column themselves are not resizable. Resizing permits column widths from 120 to 20,000 pixels and row heights from 160 to 20,000 pixels.
6. Remember output dimensions for each grid in the current browser without sharing size preferences with other browsers. Restoring output sizes must preserve the header's natural height.
7. Support pinch zoom whenever a touchscreen is present, regardless of screen width. Start by fitting the table to available width, up to its unscaled size, and prevent zooming out beyond that width fit. Keep tall grids vertically scrollable rather than shrinking them to viewport height. Limit zooming in to three times the table's unscaled size, with scrolling in either direction when zoomed content exceeds the viewport. Apply the same width fit after restoring saved dimensions or changing viewport size.
8. Keep one-finger scrolling usable, including within Markdown cells. Horizontal swipes over chat histories and judgment results scroll a wider grid, while vertical swipes scroll their contents. Zoom the grid rather than the application navbar.
9. Click-dragging empty grid areas scrolls both axes. Drags starting on images, website frames, Markdown or thinking previews, interactive controls, and resize handles retain their own behavior. Image padding belongs to the draggable grid, while images retain their centered, aspect-ratio-preserving fit.

### 4.2. Title, prompt, author, and price

1. Title and input text are separate values. A new title is empty. Grid lists use a custom title when set; otherwise, use an expanded prompt that replaces each variable in a common input with that field's values across its axis cases, in order, formatted as (value1|value2|...). Use attachment filenames for image-only prompts, Chat messages, and fields. Limit the expanded prompt to 160 characters, including a trailing "..." when truncated, without splitting Unicode characters.
   - For case-owned prompts and Chat histories, expand the input against each row-column combination, including references to fields from the opposite axis. Combine distinct results in grid order, retaining filename fallbacks for image-only inputs and fields.
2. In the navbar, show "Set Title" when the owner has not set a title, or the title when set, followed by a centered dot and the original input text. For a common Chat history, include message roles and bodies in order. For case-owned inputs, include each case's original prompt or history under its "Row case N" or "Column case N" label. Keep variable references unexpanded in this text. Owners can set or change the title independently of the input, including after publication.
   - Navigating directly between grids, including through browser history, shows the destination's title and controls. An earlier grid's pending title edit or dialog must not follow the user to another grid.
3. Limit titles to 40 characters. Neither the title nor "Set Title" may be ellipsized.
4. Title text is dark in light mode and white in dark mode. Prompt text uses the same accent color as "grid" in the wordmark.
5. Collapse long input text, with a hover element showing the complete text.
6. Place an icon-only "Copy prompt" button directly after the inline input text. Copy the complete input text described above, excluding the custom title.
7. Show the author near the title, followed by "cost $0.NN" and, for the grid owner only, "spent $0.MM", separated by centered dots.
8. Truncate both grid totals to two decimal places in the UI. While generation runs, animate a gradient wave across the cost and spent text themselves. Judge-only work does not animate generation costs.
9. Every grid exposes a "Parameters" panel beside the input-copy control, available to every authorized viewer. Show its common generator input, applicable model, thinking effort, image settings, and judge settings. Display Chat roles and message bodies in order, judge questions with their expected YES/NO answers, and attachment thumbnails with filenames that open the saved images. Parameters owned by cases appear in the corresponding grid headers instead of the common panel when the case has no explicit name. Show unspecified scalar image settings as "Auto". Fit the panel to narrow screens, scroll its content within the viewport, and return keyboard focus to its control after dismissal.

### 4.3. Progress and actions

1. Place the progress bar as a thin line under the navbar. Completed and failed cells both count as finished; failed segments are red and successful segments retain the accent color.
2. Show a pulsing spark moving left to right during generation.
   Pending cells in a paused grid display "Paused" without an active generation spinner; pending cells in an active grid display "Queued".
3. Put the pause/resume action after the title/prompt and before Edit. Edit and Publish are compact icon-only controls using the same visual treatment.
4. Before publication, Edit immediately cancels active inference and returns to parameter selection with the existing setup restored. Generating the edited setup creates a new grid and can reuse matching completed artifacts as specified in section 10.
5. After publication, offer Fork to restore the setup for modification and generation using the forking user's own connection. Its icon depicts a branch splitting from a continuing main branch.
6. Use an explicit case name as its final row or column header, ahead of parameter-derived labels. Use that name for the cell's row or column description and output download label. When a case name is unset, retain the existing header presentation. Show all parameters owned by that row or column case. Model IDs retain copy-result feedback and an OpenRouter link opening in a new tab, with icons following the header's orientation. Keep generator model IDs unprefixed; identify judge models with "judge model: ". Prefix scalar values with their lowercase parameter names, including "thinking effort: ", "judge thinking effort: ", "size: ", and "aspect ratio: ". Label variable fields with their current tokens, such as "$ROW1:" or "$ANIMAL:", and show their text and image previews in field order. Complete-input headers include their attached-image previews; rubric headers include the questions and expected answers. Use "Case N" for an unnamed axis position with no owned parameter values.

## 5. Outputs and streaming

### 5.1. Shared controls and output preservation

1. Place icon-only Open output, Copy output, and Download output controls at the bottom left of cells as applicable. Open output opens a separate tab.
2. Copy copies the output content and is not shown for websites. Download saves a website as a ZIP containing its files and relative paths.
3. Download filenames follow `<prompt>.slopgrid.com.<grid-id>.<row_parameter>.<column_parameter>.<extension>`. Normalize filename components, replacing spaces and characters unsuitable for filenames with underscores. The domain in this pattern is product-facing filename text.
4. Preserve generated Markdown source verbatim. SVG previews and saved output must apply consistent, limited repairs for surrounding code fences, incomplete trailing markup, a missing root namespace, and unescaped ampersands in CSS, including comments. Preserve valid SVG markup and all other generated content.
5. Preserve generated output independently of metadata edits and publication, without an application output-byte limit.
   Show Expand and view controls when a cell has output or thinking content to inspect, is generating, or is already expanded. Omit them from empty queued, paused, and failed cells. Keep output links, copying, and downloading conditional on available output.
6. Treat an unsuccessful completion reason as a generation failure rather than silently accepting incomplete output. When reported thinking tokens exhaust the requested output-token limit without producing output, show "The model spent all of its <limit> output token limit on thinking without producing output - this is a common failure mode of some models indicating that the thinking level is too high for the task", substituting the actual limit (for example, 234K). Preserve its thinking trace and charges.
7. Raw, Thinking, and Judge are mutually exclusive content modes. Their buttons show a consistent, visibly recessed pressed state in the website's selected colors. Selecting a mode releases the other two; selecting the active mode again returns to output with all three mode buttons unpressed.
   - Keep every available mode control visible in each view, including Raw while thinking or judgment results are displayed.
   - Keep Raw and Thinking icons and control names stable: "View raw" and "Show thinking".
   - On mobile touchscreens, unselected mode buttons keep their neutral appearance after taps instead of showing hover styling.
   - Raw source uses the preview's default font size in a monospace font, preserves the source text and line breaks, and wraps words and long tokens to the available width. Use vertical scrolling rather than content-fit zoom for Markdown source and chat JSON, including expanded cells.
8. Expand has an independent pressed state while the cell is expanded. Expanding or collapsing preserves the selected content mode, and switching content modes preserves expansion.
   - Its tooltip is always "Expand", in both expanded and collapsed states.
9. Grids configured with a judge show a compact, left-aligned bottom mode switcher. Outputs, Thinking, Judge results, and Benchmark results form one borderless segmented control with vertical separators. The bottom panel fits the control without extra vertical padding. Outputs, Thinking, and Judge results select the corresponding view across all cells while preserving individual cell controls and expansion. Benchmark results replaces the grid contents with row and column score charts. Grids without a judge do not show this bar.
   - Outputs uses a palette icon.
   - Derive pressed states from the views displayed in every cell, including individual cell changes. When completed, valid judgments are available, show and press Benchmark results by default, including when the first judgment completes while the grid is open.
   - Remember manually selected bottom-bar modes and individual cell modes for each grid in the current browser across reloads and navigation. Restore these selections instead of applying the default, and preserve them as further judgments complete. A selection on one grid does not change another grid's selection.
   - Judge results is pressed exactly when all cells show judgments. Outputs is pressed exactly when all cells show rendered output. Raw source does not count as rendered output.
   - Show Thinking only when at least one cell has a thinking trace. It is pressed exactly when all cells with traces show thinking; cells without traces do not affect this state, regardless of the view they display.
   - Preserve the same visibly recessed pressed treatment as the cell mode controls.
   - Benchmark results is the only pressed mode while its results are displayed. Selecting Outputs, Thinking, or Judge results restores the grid in the selected cell view.
   - Combine correct criterion answers over all criterion answers from completed, valid judgments with available output. Compare each answer with its criterion's expected answer, including expected NO answers. Weight each criterion equally rather than averaging cell percentages.
   - Show the correct/total score and percentage for each row and column in its chart. Exclude pending, failed, and invalid judgments from scores. Show "No completed judgments" when a group has no valid completed judgment, distinct from a completed 0% score. Update results as judgments complete.
   - Display both "Row scores" and "Column scores" bar charts with the corresponding row and column names in their legends. Use explicit case names when set, otherwise parameter-derived descriptions or "Case N" for unnamed cases without parameters. Keep all groups visible in their original order, with a common 0-100% scale. Fit both charts beside each other when space permits and stack them on narrow screens.

### 5.2. Markdown

1. Render Markdown formatting while displaying embedded raw HTML as text. Use consistent heading hierarchy, paragraph spacing, code backgrounds, blockquote styling, and theme-aware table borders. Reserve space for controls so they do not obscure content, and keep scrollbar space stable.
2. Render Markdown incrementally into the same rendered layout used for completion, retaining the preview and scroll position throughout.
3. Let code blocks take their full natural content width, then scale the whole Markdown document to fit the cell width. Scrolling is vertical only. Use a monospace font with equal advance widths for spaces and full-block characters and natural line spacing for rendered code blocks in grid previews and direct output pages. Use the same font for Markdown source views.
4. Add an icon-only raw-view toggle with a code icon to the left of Expand. Raw mode shows the original Markdown as unformatted source.
5. Keep raw view available during streaming.
6. Put Expand in the top-right corner. Expansion occupies the grid workspace while keeping the navbar visible; collapsing restores the grid's layout and viewing state.
7. Open output carries the app's currently resolved light or dark theme into the standalone Markdown page, including when the app follows the system theme.

### 5.3. Images and SVG

The SVG generation prompt must require a well-formed standalone XML SVG document, prohibit all XML and CSS comments, and require XML escaping in text, CSS, and attribute values.

1. Display generated images and SVG as images that always fit the cell. Provide an icon-only Expand button that opens the output in the grid workspace while keeping the navbar visible. Collapse or Escape restores the grid layout, viewing state, and button focus. SVG previews continue streaming while expanded.
2. During SVG streaming, apply the same limited repairs as for saved output. Continue updating the preview while thinking is shown, and reveal the latest preview when switching back to output.
3. Do not reject SVG merely because markup validation considers it malformed or unconventional; browsers may still recover it.
4. Reuse available completed SVGs and images when revisiting or expanding them, without a repeat download.
5. Center images horizontally and vertically in ordinary cells and expanded views, retaining their aspect ratio. In ordinary cells, shrink images to fit and leave smaller images at their natural size, keeping the empty space available for dragging the grid. In expanded views, scale images up or down to fit the available space.

### 5.4. Static websites

1. Generate a static bundle containing `index.html` and optional supporting files of any extension, including files without an extension. Accept generated assets regardless of file type or contents and serve them statically without server-side execution. Bundle paths remain confined to that output's files.
   - Reject bundles that use a path as both a file and a directory as a failure of that cell. Preserve its charges and allow other cells to continue without restarting generation.
   - During streaming, preview mutually compatible files as they arrive; reject conflicting paths when validating the completed bundle. A path superseded before its file contents arrive must not block the effective file's preview.
2. Stream website previews as file contents arrive, including partial files. Show entry-page content before all supporting assets have arrived. Place the streaming "Generating" indicator on the left, clear of the token counts.
3. Load generated CSS, module scripts, and relative assets correctly inside private frames and when opening or reloading a direct output URL. Direct tabs render the website at its separate output URL without a frame wrapper. Live output hosts must allow normal browser capabilities, including network requests, storage, computed audio, WebAssembly, forms, downloads, popups, and permission-gated APIs. Browser permission prompts and cross-origin rules still apply. Preserve output authorization and prevent generated pages from reading, replacing, or modifying the user's application session.
4. Keep the current website preview visible until the next preview is ready. Streaming updates and the transition to completed output must avoid a blank-frame blink.
5. Preserve document and scrollable-panel positions across preview updates. Display the latest content without reverting to an older preview.
6. Pause, failure, and a new attempt must not retain a stale temporary website preview.
7. Provide icon-only expansion for streaming and completed websites in the full grid workspace while keeping the navbar visible. Websites remain interactive and keep receiving streamed updates while expanded. Collapse or Escape, including Escape from inside the website, restores the grid layout and button focus.

### 5.5. Thinking traces

1. Capture provider-exposed thinking whenever available, stream it separately from output, and store it for later viewing.
2. Add an icon-only button to the left of Expand that toggles between cell content and the corresponding thinking trace displayed as raw text. Use a brain icon. Thinking uses a fixed readable font size with word wrapping and vertical scrolling, without scaling text to fit its content width, during streaming and after completion, including expanded views.
3. While output is empty, show arriving thinking automatically; also stream it whenever the cell is explicitly in thinking mode.
   Automatically follow new thinking at the bottom until the user scrolls up. Preserve that reading position as more text arrives, and resume following when the user scrolls back to the bottom. Appended content and layout changes must not stop following.
4. Keep trace state associated with the correct cell and attempt. Late events or fetch responses must not replace the thinking for a newer attempt.
5. Preserve captured thinking across completion, failure, pause, normal restarts, and routine deployments, with the same access policy as the corresponding grid. Emergency shutdowns or process crashes may lose thinking that has not yet been persisted; already persisted thinking must remain available. Do not mix trace files into generated website bundles or downloads.

### 5.6. Judgment results

1. Show the scales control and its score in the top cell toolbar immediately after Thinking, once judged output generation has completed, including expanded cells. Y is the criteria count and X counts verdicts equal to their configured correct answers. The completed accessible name is "Judgment: {X} of {Y} correct".
   - Use "Show judge results" as the control's tooltip.
2. The scales control switches between judgment and output. Preserve manual cell selections as specified in section 5.1; completed judgments use the grid-level Benchmark results default when no mode has been selected.
   - Output, thinking, and judgment are alternate views. Selecting one replaces the other within the cell. Preserve the selected presentation across expansion and collapse.
   - Fill the available cell viewport edge to edge with a flat cell-colored results surface, including resized and expanded cells. Scroll within the results view when its content exceeds the viewport.
   - Show inset shadows only along the top and bottom edges where more results remain: top when scrolled away from the start, bottom when scrolled away from the end, and neither when all results fit.
   - Use unruled rows with a status icon, criterion text, and plain explanation side by side. Wrap the displayed predicate title in `not()` when its expected answer is false; retain the original criterion text for editing and judge requests.
   - Keep adjacent criterion rows contiguous so crossing their boundary switches the shared hover without clearing it.
   - Show icon-only verdicts: green/check for a matching answer and red/cross for a mismatch, with accessible Correct/Incorrect labels.
   - Preserve the judgment selection on outside clicks. Escape retains expanded-cell collapse behavior. Preserve the output's raw/rendered selection when switching views.
3. While judging is running, show a spinner before /Y in place of the numerator. Replace it with X after a validated result completes. Queued, paused, retrying, and failed judgments show -/Y and neutral unresolved criteria. Accessible labels and panel states are "Judge queued", "Judging...", "Judge paused", "Waiting to retry judging...", and "Judging failed: {error}".
4. Evaluate every criterion in order against the generated output, independently of the configured correct answers. Report the actual yes/no answer and a nonempty explanation for each criterion. Compare answers with the configured correct answers to determine the score. Missing or extra results, invalid types, empty explanations, malformed output, and unsuccessful completion fail judging. Use "The judge returned an invalid structured result." for invalid results.
5. Judge completed Markdown text, ordered chat messages, images, or a PNG rendering of the completed SVG.
   - Run judging as a chat completion, with the completed artifact or conversation before the judge instructions and criteria. Preserve chat message roles and image positions, using the same image placement as generation.
   - Retain original SVG output and downloads.
   - Fit the SVG rendering within 1024x1024, preserving aspect ratio and transparency and shrinking only when needed. Use consistent font rendering and self-contained image resources.
   - Report "Could not render this SVG for judging." when rendering fails, preserving the SVG and leaving judging failed.
   - Unavailable generated output reports "The generated output is unavailable for judging."
6. Completed generation remains available for output, raw view, thinking, copy, and download while judging runs or fails, subject to ordinary access control. Cache ready output independently of judgment completion; display cached verdicts as saved results.
   - Wheel scrolling over judgment results scrolls their contents first. When the results cannot scroll further in that direction, scroll the grid page.
7. Synchronize judgment reading positions across the whole ordered criteria list, accounting for different criterion heights, spacing, and scrollable ranges.
   - Map the full bounds of each ordered vertical area, including padding and unused space, and interpolate corresponding positions continuously around the interaction's vertical focus.
   - On every hover, confirmed tap, and native-scroll update, align the corresponding fractional area position at the same percentage of each viewport's height, subject only to native scroll limits.
   - Keep source scrolling native. Touch scrolling and scrolling without a hovered source item hold the gesture's starting viewport percentage while applying that alignment.
   - Continuously derive desktop focus from the exact cursor position, including movement within an area. Vertical cursor movement can scroll peers without scrolling the source.
   - During continued hover and desktop scrolling, recompute the same proportional alignment from the current source position, focus, and area bounds, independently of earlier peer positions. Peers may move in either direction as needed to maintain that alignment.
   - Maintain the invariant "scrolling without moving the mouse is the same as scrolling and refreshing the mouse position", including native scroll completion, delayed input delivery, and layout changes beneath a stationary cursor.
   - Returning to the browser window with unchanged cursor position, source scroll position, and geometry leaves every view's scroll position unchanged.
   - Keep each view at its latest synchronized position when the cursor leaves an area, cell, or grid, or changes synchronization groups.
8. Highlight the criterion under the cursor in every judgment view in the grid. Desktop scrolling updates both highlight and alignment for the item beneath a stationary cursor, so returning to idle hover retains that alignment. Clear the highlight when the cursor leaves the criterion rows.
9. On touchscreens, a confirmed tap establishes a persistent comparison focus and reading line at the tapped viewport percentage, highlighting and revealing the matching item in every view.
   - Finger contact alone changes neither the selection nor peer positions. Native swipes use the retained reading line rather than the finger's grab position. Without a prior focus, use the source viewport's upper third.
   - Keep the reading line at the same viewport percentage across repeated swipes and when another cell becomes the scroll source, including cells with different viewport heights.
   - Highlight the item at the reading line when scrolling begins, and hold that highlight through dragging and native momentum. When scrolling settles, highlight the item now at that line without moving any view.
   - Tapping another point updates the focus and reading line. Tapping outside clears the emphasis while retaining every view's final reading position.
   - Multiple fingers release synchronization without moving the views. Preserve native scrolling and grid pinch zoom.

### 5.7. Chat history scrolling

1. Pair messages by their position in rendered chat histories across the grid. Use the [same scroll-following behavior as judgment results](#56-judgment-results): focus-relative whole-history mapping, desktop cursor alignment with retained synchronized positions, and persistent touch comparison focus through native dragging and momentum.
2. Use the same full-width rectangular area for each message's hover and position mapping, including the space around its bubble. Keep adjacent message areas contiguous and cover the unused space at the end of short histories while preserving the visual spacing between bubbles.
3. Apply a very subtle tint to the corresponding message bubble in every chat history while its area is hovered or touch-selected. Preserve the bubbles' role colors and alignment. Apply the active comparison tint to matching messages as they arrive in streaming histories, including while the cursor or touch selection remains unchanged.
4. Follow rendered chat histories as a group, separately from judgment views. Raw text and thinking keep independent scrolling.

## 6. Inference, scheduling, and recovery

### 6.1. Worker allocation

1. Share available generation capacity across users and their grids.
2. Aim to give each eligible user at least one worker when possible, then distribute capacity as evenly as possible. Give a newly freed worker to an eligible user with the fewest active workers.
3. Count a user's allocation across their grids. Respect requested grid/session concurrency ceilings as well as the global cap.
4. Do not cancel active work or reserve idle slots merely to rebalance. When limits change, allow existing work to finish while applying limits to new dispatches.

### 6.2. Balance, errors, and retries

1. Check available OpenRouter balance before starting or resuming inference. Image generation below $3 shows a top-up popup with an explicit Continue anyway option; that option uses automatic parallelism for new grids. Text generation uses calculated parallelism for new grids and OpenRouter's admission decisions. Existing grids retain their saved explicit counts on Resume. Fully reused unjudged grids require no inference balance check; fresh judging always requires inference admission.
2. Billing interruptions must let users fix the problem and retry repeatedly without breaking the flow. Preserve completed cells and regenerate only unfinished work.
3. Retry provider rate limits with increasing delays, honoring provider retry guidance while allowing other users' work to continue. Automatically retry temporary in-flight spending-limit billing errors only when OpenRouter supplies retry guidance; otherwise pause for user intervention rather than automatically retrying the billing failure.
4. Among provider errors, only pricing or billing errors may automatically pause queued batch work. Other provider failures, including age verification, model access restrictions, and invalid or missing credentials, fail only their affected cells while other cells and grids continue. Preserve the provider explanation on each failed cell. Recoverable infrastructure persistence failures suspend new dispatch as specified in section 9.
5. Propagate provider error messages and codes to the client and retain them with failed cells, including after reload and publication.
6. Ongoing generation continues regardless of elapsed time until it finishes, fails, or the user cancels it.
7. Recognize exhausted OpenRouter key, workspace, and guardrail budgets reported as HTTP 403 as billing interruptions, while other permission errors affect only their cells.

### 6.3. Pause, resume, and updates

1. Pause immediately cancels active generation for that grid, removes queued work, and discards unfinished output previews. Completed outputs remain intact. Pause and Edit must remain effective even when saving is temporarily unavailable. Interrupted unfinished work remains available for explicit Resume after a restart.
2. Resume restarts unfinished cells, including retries, while preserving completed outputs. It must remain possible after dismissing an interruption popup.
3. Use a red stop-square icon for the stop/pause action and the hint "Work can be resumed later, unfinished responses will be lost".
4. Keep the grid updated while queued or active generation, cancellation, or saving can still change its results or charges. Reloading or reconnecting must recover the current state and continue receiving updates. A storage failure must not unnecessarily stop authorized live progress or present unsaved completion as durable. Deny access when authorization cannot be checked.
5. Delayed updates must not move title, output, thinking, status, or price backward, including after a restart. Retries must show content from the current attempt.
6. Interrupted unfinished work requires an explicit Resume, preserving completed outputs.
   - Cancelling an automatic retry through Pause, a billing interruption, or restart clears its temporary error from queued work. Preserve errors on failed tasks.
7. Live updates send changed fields and newly appended output or thinking without repeating the accumulated text or unchanged cells. Reconnecting recovers changes since the last received update when its recovery state is available; otherwise send one current snapshot and continue incrementally. Bound recovery storage and keep it isolated by viewer and grid. Prefer resumed live updates to full-grid downloads, and keep retry throttling through repeated short-lived connections.
8. Multiple tabs receive live updates independently. Bursts of generation updates must not force an actively reading tab to reconnect.

### 6.4. Shared generation and durable judging

1. For judged grids, generate once per distinct generator setup and use the identical committed artifact in each member cell. Judge comparisons do not create additional generation calls. Waiting members consume no generation workers; each judgment uses ordinary worker allocation independently.
2. Generation failure affects dependent cells; judge failure affects only its judgment. A false verdict is successful judging, not an inference error. Overall cell completion waits for judging, and publication follows the existing unfinished/failed-cell policy.
3. Preserve committed generation and completed verdicts through Pause, recovery, and Resume. Resume retries only unfinished stages. Preserve temporary-error retries and billing pauses without duplicate requests after cancellation or storage retries.
4. New grids always need fresh judgments. Reload, Resume, and duplicate creation replay do not repeat completed verdicts. Do not cache verdicts or reuse judgment attempts or usage across grids.

## 7. Costs and billing

### 7.1. Per-cell and grid prices

1. Show cost information per generation. Display input tokens with an upward arrow and output tokens with a downward arrow, using `$` without a redundant USD suffix.
2. Show running input and output token counts alongside each text cell's running price, using the same layout and arrows as final counts. Estimate usage from input, visible output, and available thinking while streaming, mark estimates as approximate, and replace them with provider-reported usage when the call completes. For Chat completion, combine completed calls' reported usage with the current call's estimate; show an aggregate token count or cost only when that value is available for every contributing call. Use a monospace font for the per-cell counts and price to reduce text movement.
3. The cost total is the sum of successful generation outputs currently shown on the grid plus running generation estimates. Deduplicate shared generation, including when judgments are pending or failed.
4. The spent total is the sum of all reported generation and judge charges for this grid plus running generation estimates, including failed, cancelled, and retried calls. Replace each running generation estimate with its reported charge without counting the attempt twice; discard its estimate when work stops. Judge charges also appear in Billing and do not change grid Cost, generation token counts, or generation estimates. Show spent only to the grid owner and omit it from responses to other viewers.
5. Keep both totals' two-decimal UI truncation separate from stored billing precision. Cell charges and billing amounts use two to eight fractional digits, distinguishing unavailable costs from zero. Display a positive charge below the precision limit as "<$0.00000001" so it is never shown as zero.
6. The cost tooltip is "Generation costs for this grid, not including failed attempts". The spent tooltip is "Generation and judging costs for this grid, including failed attempts".

### 7.2. Billing history

1. Provide a separate billing page that records every actual inference call, including retries, failures, and cancellations. Do not include unbilled catalog, balance, or OAuth calls as inference charges.
2. Attribute each call to its grid and provide a link to that grid. Show the call's local start timestamp, model, thinking effort, and provider error code alongside its error message when available.
3. Retain reported charges for unsuccessful calls. Do not turn missing provider cost information into an invented zero charge.
4. Billing follows ownership: anonymous users see their session's history, and signed-in users see their account-owned grids' history, including grids claimed on sign-in.
5. Keep provider finish reasons out of the current UI.
6. Show an aggregate reported-charge total and call count, including the count of calls with unavailable charges. Provide a manual Refresh billing control and a Call column showing each call's `direct`, `image`, or "Judge" phase. Judge entries show their actual judge model and thinking effort, including retries and failures. Present 50 calls per page with Previous and Next controls and the visible range and total, showing pagination only when there is more than one page. Refresh automatically while calls are running and disable manual refresh while fetching. Show loading and empty states. Keep the table horizontally scrollable on narrow screens and truncate long grid links within it.

## 8. Identity, publication, and access

### 8.1. Anonymous and GitHub accounts

1. Require both GitHub OAuth credentials at startup. Fail if either is missing or blank. Users are anonymous by default and can always choose GitHub sign-in. Settings contains an Account section with sign-in for anonymous users, or linked GitHub identity and sign-out when signed in, accessible on both touch and mouse devices. Show account-loading and retry states when session lookup is pending or fails.
2. A GitHub identity displays as the GitHub icon followed by a username linked to the profile. Otherwise display "by Anonymous". Show authors near grid titles and in public grid listings; omit authors from the owner's own grid list.
3. Account ownership persists when a GitHub username changes. Refresh display identity on sign-in.
4. On sign-in, atomically claim the current anonymous session's grids for the account, including their billing history. Never claim another account's grids.
5. Account grids and billing are accessible across browsers signed into that account. Signing out removes account access; newly created anonymous grids belong to the current anonymous session.
6. Preserve the initiating inference connection during identity changes so signing in or out does not silently replace credentials or interrupt accepted work.
7. Freeze author attribution at first publication. Later claims, sign-ins, or profile changes must not rewrite a published grid's author; unpublished grids may show the current identity.
8. Preserve access across browser restarts without periodic sign-in for as long as the browser permits, until the user signs out or access is revoked. Clearing browser session data removes that browser's access.
9. Only the latest sign-in attempt may complete. Starting another attempt or signing out cancels earlier pending and in-flight sign-ins, including when the newer attempt is cancelled or fails.
10. Offer GitHub account selection on every sign-in, including signing in again after signing out of Slopgrid.

### 8.2. Inference credentials

1. Keep OpenRouter connections browser/session-scoped; do not attach them to the GitHub account or copy them to other browsers.
2. Remember manually entered keys only in the current browser. The server may use them for connection checks and generation but must not retain them after they are no longer needed for execution.
3. Support OpenRouter OAuth connections alongside browser-stored manual keys, with each flow's credential lifecycle handled independently.
   - Disconnect cancels pending and in-flight OpenRouter authorization. Only the latest connection attempt may save its credentials, and each callback is single-use.
4. Public responses must not expose credentials, session ownership tokens, or private runtime data.

### 8.3. Publication and discovery

1. New grids are private. Publish opens "Control who can see this grid" with radio choices "Keep private," "Accessible by link," and "Listed publicly," plus Save and Cancel. The publishing button shows its Tippy tooltip even when disabled.
2. Saving Keep private closes without publication. First publication requires confirmation, with Confirm, Cancel, and a "Don't ask again" preference remembered in this browser only after successful confirmation. Failure to save browser preferences must not block publication.
3. Use this confirmation text: "This projects aims to facilitate model benchmarking and research, and we don't want valuable data to disappear. For this reason, making a published grid private is impossible."
4. Publication is allowed when every cell is complete or failed, or when the grid is paused with unfinished cells. Published unfinished cells without committed output appear as failed with the error reason "Not generated" and no error code. Preserve committed outputs, judgment state, and existing failures. Running cells prevent publication; published grids cannot resume inference.
5. Publishing permanently locks generation inputs and outputs and prevents returning to private visibility. Public grids cannot be deleted so that benchmark data remains available. Title editing remains allowed independently.
6. Provide an owner-visible route and control to promote an already link-accessible grid to public listing. A publicly listed grid cannot be demoted to link-only or private visibility.
7. Link-accessible grids are readable by anyone with the link but excluded from public discovery. Public grids appear newest first on the home page beneath Your favorites and Your grids when present, or directly below output-format selection otherwise, including the owner's own public grids.
8. Give public discovery its own loading, empty, and failure states, and refresh relevant lists after publication. Show format icons and authors without exposing ownership/session identifiers or nesting profile links inside grid links.
9. Retain copy-link and fork controls for published grids. Dialogs must support keyboard operation, focus restoration, disabled controls while saving, and visible request errors.
10. Public grids may have an optional, globally unique slug claimed by the owner when publishing or afterward if no slug has been claimed. Slugs contain only lowercase Latin letters, digits, and hyphens, with at least one hyphen. A claimed slug is permanent and cannot be changed or removed. Slug links use the root path, such as `/my-cool-grid-1`. Existing grid links remain accessible, while listing links and Copy link use the slug when present. A failed slug claim must not publish the grid.
11. Validate slug naming as the user types, display errors below the field, and reserve error space so typing does not shift the layout. Leave an empty optional slug valid and disable Save while naming is invalid. Use this naming error text exactly: `Use latin characters, numbers, and at least one hyphen. Example: "my-grid1"`. Prepend a fixed `slopgrid.com/` prefix to the editable slug field.
12. Place the slug field beside "Listed publicly:" with "your-chosen-slug" as its placeholder after the fixed `slopgrid.com/` prefix, wrapping below the radio choice on narrow screens. Match the input height to the other visibility rows. Use one border and focus indicator around the prefix and editable value; clicking the prefix or field padding focuses the input and selects public visibility. Keep validation text compact below this row without an error banner or extra reserved space beneath the message.

### 8.4. Output isolation and private access

1. Private output belongs to the owning user account and is accessible from any live session signed into that account, including direct output links in another browser. Anonymous grids remain accessible through their anonymous browser identity until claimed on sign-in. Knowing a grid, output, preview, download, or thinking URL does not grant access to another user or an unauthenticated visitor.
2. Enforce ownership and session access for every output format, website asset, preview, download, and thinking trace. Retain offline copies of visited ready outputs and pages for the current session. Sign-out and observed session changes clear those offline copies. Offline access cannot observe remote session revocation until reconnection.
   - Reads started before an observed session change must not expose the previous session's private response or fall back to the new session's private cache.
3. Give each live generated website its own origin, isolating application cookies and site data and the cookies and site data of other outputs. Allow live iframe content the browser's normal capabilities, including network access, scripts, workers, WebAssembly, storage, forms, popups, downloads, audio, and permission-gated APIs. Browser permission prompts, user activation, and cross-origin rules still apply.
4. Generated HTML must not access or modify application sessions or another output's private data. Authorize application-hosted output files against the requested output and its viewer; external resource requests remain available under normal browser rules.
5. Offline website copies use self-contained cached resources and cannot access application cookies or site data. They make no network requests.

### 8.5. Starred grids

1. Store favorites on the backend for the signed-in account or the current anonymous browser identity. Anonymous favorites survive reloads and browser restarts while that browser identity remains available, including session rotation. Keep separate browsers and accounts isolated. On sign-in, merge the current anonymous favorites into the account without duplicates. Users can star any grid they can view without changing its ownership or access rules.
2. Render a clickable star in every grid listing and inline to the left of the title editor on the grid page, matching its height without offsetting the byline. Use a filled star for a favorite and an outline otherwise. Keep listing stars separate from navigation links.
3. Show "Your favorites" above "Your grids" when the user has starred grids. Render it with the initial grid lists rather than a separate favorites-loading message. Hide Your favorites after the last star is removed. Your grids continues to list all owned grids, including starred ones. Your favorites can appear when the user owns no grids.
4. Give Your favorites independent pagination and list grids newest first. Include favorites beyond the currently loaded Your grids and Public grids pages. Preserve the other listings' selected pages when navigating Your favorites.
5. Use "Add to favorites" and "Remove from favorites" for accessible labels and tooltips. Anonymous stars save directly without redirecting to sign-in. Support keyboard activation and visible focus.
6. Keep copies of the same star in sync across listings, the grid page, and open application tabs. Saving or removing a star in one tab updates the other tabs' favorite lists, totals, pagination, and visible stars without a reload or return to those tabs. Refresh missed changes when a suspended tab resumes or becomes active again.
7. Disable stars while saving and show "Saving favorite". Preserve the confirmed state when a request fails, display the error with "Retry", and expose retry controls when favorites cannot be read.

## 9. Availability and updates

1. Web and interface updates must preserve accepted inference, including queued work, output, thinking, and charges. Browsers reconnect automatically after a brief connection interruption.
2. An inference-machinery update stops accepting new work and lets accepted grids and unsettled calls finish without a cancellation timeout. Cancelling maintenance restores admission.
3. Open browser tabs retain access to their frontend assets across updates. Routine deployments preserve grids, outputs, credentials, and sessions.
   - After configuration upgrades, existing saved grids remain viewable, editable or forkable under their normal access rules. Preserve their effective per-cell inputs, Chat histories, judge criteria, attachments, grid and output links, publication metadata, completed work, and billing history.
4. Temporary storage failures pause new generation while preserving accepted work and its results. This includes later provider calls within an active Chat completion; wait for billing writes before issuing another request, and allow Pause to cancel the wait. Continue automatically after recovery unless the user has paused or maintenance is underway. A storage interruption must not require manual Resume or cause duplicate provider charges.
   - Apply the same recovery to temporary failures while loading input attachments and completed artifacts for judging, preserving the current attempt without repeating provider calls.
5. Recovery from disk-full errors is outside the supported failure-recovery scope.
6. If web initialization fails, terminate the web process with a failure status so its supervisor can restart it. Report readiness only after initialization succeeds.

### 9.1. Progressive web app and offline navigation

1. Make Slopgrid installable as a progressive web app.
   Use the dark-theme background and logo colors for its SVG app icon.
2. Cache every ready output the user visits, across Markdown, Image, SVG, Static website, and Chat completion formats. Cache the supporting files needed to view a ready website output and the attached images in a completed conversation.
3. Exclude outputs still being generated from the offline output cache. A visited output becomes eligible when generation completes. During a temporary disconnection, keep already-loaded output visible across all formats, including incomplete previews and raw and expanded views, while showing the global reconnecting badge for live grids. Preserve loaded website documents and their local state instead of replacing them with offline copies. Resume live output after reconnection.
4. Cache fetched pages and their fetched data so the user can navigate those pages offline, including fetched grid-list pages and visited grids.
5. Refresh mutable grid data and resume live progress after reconnection. Reuse already-loaded ready output and thinking bodies; fetch missing bodies when the connection returns. Share foreground grid refreshes with offline retention when they need the same saved state. Keep authentication exchanges and inference mutations out of the offline cache, and do not queue mutations for automatic submission after reconnecting.
   - Cancelling the last consumer of a grid read also cancels any active transport retry. Shared readers and offline retention continue while another consumer still needs that read.
6. Use `slopgrid` as the installed app name and `Generate and compare AI outputs in a grid.` as its description. Use `This page isn't available offline.` and `This output isn't available offline.` when the respective cached content is unavailable, with `Retry` for retry controls.
7. Keep cached content replaceable: evict older cached data when a quota error prevents a write, and preserve online operation when storage is unavailable. The server retains the original grids and outputs.
8. Cache uploaded image bytes aggressively while keeping private caches scoped to the current account or anonymous session. Recheck private-image access before online reuse, reuse cached bytes when the content is unchanged, and clear private cached content on logout or account changes. Keep visited completed conversations and their attachments available offline.
9. When an upgrade invalidates an obsolete offline data format, discard the affected cached snapshots rather than showing incompatible data. Preserve the server's grids and outputs; visiting them online repopulates their offline copies.

## 10. Reusing completed artifacts

1. Edit and Fork retain the source grid through draft reloads and provider authorization. Above Generate, show "Reuse existing artifacts from the previous version", checked by default, with the tooltip "Copy existing artifacts with matching generation settings that fit the token limit". Hide this checkbox for creation without a source, and regenerate every cell when it is unchecked. Connection requirements apply even when all generation can be copied; balance checks follow section 6.2.
2. Search only the selected accessible source grid, including owned private grids and other users' published grids. Reuse committed generation with matching settings that fit the destination's computed token limit, choosing the first eligible cell in grid order and one source artifact per destination generation group. A source judge failure does not prevent output reuse. Generate again when the original generation settings cannot be established or the output or thinking is unavailable.
3. Reuse requires equivalent generation settings, including output format, model, expanded prompt, thinking effort, image settings, and ordered reference content. For text, the output and thinking must fit the destination's token allowance. When usage is unknown, the original allowance must fit instead. Changing only the budget does not prevent reuse if the output still fits. Positions, titles, reference filenames, and parallelism do not affect matching; labels that change the expanded prompt do. Auto and unspecified image settings are equivalent, and image generation ignores text thinking settings.
   - For Chat completion, match the ordered message roles and supplied text, image content and order within each message, and the turns carrying the attachments. Moving an image to another message changes the generation input even when its bytes are unchanged. Reused conversations display and export the destination grid's supplied attachment identities and filenames.
4. Copies remain independent of the source and follow the destination's ownership and publication rules. Copied unjudged cells appear complete immediately; judged copies retain committed generation and wait for fresh judging. An entirely copied unjudged grid completes without inference calls. Preserve reported generation usage and original artifact costs in Cost; reuse adds no generation billing entries or spending. Fresh judge calls contribute to the destination grid's Spent. Never copy verdicts or judge attempts/usage.

5. Reuse must preserve per-cell generation failures: an insufficient cell budget affects that cell without rejecting creation of the grid. Missing pricing does not prevent generation or reuse. When the destination has no calculated token limit, matching completed artifacts can be reused without a token ceiling check.
