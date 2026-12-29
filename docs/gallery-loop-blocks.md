# Gallery Loop blocks

The block-native gallery of Visual Portfolio: a `visual-portfolio/loop` block holds
a query, a `visual-portfolio/item-template` inside it lays the items out, and
`item-*` blocks inside that draw one item. `loop-filter`, `loop-sort`,
`loop-search`, `loop-query-total`, `loop-pagination` and the `loop-carousel-*`
blocks are the controls around them.

Gallery Loop blocks are available on **WordPress 7.1 and newer**. On older
versions, saved Gallery Loop blocks render no output. The plugin requires
**WordPress 6.6 or newer**. The legacy blocks are **Visual Portfolio (Legacy)**
and **Visual Portfolio Saved Layout (Legacy)**. See [Saved Layouts](#saved-layouts)
for layouts built with Gallery Loop.

- [For users](#for-users)
- [Anatomy](#anatomy)
- [Block context](#block-context)
- [PHP hooks](#php-hooks)
- [Content sources](#content-sources)
- [Abilities for AI agents](#abilities-for-ai-agents)
- [Block Bindings](#block-bindings)
- [Interactivity stores](#interactivity-stores)
- [URL parameters and caching](#url-parameters-and-caching)
- [Images](#images)
- [Saved Layouts](#saved-layouts)
- [Legacy hooks with no equivalent](#legacy-hooks-with-no-equivalent)

## For users

**A gallery is one block.** A new gallery is locked to its settings, as core
locks a pattern: `templateLock: "contentOnly"` on the loop makes core treat it
as a section. A click on a picture, a title or a filter
selects the gallery, and the sidebar shows what most galleries need, in the
order a gallery is set up: the source's own settings and _Post filters_ for
posts, _Layout_ (grid, masonry, tiles or justified, with columns or slides per
view, the minimum width and maximum count of auto columns, the row height or
the tiles pattern, the image shape, the gap and a carousel's autoplay),
_Filters and sort for visitors_, _Display_ (pagination and how many items),
_On click_ (what a click on the picture opens, and a new tab for a link),
_Lightbox_ while a picture opens one, and _Protection_, who may see the
gallery. Core's _Content_ list above them names the text shown when nothing is
found and the text at the end of the list, so a new gallery's paragraphs carry
those names. The toolbar keeps the width of the
gallery, which core leaves out of a section's toolbar. _Edit pattern_ in the
toolbar opens the blocks and the full settings as before, and _Exit pattern_
locks them again. The editor's setup, the plugin's patterns and the
`create-gallery` ability lock a gallery they make; a gallery made earlier stays
unlocked.
A gallery inside a pattern of the user's own shows the same settings, since its
queries carry the `content` role.

_Filters and sort for visitors_ puts what it adds in one row above the items:
filters at the start, search and sort at the end, wrapping on a narrow screen
(`blocks/loop/quick-settings/structure.js`). The row is a group of nothing but
these controls, of one group of one side, or of a group of the start beside a
group of the end; a group set up in _Edit pattern_ keeps its looks. A row of
any other shape was built by hand and is left alone. A control that is a direct
child of the loop, as the plugin's patterns place one, joins the row. A filter
Pro points at another taxonomy, such as tags, is not the category filter, and
the search field is a Pro switch, since only Pro runs it on the page. A control placed
anywhere else by hand stays where it is, and switching it off removes only it.
The settings find blocks anywhere in the gallery, but not in a gallery nested
inside it. Where they find several of one control or pagination, or a
pagination of no known shape (page numbers are Previous, numbers and Next, in
that order), they say so and leave the change to _Edit
pattern_. Switching between Load More and Infinite Scroll changes only the
trigger, so its own label and styles stay; other changes replace the
pagination where it is. Every change is one step to undo.

**Sources.** A loop shows either posts of any type (with taxonomy filters,
ordering, offsets and manual selections) or a gallery of images managed inside
the block. Visual Portfolio Pro adds social networks and taxonomy sources to the
same picker.

A _Custom Query_ is kept as its author wrote it, with one exception. When the
user who saves it cannot read other users' private posts, the statuses they may
not read are dropped, and the query is written again from what a gallery reads
of it, with the public statuses as its `post_status`. The same holds for a
query for one post by id or slug, which checks no status otherwise. Post types
that are neither public nor viewable are dropped too, from the query and from
the picked post types, unless the user can edit other users' posts or read the
private posts of that type. This runs when a user saves a post, a template or
the description of a media item with a Gallery Loop or classic block, and
whenever a user writes the `vp_posts_custom_query`, `vp_posts_source` or
`vp_post_types_set` meta that Saved Layouts, the shortcode and the Saved block
read; an import or a command run without a user is left alone. The previews of
the editor and the block renderer show such a user's query the same way. A
saved gallery is not restricted when a page renders it.

**Bulk import.** A gallery of images takes a whole folder or a ZIP archive at
once. The first step of a loop and the sidebar of an emptied gallery take drops
of files, folders and archives. Both, and the sidebar of a filled gallery, add
images through one split button (`loop-sources/add-images`): it leads with
_Upload_ on the first step, which takes files and archives, and with _Add media_
in the sidebar, which opens the Media Library. The first step has a _Media
Library_ button right after it. The menu beside the main button holds the other
ways: _Upload files or ZIP_ in the sidebar, then _Upload folder_, _Insert from
URL_ and the import sources below. A user who cannot upload files gets
_Insert from URL_ alone. An archive is
unpacked in the browser, so its size is not bound by the site's upload limit;
the files inside it and inside nested folders are uploaded one by one, three at
a time, and join the gallery in the natural order of their paths (`IMG_2`
before `IMG_10`), whatever order the uploads finish in. System files
(`.DS_Store`, `__MACOSX`, hidden files) are left out, files of another type are
counted and skipped, and so is a file whose name and size match an image the
gallery already holds, so importing the same folder twice adds nothing. The
progress shows under the actions until the last file is in, and leaving the
page meanwhile asks first. A failed file is listed with its reason and _Retry
failed_ sends it again.

**Item image.** On a gallery of images the toolbar of the item image carries
the two media tools the core Image block has: _Crop_ and _Replace_. Both act on
the entry of the item in the loop's gallery — the same entry the gallery
manager edits from the sidebar — so a title, a category, a link or a focal point
typed into it stays. A crop is saved as a new attachment, the way the core block
saves one, and the snackbar it ends with offers to undo it; the crop itself is
the inline cropper the block editor still ships for plugins, with the zoom, the
aspect ratio and the rotation in the toolbar. Replace offers the media library
and an upload. A posts loop shows neither: its image is the featured image of
the post, and belongs to it.

The same toolbar moves the image along the gallery, the way the core Gallery
moves one of its images: _Move left_ and _Move right_ swap it with its
neighbour in the order the gallery is shown, and _Remove from gallery_ in the
options menu takes it out of the gallery and leaves the attachment in the media
library. The Item Cover block carries the same controls. A gallery sorted by
date, title or at random has no order of its own, so it offers the removal
alone. The preview redraws the items it already holds at once, sliding each to
its new place, and the server's answer confirms the order when it arrives. The
arrows stop at the last image the preview shows, so the image being edited
stays in sight; the gallery manager in the sidebar moves an image further.

**Format badge.** The Item Image and Item Cover blocks can mark an item that is
not a still picture. _Format badge_ puts the video, audio or gallery icon of the
classic gallery in a corner of the picture, and _Badge position_ picks the
corner. _Formats_ under the switch picks which formats get one, with a checkbox
for each format of the gallery manager that has an icon: the `vpf.loopImageFormats`
list, so Pro adds Audio and Gallery beside Video. All are checked until one is
unchecked; `formatBadgeFormats` then holds the formats left, and an empty list
means every format. A list of Gallery alone marks albums the way the legacy
gallery did. The badge is off by default, and a standard item gets no badge. The
badge carries the name of the format for screen readers.

**Layouts.** The item template offers grid, masonry, tiles, justified and
carousel — a block variation each, the way the Group block offers Group, Row,
Stack and Grid. The editor draws the switcher itself: a row of icons above the
settings, and an entry in the block switcher of the toolbar. Tiles adds a
_Pattern_ setting once it is the layout: a select of presets, whose toggle shows
the pattern in hand as a swatch, and the same catalogue behind a button of the
block toolbar. A preset is the tiles notation of `layoutTiles` — columns, then
the width and height of every tile of the repeating pattern, width counted in
columns and height in column widths. Pro adds an editor of that notation under
the select: the tiles are drawn on a canvas at the shape the page gives them,
resized by their handles or by _Width_ and _Height_, dragged onto one another to
change places, doubled or removed from a small toolbar over the selected tile.

Columns come in the two shapes the core grid layout offers, and are edited with
the same controls under the same names. **Auto** asks for a _Min. column width_
and fits as many columns as the container holds, up to _Max. columns_ — zero
lifts the maximum, and _Fill available space_ drops the empty tracks of a row
that cannot be filled. **Manual** asks for a count and keeps it. Tiles take
their columns from the tiles notation, and justified has none.

A count is not a promise to show that many on a phone. The stylesheet caps it as
the screen narrows — four below 1200px, three below 992px, two on a tablet and
one on a phone, at the breakpoints the editor previews those screens at — so
every layout ends up a single column on a narrow screen. A tile is capped with it and
keeps its proportions, so a pattern narrows into a stack instead of spilling out
of the grid. Auto mode is untouched: fitting the container is already what it
does. The gap is **Block spacing** in the Dimensions panel, like any other block.
Horizontal is the gap between columns, and between rows as well unless Vertical
sets one of its own. With only Vertical set, the columns keep the default gap.
A carousel has one row, so it reads Horizontal alone. With _Responsive styles_
on, a gap set in the _Tablet_ or _Mobile_ view applies to that screen alone, on
the item template and on the item cover, and so does the cover's padding.
The blocks inside one item are spaced the way a Group spaces its blocks: the
theme's block gap between each two, unless a block sets a margin of its own.

A grid row is as tall as its tallest item, and the other items of the row
stretch to its height. The block toolbar of a grid aligns them to the top, the
middle or the bottom of the row instead, as it does for the core Columns block.

Pro lets a manual count answer for one screen at a time, and the screen is the
one the editor is already previewing: switch the View to _Tablet_ or _Mobile_
with _Responsive styles_ on, and the Layout panel carries the count for that
screen. A tablet is 782px and narrower, a phone 480px and narrower, unless the
theme moves the breakpoints in `settings.viewport` of `theme.json` — the count
applies where the editor previewed it. A screen with no count of its own walks
the ladder above. Auto mode does not offer them: the width of a column is what
decides the count there. Tiles get a pattern per screen the same way. Without
Pro the Layout panel of a tablet or phone preview says so, and nothing else.

What a theme overrides in CSS, without touching the markup:

| Property                                                   | Meaning                                                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `--vp-layout-columns`                                      | Column count, or the maximum in auto mode                                                          |
| `--vp-layout-columns-tablet`                               | Count on a tablet, when Pro set one                                                                |
| `--vp-layout-columns-mobile`                               | Count on a phone, when Pro set one                                                                 |
| `--vp-layout-current-columns`                              | Columns the layout is drawn with, after narrowing                                                  |
| `--vp-layout-min-column-width`                             | Minimum column width, auto mode only                                                               |
| `--vp-layout-track`                                        | The `minmax()` track a grid repeats, auto mode only                                                |
| `--vp-layout-gap`                                          | Block spacing                                                                                      |
| `--vp-layout-row-gap`                                      | Block spacing between rows, printed only when it differs from the columns                          |
| `--vp-layout-gap-tablet`, `--vp-layout-gap-mobile`         | Block spacing on that screen, with `vp-has-tablet-gap` or `vp-has-mobile-gap`                      |
| `--vp-layout-row-gap-tablet`, `--vp-layout-row-gap-mobile` | Block spacing between rows on that screen, with `vp-has-tablet-row-gap` or `vp-has-mobile-row-gap` |
| `--vp-layout-row-height`                                   | Justified row height                                                                               |

Auto mode also puts `vp-layout-auto-columns` on the list, and
`vp-layout-auto-fit` when empty tracks collapse. An aligned grid carries
`are-vertically-aligned-top`, `-center` or `-bottom`.

**Patterns.** An empty loop asks for a source, then for the images if that is
the source, and then opens the pattern chooser — the same modal the core Query
block opens, previewing each pattern with the content just picked. Alongside it
sit the three choices a gallery is usually made with: a filter, what the
pagination is, and whether an item opens in the lightbox. They are applied to
whichever pattern is chosen.

The block inserter also offers Grid, Masonry, Tiles, Justified and Carousel
Gallery. Each inserts a loop whose `startLayout` names its pattern: the loop
still asks for its source, then applies that pattern instead of opening the
chooser, and drops `startLayout`.

Beside them are Posts Grid, and Portfolio Grid while the `portfolio` post type is
registered. Both are the same loop with `postsQuery.source` set to their post
type. They have nothing to ask, so the entry carries the blocks of the Posts
Cards pattern and one undo removes the grid. A change to that pattern goes into
`gutenberg/blocks/loop/variations.js` too.

Every entry, the Gallery Loop's own included, sets `align` to `wide`. The
attribute has no default in `block.json`, so a loop without it keeps the width of
the content.

Fourteen gallery layouts ship as patterns. Eight are one per shape rather than one per skin: Grid
Classic, Grid Overlay, Masonry Clean, Masonry Captions, Tiles Mosaic, Justified
Photo Wall, Carousel Showcase and Posts Cards. Six more take a shape and add one
thing the blocks can do: Grid Rounded, Masonry Reveal, Filtered Portfolio Grid,
Paged Posts Grid, Carousel Coverflow and Blog Roll. A pattern is a starting
point and nothing more: everything in it is ordinary blocks, behind _Edit
pattern_ (see the start of this section), from the chooser and from the
inserter alike. The inserter names the pattern on
the loop, and the loop drops the name, since core would look up a pattern of
that name for its section. _Change layout_ in the
toolbar of any loop opens the chooser again and replaces its blocks. The loop
keeps its items per page, its pagination or the lack of one, what its pictures
open and in which tab (the lightbox when any of them opened it), its filters,
search and sort as the _Filters and sort for visitors_ panel arranges them
(a gallery without any takes those of the layout), and a name the user gave
it. A loop with no pictures yet takes its source's click action.
`update-gallery` with a `layout` keeps the items per page, the click action and
the pagination of a gallery that has pictures, but not yet the link target. A preview
of a pattern draws the shapes of its layout when it has no items to show. Every
pattern, and the blank start, comes with a **No Results** block that says so
when the query finds nothing, and which a preview leaves out. The wizard's Load
More and infinite scroll add an **End of List** block, which is shown once the
last page is on screen.

**Transforms.** A core Gallery block and a core Latest Posts block turn into a
loop from the block switcher. A gallery becomes an images loop that shows every
image. It gets masonry when it keeps the proportions of its images and a grid
otherwise, with the column count of the gallery. A link to the attachment page
opens the item, and a link to the file opens the lightbox. A gallery where any
image links to an address of its own gets _Open its link, else in lightbox_, so
those links stay. The caption of the
gallery follows the loop as a centred paragraph. An image from outside the
Media Library is carried by its address; the width and height core stores on an
image are the size it is shown at, so they are left behind. The transform is
refused while an image is still uploading. Latest Posts becomes a posts loop with its
count, order, categories, author and columns, and with item blocks in the order
core prints them. Its sticky posts are set to _Ignore_, since Latest Posts lists
by date alone.

A core Query Loop becomes a posts loop too. With _Inherit query from template_,
Gallery Loop uses the Current Query source. The template's query supplies the
posts, regardless of the block's saved post type or taxonomy filters. For a
custom query that lists posts by type, the loop carries over the post type, the
items per page, the page limit, the offset, the order, the authors, sticky posts,
the included and excluded terms, the formats, the keyword and the excluded posts.
With included terms in only one taxonomy, the loop matches any of them (OR).
With one included term per taxonomy, it requires all of them (AND). Empty
inclusion filters add no condition. The block switcher hides Gallery Loop when
a custom query needs both OR and AND for included terms, such as a filter that
requires either of two categories and a specific tag. A custom
query without a count of its own keeps the loop's default, since the loop cannot
follow the Reading settings. The Post Template becomes the item
template, a grid with its column count or a single column for a list. Inside it,
Featured Image, Title, Excerpt, Date, Terms, Author, Author Name, Read More,
Comments Count and Time to Read become the item block of the same job, with their link, size,
ratio, heading level, excerpt length, date format and taxonomy. Pagination, Query
Total and No Results become the loop's own, with what they hold. Any other block
that reads the post, such as Content, Author Biography, Comments and Avatar, is
left out, since a loop item has nothing to give it. Groups,
paragraphs and other blocks stay where they were. The transform is not offered
for a post type a loop cannot list, such as attachments or a type that is not
public. Parents, the tag name and the query namespace have no counterpart.

**Project pages.** A new project opens with four starter patterns: Story and
Gallery, Text Beside Images, Case Study and Photo Series. Their files are
`gutenberg/patterns/project-*.php`, with `Block Types: core/post-content` and
`Post Types: portfolio`, so WordPress offers them for projects alone, in block
and classic themes. A pattern holds the content of the page. The title and the
featured image come from the template of the theme. A gallery in a pattern has
its layout already and a `startLayout`, which keeps it at the _Add images_ step.
Once it has images it shows all of them, and `startLayout` is gone.

A block theme also gets a _Project_ template, `project-template.php`, with the
title, the categories and the featured image, and without the date, the author
and comments. Which projects use it depends on the site:

| Site                                                               | Template registered                          | Result                                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------- |
| Starts with the plugin and has no projects                         | `visual-portfolio//single-portfolio`         | Every project uses it, unless the theme or the user has a `single-portfolio` template  |
| Had the plugin or projects before, or has a `single-portfolio.php` | `visual-portfolio//visual-portfolio-project` | Nothing changes. The template can be chosen for one project, in its _Template_ setting |
| Classic theme                                                      | None                                         | The page stays the theme's                                                             |

`Visual_Portfolio_Project_Pages::set_up_new_site()` decides on the first run of
the plugin on a site, before `vpf_db_version` is saved, and keeps the answer in
the `visual_portfolio_project_template` option. To use the template for every
project of an older site, add a template for a single project in the Site Editor
and pick _Project Page_ there.

**Translations.** `wpml-config.xml` tells WPML which text the blocks store. The
list covers the title, description, alt text, author and categories of each
image of an images loop, the text of a filter item, the sort labels, the search
placeholder and label, the pagination labels, the Read More text, the prefixes
of the meta and author blocks, the suffix of the meta block, the separator of
the categories block and the date format. The editor shows the block titles,
descriptions, keywords and style names the server translated. Pattern titles
stay in English, because `make-pot` reads pattern headers only from a
`patterns/` folder at the plugin root. The pattern category takes the name of
the plugin, which the white label of Pro may change.

**Inspector.** The loop sorts its settings the way the core Query block sorts
its own, in this order:

| Panel          | Holds                                                             |
| -------------- | ----------------------------------------------------------------- |
| Content Source | The source, and the way back to the chooser                       |
| Settings       | What the source cannot run without. These cannot be hidden        |
| Display        | Items per page, offset, and a ceiling on the pages shown          |
| Filters        | What narrows the query. Starts empty, opened one option at a time |
| Lightbox       | The title and description sources of the lightbox captions        |

A posts loop narrows by authors, a keyword its text contains, formats, sticky
posts and two exclusions that do not overlap. Visual Portfolio Pro adds a Date
filter to the same panel, through the `vpf.loopPostsFilterItems` JavaScript
filter. Settings holds _Excluded Taxonomies_ beside _Taxonomies_. The four
settings the core Query block has as well are stored the way it stores them,
and are applied where it applies them:

| `postsQuery` key                             | Legacy option               | Applies to                                                                                                                                     |
| -------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `authors` (user ids)                         | `posts_authors`             | A post type, a post types set and the current query                                                                                            |
| `formats` (`standard`, `image`, …)           | `posts_formats`             | A post type and a post types set. `standard` is a post with no format, and formats join by OR                                                  |
| `excludeTaxonomies` (term ids)               | `posts_excluded_taxonomies` | A post type and a post types set. Joined to `taxonomies` and `formats` by AND                                                                  |
| `sticky` (`''`, `ignore`, `exclude`, `only`) | `posts_sticky`              | The Posts source and a post types set that includes posts. `''` includes sticky posts first on the first page, as WordPress does for a set too |

Formats is offered where the core Query block offers it: for a post type that
supports post formats, while the theme declares one beside `standard`. Sticky
posts is offered where posts are queried: the Posts source, or a post types set
that includes them. A source or a set without posts clears it.
None of these reaches a manual selection or a custom query.

_Related to the current post_ (`relatedToCurrent`, option
`posts_related_to_current`) keeps the posts that share a category with the one
being viewed, and leaves that one out. A category is a term of any hierarchical
taxonomy, `portfolio_category` for a project, and a parent category does not
stand for its children. It applies to a post type and a post types set. With
nothing related, or away from a single post, the whole gallery is left out of
the page with its heading, unless it holds a No Results block. The editor sends
the post and its unsaved categories with the preview (`relatedTo`). In a
template there is no post, so the preview shows any posts. The _Related Projects_
pattern is such a gallery.

_Avoid duplicates_ hides what the page has already shown — another gallery, or
the list of a listing page. _Exclude the current post_ hides the post being
viewed, and nothing else. Either, both or neither can be on.

On a single post the page's own list is that post, so the two would otherwise
be the same switch. The loop leaves that list out when _Exclude the current
post_ is off, which is why it never hides the post on its own. The legacy
gallery has no such switch and keeps the behaviour it always had.

The item template follows the same shape. Its layout is a block variation,
switched in the row of icons above the settings. Settings holds the columns, and
the pattern when the layout is tiles, and neither can be hidden. Justified and
carousel add a panel of their own.

Where the slides come to rest and the container width are switched in the block
toolbar alone, beside the editor's own view switchers. The typed width of a
custom container is asked for in the same toolbar menu.

**Carousel controls.** Everything a carousel is steered with is a block:
_Carousel Previous Slide_, _Carousel Next Slide_, _Carousel Indicator_ — drawn
as dots, as a bar or as a counter — _Carousel Play and Pause_, and _Carousel
Thumbnails_. They are usually kept in a _Carousel Navigation_ row, which is
where the two carousel patterns put them and where an indicator between two
arrows reads best — but each of them can be dragged anywhere inside the loop.

Where a control sits decides how it is drawn. Beside the item template it is in
the flow, below or above the gallery. Dropped _inside_ the item template — the
row or any single control — it is laid over the slides: the template renders it
once, after the list and inside the frame the list scrolls in, so an arrow is
pinned to either edge of the pictures and an indicator to the foot of them. A
control over the slides is white unless coloured, and gains a _Show on hover_
switch that fades it in while the pointer rests on the carousel (touch screens,
which have no hover, always show it). The editor draws the same blocks inside
the item being edited, positioned against the same frame.

The arrows come in two variations — _Chevron_ and _Arrow_, switched in the row
of icons above the settings — and three block styles:
_Plain_, _Outlined_ and _Filled_ (a dark pill with a white glyph). The indicator
carries block styles of its own: _Plain_, _Outlined_ and _Filled_, the box
around the dots or the bar. Selecting the row offers the same
settings and applies them to every arrow and indicator inside it.

The indicator comes in three variations. _Dots_ draws one per slide, with a single filled pill that crawls from the dot
it was on to the one it is on - stretching to cover the ground between them and
gathering itself at the far end, rather than vanishing from one and appearing
at the other. The dots are the places, the pill is what moves; under autoplay
the pill is the wait, filling as the delay runs down. It carries
_Dots at once_: left at zero it draws them all, which is a wall of them for a
gallery of forty, and given a number it shows that many through a window and
slides the rest under it, with the slide on screen in the middle and the dots at
either edge shrinking away. Every dot stays in the page — one the window has
moved past cannot be clicked, but tabbing to it brings it back. _Progress bar_
draws a single bar. _Can be dragged_ is on by default: the bar answers a drag,
and the arrow keys, Home and End when focused, which makes it a `slider` rather
than a `progressbar` — ARIA gives a progress bar no way to set a value. A press
that never moved travels to where it landed the way an arrow does, rather than
jumping there. Switched off, the bar only says where the carousel is, and is a
`progressbar` again. _Counter_ is the pair of numbers, the slide
on screen and how many there are, and is hidden from screen readers: the arrows
and the dots already say the same thing. The editor shows it at the first slide,
with the number of slides on the first page. A carousel with no items shows none
of its controls on the page, and the editor's counter says why.

_Carousel Play and Pause_ stops a carousel that moves on its own and starts it
again, which is what WCAG 2.2.2 asks of any motion lasting more than five
seconds — autoplay pauses under the pointer, but a visitor on a phone or at a
keyboard had no way to stop it. It carries an _Icon_ — pause or stop. Stopping holds the countdown where it
was rather than emptying it, the same way the pointer resting on a carousel
does, so starting again finishes the wait instead of beginning a new one. A
button beside a carousel with no autoplay, or one a visitor asked less motion
of, stays switched off like an arrow beside a grid.

_Carousel Thumbnails_ is a strip of small pictures, one per slide, that presses
through to its slide and lights the one on screen; the strip scrolls itself, so
the current thumbnail is brought into the middle of it and the page never moves.
In a navigation row it follows the justification of the row, and it is as wide
as the place it sits in anywhere else.
It carries a _Height_ and an _Aspect ratio_, and two block styles: _Plain_, a
ring around the current thumbnail, and _Dimmed_, where everything else steps
back instead. A finger drags the strip because it is a scroll container; a
mouse drags it because the strip is handed to the same library the carousel
uses, which is already on the page. **Load More** and infinite scroll extend the
strip with the thumbnails the server rendered for the page they fetched, so every
appended slide has its thumbnail.

A control that is not wanted is deleted, or hidden the way any block is hidden
— through the editor's own block visibility, which the control blocks leave
enabled. A control goes only where it can drive something: directly inside the
loop, the item template or a navigation row, which its `parent` says.

A control is rendered switched off and stays that way until a carousel is
running under it, so one that ended up beside a grid — or on a page whose module
never loaded — never appears.

_Container width_ holds the slides to a width while the carousel itself keeps
the full one, so a full-width gallery starts where the text above it does. It is
switched in the toolbar of the item template, in the menu and the words the
editor uses for the width of any block — _None_ is the content width, then
_Wide width_, _Full width_ and _Custom_, whose width is typed in the menu.

The carousel panel of the item template carries the rest: _Effect_, _Autoplay_
with its mode (slide by slide, or a marquee with Pro) and its delay, _Repeat_,
_Peek_ (never more than a quarter of the carousel), _Slides per step_ (never
more than the screen shows; zero moves a whole screen at a time, and a swipe
comes to rest on the same frames an arrow does), _Slide height_ and _Blocks
fill the slide_, _Fade the edges_, _Slide width from content_ and _Free
scrolling_.

**Controls.** Filter, sort and pagination are server-rendered links and forms.
With JavaScript they swap the gallery in place; without it they work as ordinary
page loads. Both paths land on the same URL.

_Display as_ shows the filter as Buttons, its links, or as a Dropdown, a select;
the sort has a _Display as dropdown_ toggle. The filter starts as buttons and the
sort as a dropdown, which is how both looked before the setting existed. Display
as is a setting rather than a block style, since it changes the markup; block
styles such as Fill only restyle it. _Label_ names the filter for screen readers
and is the prompt of its dropdown; empty, they say _Category filter_ and _Select
category_. _Order_ sorts the terms by name or by the number of items they hold,
behind "All", or keeps the order they are arranged in, the default. A filter shown as a dropdown keeps its items. The editor lists
them under the select while the filter is selected, so labels, order and the Hide
option still apply. Item styles do not, since an option holds text only. An item hidden on some screen sizes is hidden with CSS, which the native
picker of a phone may not apply to an option. While no option stands for the
current state, which happens without "All" or without the default order, the
select leads with a prompt. Without JavaScript a Filter or Sort button submits
the select. With it, changing the select swaps the gallery and the focus stays
on the select.

The Taxonomies source has no Filter, Sort or Search. The Social source has no
Filter or Search. The editor identifies controls that the source does not
support. Without Pro, both sources show the No Results block.

**Query Total.** The Gallery Query Total block says how many items the loop
found, as _12 items_, or which of them are on screen, as _Displaying 1 – 6 of
12_. It counts the loop's own query with the filter, the sort and the search the
visitor chose, and is swapped with the loop. Load More stretches the range over
the items it adds. It reads the count the query already made, so it costs no
query of its own. A source that does not report how many items it has, which is
the case of the social sources of Pro for now, shows no count. The editor shows
the same count for the first page, without a filter, a sort or a search, and
says so where the page shows nothing.

**Item date and categories.** The Item Date block can show the date an item was
last modified, as the core Post Date block does. An item never edited after it
was published, and an image, shows its publish date. The Item Categories block
lists the terms of every taxonomy the filter uses by default, and can show a
single taxonomy of the loop's post types instead, tags included. Each term still
links to the loop filtered by it.

**Search.** The Gallery Search block is a search field for its loop. It searches
as the visitor types, once they pause for half a second, and at once on Enter.
The field keeps the focus, the caret and anything typed while the results load.
A new search starts at page one and keeps the filter and the sort. Without
JavaScript the field submits as an ordinary form. The search itself comes with
Pro: without it the block renders nothing on the page, and the editor says so
with a link to Pro. Social and taxonomy sources cannot be searched, and the
block renders nothing there either. _Placeholder_ and _Label_ set the text in
the field and the name screen readers announce.

When the last Load More takes the trigger away from a visitor who pressed it,
the focus moves to the first link of the first item that arrived, or to that
item itself when it holds none. A last page the infinite scroll loads by itself
leaves the focus where it is.

**From the legacy blocks.** Visual Portfolio (Legacy) and Visual Portfolio Saved
Layout (Legacy) turn into a Gallery Loop from the block switcher, the way a
core Gallery or Query Loop does: _Gallery Loop_ in the list of blocks to
transform to, with a preview of the result. The loop keeps the source and its query, the number of
items per page, the layout with its columns, tiles pattern or carousel
settings, the gap, the skin, the click action and the lightbox captions, the
filter, the sort and the search above the items, the pagination below them, the notice
for no results and the custom CSS. The Classic skin becomes an Item Image with
the caption blocks below it; Fade, Fly and Emerge become an Item Cover with
the effect of the same name and the caption blocks inside. A Saved Layout is
copied into the post, so the loop no longer follows later edits of the layout.
Undo brings the legacy block back.

A block whose setup is not finished, or whose source the loop does not have,
is not offered the transform. These settings have no Gallery Loop equivalent
and are left behind: the mouse wheel, speed, dynamic dots, sticky free mode
and minimum height of a slider, a justified row under 40 or over 800 pixels high, the horizontal order of a
masonry, the scroll to the top of a paged pagination, the pagination style,
the icon, the hover overlay and the hover zoom of the Classic skin (Pro keeps the zoom), the tint Emerge puts over
the picture, the hover color of links, and _Stretch_. A carousel with autoplay always waits
under the pointer, also when the slider had _Pause on Mouse Over_ off. A Read More shown only for posts
with a More tag becomes one shown on every item. Custom CSS becomes the loop's
own custom CSS, with `selector` written as `&`; rules that name the classes of
the legacy markup match nothing in the loop, and WordPress removes the CSS when
a user who may not edit CSS (`unfiltered_html`) saves the post.

**When something is wrong.** A selected gallery with a problem shows a panel
first in its settings, below what WordPress itself puts there, such as _Edit
pattern_. A gallery with nothing wrong shows none. The panel names:

- _missing images_: the Media Library of this site has no image with their ids,
  since they were deleted or the gallery came from another site. Visitors do not
  see them. Replace each one, or remove them all from the gallery. The preview
  keeps their place with the placeholder image, as the page does;
- _images hidden from you_: your account may not open them, so the preview
  leaves them out. Visitors still see them;
- _a source that is not available_: no active plugin provides it, or it needs
  Pro, which is not active. Its settings stay in the block;
- _a preview that did not load_, with the code of the answer. The page does not
  use this request;
- _a Saved Layout that is not published_, is in the trash or is gone, for the
  Saved Layout (Legacy) block: visitors see nothing in its place;
- _a converted block_: the settings a legacy block or a Saved Layout had in use
  that the loop did not take over. _Convert back_ returns the legacy block as it
  was. The note lasts until _Keep_ is pressed or the editor is reloaded;
  undoing an edit while the editor shows the template ends it too.

_Support details…_ in the block's menu makes a text to paste into a support
request: versions, the source, the layout, counts and what was found, with no
titles, links, names or site address. It also says what the editor does not
check: page caches, a CDN and the image files on the server.

## Anatomy

```
visual-portfolio/loop                      query, block id, layout wrapper
├── visual-portfolio/loop-filter           links, one per term, or a GET form around a <select>
│   └── visual-portfolio/loop-filter-item
├── visual-portfolio/loop-sort             a GET form around a <select>, or links
├── visual-portfolio/loop-search           nothing in free, Pro renders the form and runs the search
├── visual-portfolio/loop-query-total      the count or the range of the items found
├── visual-portfolio/item-template         runs the query, renders <ul><li>
│   ├── visual-portfolio/item-image
│   ├── visual-portfolio/item-cover        image with blocks on top of it
│   ├── visual-portfolio/item-title | description | categories | author | date
│   ├── visual-portfolio/item-read-more | item-meta
│   └── any block that reads `vp/item*` context
├── visual-portfolio/loop-carousel-nav        a row for the controls below
│   └── loop-carousel-{previous,next,indicator,autoplay,thumbnails}
├── visual-portfolio/loop-no-results
└── visual-portfolio/loop-pagination
    ├── loop-pagination-{previous,numbers,next} or loop-pagination-trigger
    └── visual-portfolio/loop-pagination-end
```

The five carousel controls name the loop, the item template and the navigation
row as their `parent`. The row is only the usual place to keep them. An arrow
can sit beside the gallery, an indicator under it and thumbnails below both, and
a gallery may draw two of either. A `parent` admits direct children only, so a
control never ends up in a Group inside the item template, where it would be
rendered once per item. A control finds its carousel through the loop it sits
in, and a loop holds one item template.

The thumbnails are the exception to "no item block queries anything": the strip
is a sibling of the item template and has no items to read, so it resolves the
query itself, the way `loop-no-results` and `loop-pagination` do. That costs
nothing — `get_loop_items()` memoizes per request. In the editor it draws the
pictures `useLoopItems( useLoopQuery( context ) )` answers, and empty shapes while
there are none.

One trigger block covers both the button and the scroll: `loop-pagination-trigger`
carries a `triggerType` of `load-more` or `infinite`, offered as two variations,
and block transforms convert between it and the three paged children.

`loop-pagination-end` holds the blocks shown at the end of the list. The server
shows it on the last page of a gallery that has more than one, prints it hidden
on the pages before it, and leaves it out on a page past the last one, where No
Results speaks. Load More and infinite scroll never reload the page, so once
the page they fetched has no trigger of its own they remove the trigger and
reveal every End of List of the gallery, in whichever pagination block it sits.
Blocks inside it keep their behaviour, since it was printed with the page.

`loop-filter` lists the terms the gallery holds when the page renders, counted
over the whole gallery rather than the page on screen. The items saved in the
block keep their order, label and style. An item whose term has nothing in the
gallery is left out and stays in the content, a term without an item follows the
saved ones in the style of the first saved term item, and a gallery with no term
at all prints no filter. To keep a term off the filter, hide its item with the
block's Hide option; a deleted item comes back with its term.

For posts the terms come from the ids of the unpaged, unordered query and one
grouped count over their term relationships. Visitors who are not logged in
share one answer kept in a transient. Logged-in users are counted on every
render, since what they read depends on who they are, and so are a gallery of
the current query on a search page, which the search text would otherwise
multiply, and a query with a window of dates, which moves with the clock. On a
single post a loop that leaves out that post takes its terms off the shared
answer. The transient is dropped when a public post is saved, published,
unpublished or deleted, when the terms of a public post change, or when a term
is edited or deleted. The editor lists the same terms, adds the new ones in the
same style without marking the post edited, and keeps labels and items when the
query only narrows or widens; another kind of source or other post types rebuild
the items.

Items are resolved once, by `Visual_Portfolio_Get::get_loop_items()`, which is
the same query pipeline the legacy gallery uses. Every item block reads its data
from block context; none of them queries anything.

## Block context

### From the loop

| Key                                | Type   | Meaning                                                                    |
| ---------------------------------- | ------ | -------------------------------------------------------------------------- |
| `vp/blockId`                       | string | Id of the loop, also its router region                                     |
| `vp/queryId`                       | number | Id the URL parameters are named after                                      |
| `vp/queryType`                     | string | Selected source (`posts`, `images`, or a registered one)                   |
| `vp/baseQuery`                     | object | `perPage`, `maxPages`, and `maxPagesLimit`, the ceiling on the pages shown |
| `vp/postsQuery` / `vp/imagesQuery` | object | Settings of the built-in sources                                           |
| `vp/sourceQuery`                   | object | Settings of any other source                                               |
| `vp/lightbox`                      | object | Caption sources of the lightbox, `titleSource` and `descriptionSource`     |

A block inside an item receives these as well, on the page as in the editor.

### From the item template

| Key                | Type   | Meaning                                             |
| ------------------ | ------ | --------------------------------------------------- |
| `vp/layoutType`    | string | `grid`, `masonry`, `tiles`, `justified`, `carousel` |
| `vp/layoutColumns` | number | Columns on the widest viewport                      |

### From the filter and the pagination

| Key                    | Type    | Meaning                                        |
| ---------------------- | ------- | ---------------------------------------------- |
| `vp/showCount`         | boolean | The filter items print the count of their term |
| `vp/displayAsDropdown` | boolean | The filter items render as options of a select |
| `vp/showLabel`         | boolean | Previous and Next print their label            |
| `vp/showArrow`         | boolean | Previous and Next print their arrow            |

### Per item

`vp/itemId`, `vp/itemPostId`, `vp/itemImgId`, `vp/itemImgUrl`,
`vp/itemImgWidth`, `vp/itemImgHeight` (the stored size of an image from outside
the Media Library, 0 otherwise), `vp/itemImgAlt`,
`vp/itemNoImgId`, `vp/itemFocalPoint`, `vp/itemUrl`, `vp/itemAriaLabel`,
`vp/itemTitle`, `vp/itemContent`, `vp/itemExcerpt`, `vp/itemCategories`,
`vp/itemFormat`, `vp/itemVideoUrl`, `vp/itemAuthor`, `vp/itemAuthorUrl`,
`vp/itemAuthorAvatar`, `vp/itemPublishedTime`, `vp/itemModifiedTime` (set only
when a post was edited after it was published), `vp/itemCommentsCount`,
`vp/itemCommentsUrl`, `vp/itemViewsCount`, `vp/itemReadingTime`,
`vp/itemPopupData`.

Reserved for Pro, never written by the free plugin, but guaranteed as names:
`vp/itemHoverImgId`, `vp/itemHoverImgFocalPoint`, `vp/itemHoverVideoUrl`,
`vp/itemAlbumUrl`.

`vp/itemImageLoading` is a positional key rather than item data: it carries the
`loading` and `fetchpriority` attributes the picture of this item should get, and
the item template decides them from where the item sits (see
[Images](#images)).

A third-party block joins the family by declaring the ancestor and the context
it reads — no hook involved:

```json
{
	"name": "acme/item-badge",
	"ancestor": ["visual-portfolio/item-template"],
	"usesContext": ["vp/itemPostId", "vp/itemCategories"]
}
```

## PHP hooks

### The loop pipeline

| Hook                                   | Signature                                                            | Purpose                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vpf_before_loop_items`                | action `( $options )`                                                | Per-render setup                                                                                                                                                                                                                                                                                                        |
| `vpf_after_loop_items`                 | action `( $options )`                                                | Per-render teardown                                                                                                                                                                                                                                                                                                     |
| `vpf_loop_items`                       | filter `( $result, $options )`                                       | Post-process `{ items, max_pages, found_items, per_page, start_page, options }`. `found_items` is the count over all pages, or null where the source does not say, and Query Total prints nothing then. A source that knows its count sets it here                                                                      |
| `vpf_loop_item_context`                | filter `( $context, $item, $options )`                               | Add context keys to one item                                                                                                                                                                                                                                                                                            |
| `vpf_loop_custom_output`               | filter `( false\|string, $options, $block )`                         | A truthy string replaces the item template output before any item is rendered. Content protection uses this. The legacy `vpf_custom_output` runs only for legacy galleries                                                                                                                                              |
| `vpf_loop_sort_options`                | filter `( $options, $loop_options )`                                 | Sort options a loop offers, `slug => label`                                                                                                                                                                                                                                                                             |
| `vpf_loop_search`                      | filter `( false, $options )`                                         | Whether an extension applies the visitor search of a loop. Until one returns true the term reaches no query. The search block renders nothing by itself either way, see below                                                                                                                                           |
| `vpf_loop_source_supports`             | filter `( $supports )`                                               | Which controls each source leaves out, `queryType => array( 'sort'\|'filter'\|'search' => bool )`. A control missing from the map is supported. The sort and filter blocks render nothing where it is false, the search block reads the loop's `content_source` instead, and the editor reads the same map for its note |
| `vpf_loop_tiles_presets`               | filter `( $presets )`                                                | Tiles notations offered in the editor                                                                                                                                                                                                                                                                                   |
| `vpf_carousel_effects`                 | filter `( $effects )`                                                | Carousel effects the item template offers, `name => settings`. See below                                                                                                                                                                                                                                                |
| `vpf_item_cover_effects`               | filter `( $effects )`                                                | Effects the item cover offers, a list of names. The cover gets the class `vp-effect-{name}`, so an effect is a stylesheet and this name; a saved effect not in the list is drawn as `fade`                                                                                                                              |
| `vpf_item_meta_types`                  | filter `( $types )`                                                  | Types the item meta block offers, `name => array( 'context', 'text', 'icon' )`: the context key the value comes in, `callable( $value, $attributes )` returning its unescaped text, and the path to an SVG file. See below                                                                                              |
| `vpf_loop_popup_enqueue`               | action                                                               | Fires once on a page where a loop opens the lightbox: where what extends the lightbox loads its assets                                                                                                                                                                                                                  |
| `vpf_loop_item_picture`                | filter `( $picture, $context, $attributes, $block_name, $img_attr )` | The picture of an item image or item cover, before its overlay and link: where media beside the image goes. An item without an image comes in empty and may leave with a picture, cropped by the `img` attributes of the block                                                                                          |
| `vpf_loop_item_click_attributes`       | filter `( $attributes, $action, $context )`                          | The link an item block renders for a click action an extension added; without `href` the item links to its own address                                                                                                                                                                                                  |
| `vpf_rest_loop_items_source_configs`   | filter `( $configs, $params )`                                       | Allow-list of source parameters the editor preview endpoint accepts, keyed by content source                                                                                                                                                                                                                            |
| `vpf_rest_filter_items_source_configs` | filter `( $configs, $params )`                                       | The same allow-list for the endpoint that lists the terms of the filter block in the editor. It starts from the answer of `vpf_rest_loop_items_source_configs`, and a source missing from it gets the "All" item alone                                                                                                  |
| `vpf_rest_filter_terms`                | filter `( $terms, $extensions, $options )`                           | The terms that endpoint lists, from the filter block's `extensions`, in the shape `Visual_Portfolio_Filter_Terms::get()` returns. Runs under the endpoint's read restrictions, so an extension's own queries read only what the editor may                                                                              |

### The query

The loop resolves its query through the same functions the legacy gallery does,
so every one of these keeps working unchanged: `vpf_get_options`,
`vpf_extend_options_before_query_args`, `vpf_extend_query_args`,
`vpf_custom_query_result`, `vpf_custom_items`, `vpf_image_item_args`,
`vpf_post_item_args`, `vpf_custom_filter_terms`, `vpf_wp_get_attachment_image`,
`vpf_get_pagenum_link`. The filter block takes its terms from
`vpf_custom_filter_terms`, else from the taxonomies `vpf_allow_taxonomy_for_filter`
allows; `vpf_extend_filter_items` belongs to the legacy filter markup and is not
applied.

**The visitor search.** The free plugin reads `vp-{queryId}-search` and hands
the term over without applying it. When `vpf_loop_search` returns true for the
loop, `Visual_Portfolio_Get::get_query_params()` puts the term on the options as
`$options['loop_search']` before `vpf_extend_options_before_query_args` runs, so
both that filter and `vpf_extend_query_args` receive it. The term is run through
`sanitize_text_field()`, trimmed and cut to 100 characters, and an empty search
is no key at all. It is never set for a loop without a query id, for social and
taxonomy sources, or for the classic gallery. The filter block counts its terms
over the searched items, and does not cache them while a search is active,
since what visitors type has no end.

The search block itself renders nothing in the free plugin. It stays
registered, so a post that holds it keeps it, and its render callback returns
an empty string. The extension supplies the render callback through
`register_block_type_args`, and builds the form from public helpers:
`Visual_Portfolio_Gutenberg::transform_context_to_attributes()`,
`Visual_Portfolio_Block_Loop::get_query_id()`, `get_link()`,
`get_control_random_seed()`, `get_preserved_inputs()` and `STORE`, and
`Visual_Portfolio_Get::supports_loop_search()`, `get_query_var_name()`,
`get_current_search()` and `LOOP_SEARCH_MAX_LENGTH`.

**The active sort.** `Visual_Portfolio_Get::get_query_params()` reads the sort
from the parameter of the gallery that asks, `vp-{queryId}-sort` for a loop and
`vp_sort` for a classic gallery, and puts it on the options as
`$options['active_sort']` before `vpf_extend_options_before_query_args` runs. A
source that sorts in its own query reads it there rather than from the request.
The value is the sort slug, run through `sanitize_text_field()`, and no sort is
no key at all.

The options of a loop's query carry `$options['is_loop'] = true`, so a query
filter that should act on the classic gallery alone, such as one reading a
classic URL parameter, can tell the two apart.

**The asking loop.** `get_query_params()` puts `$options['loop_query_id']`, the
loop's query id or null, on the options before
`vpf_extend_options_before_query_args`. An extension that adds its own
parameters reads those of this loop, `vp-{queryId}-{name}` through
`get_query_var_name( $name, $query_id )`, and can leave its own narrowing out of
a count it makes for itself. `Visual_Portfolio_Filter_Terms::get_version()`, the
key every cached count of terms carries, is public, so a count an extension caches
is forgotten with them.

**A filter set up by an extension.** A filter block whose `extensions.facet` is a
non-empty object lists what only an extension can read. Without the extension it
renders nothing on the page, and the editor shows its saved items as they are,
with no note. The extension
replaces the render callbacks of the filter and its items through
`register_block_type_args` and builds on `Visual_Portfolio_Block_Loop_Filter::get_items()`
and `sort_items()`, which merge the saved items with the terms and sort them.

Three of them need a word for sources that are neither posts nor images:

- **`vpf_custom_query_result`** answers for the items _and_ for the page count.
  The front-end pagination blocks use the page count from the item query.
  The `get_max_pages` REST route calls
  `Visual_Portfolio_Get::calculate_max_pages()` separately, which also reads
  `max_num_pages` from the source's query object.
- **`vpf_allowed_max_pages_params`** filters the allow-list of legacy options
  that survive on the way to the page count. Options a source maps its
  `sourceQuery` into are stripped unless they are registered here:

    ```php
    add_filter(
        'vpf_allowed_max_pages_params',
        function ( $config ) {
            $config['acme_account'] = array( 'string', '' );
            $config['acme_count']   = array( 'number', 0 );

            return $config;
        }
    );
    ```

    Entries are `option => type` or `option => array( type, default )`, where the
    type is `string`, `number`, `boolean` or `array`. Send the modern query
    attributes to `get_max_pages`. The allow-list applies to the options after
    conversion to the legacy format.
- **`vpf_loop_only_options`** registers options without a legacy control.
  `Visual_Portfolio_Get::get_options()` resolves legacy controls and reads
  supplied values for registered loop-only options:

    ```php
    add_filter(
        'vpf_loop_only_options',
        function ( $options ) {
            $options['acme_account'] = 'text';

            return $options;
        }
    );
    ```

    Entries are `option => type`, where the type is `ids`, `slugs`, `text`,
    `boolean` or `number` and names the sanitizer the value passes through on the
    way in.

### Settings of an extension

Every block of the family declares one free-form attribute, `extensions`, an
object with no keys of its own. An extension keeps its settings for a block there,
under names of its own, and reads them back from `$attributes['extensions']` in a
`render_block_{name}` filter. A block attribute the extension declared itself is
dropped the first time the page is saved in an editor without the extension; a
key of `extensions` is kept. The per-screen columns and tiles of the item template
are the exception, declared by the free plugin beside `layoutColumnCount` and
`layoutTiles`: its preview builds the per-screen column classes from the counts,
and takes the patterns from an extension through `vpf.itemTemplateTiles`.

A value list an extension adds to is left open for the same reason. The carousel
effect is a plain string, and the server draws only an effect this install has;
an effect it lacks is a plain carousel, and the value stays in the block. The
cover effect is the same, and an effect the install lacks is drawn as a fade.

The editor lists an extension adds to take `{ name, Item }` entries, where `Item`
is a `ToolsPanelItem`: `vpf.loopPostsFilterItems` (the loop's Filters panel),
`vpf.loopFilterSettingsItems` (the filter's Settings panel, whose Pro entries are
`filterBy`, `selection`, `childTerms` and `hideEmpty`),
`vpf.itemCoverSettingsItems` (the cover's Settings panel) and
`vpf.itemImageSettingsItems` (the image's Settings panel). Without Pro, the free
plugin adds a teaser for each Pro entry the list lacks, under the same `name`:
a panel menu item marked "(Pro)" that shows one line and a link. An entry under
that name replaces it. The Effect lists do the same by `value`, with a disabled
option: `vpf.carouselEffects` for the item template and `vpf.itemCoverEffects`
(`{ label, value }`) for the cover. The filter's Display as takes its choices from
`vpf.loopFilterDisplayOptions`, entries `{ value, label, isSelected( attributes ),
select( attributes ) }`: the last entry whose `isSelected` holds is the one shown,
and `select` returns the attributes the choice writes. Three panels of Pro settings appear only
without Pro, each a menu of teasers. The loop has a Protection panel for
password, age gate and right-click protection. The item image has a Protection
panel for the watermark. A trigger set to infinite scroll has an Infinite Scroll
panel for loading on startup, pausing every few pages and the threshold
distance.

The _Filters and sort for visitors_ panel of a locked gallery lists the controls of
`vpf.loopQuickControls`, filtered with `{ queryType }`: entries `{ name, label,
help, blockName, side, create(), isMatch( block ), supports, sources, teaser }`
(`blocks/loop/quick-settings/index.js`). `side` is `start` for a filter and
`end` for search and sort. `isMatch` tells the control's block apart from other
uses of the block, such as a date filter by year from one by range. `supports`
names the `vpf_loop_source_supports` control the source must support, `filter`
by default, and `sources` the `queryType`s it is for. The free plugin lists
Pro's Year filter, Author filter and Search with `teaser: true`, shown disabled
and marked "(Pro)" without Pro and dropped with it; Pro replaces them by `name`,
unless a locked license keeps the block out of the inserter.

### The layout chooser

`vpf.loopLayoutChooser` filters the component behind _All layouts_, the button of
the layout step, and behind _Change layout_, the button of the toolbar. It draws
the button and whatever the button opens. Its props:

- `attributes` and `clientId` of the loop.
- `renderToggle( { label, onClick } )` draws the button where it belongs.
- `onChoose( layout, loopAttributes )` applies a layout, `{ blocks, innerBlocks }`,
  in one undo step. `loopAttributes` are set on the loop with it, over what
  the layout itself sets.
- `buildBlocks( layout )` answers the inner blocks `onChoose` would insert, with the
  click action, pagination, filters and sort the gallery keeps, for a preview of them.
- `useLayouts( clientId, attributes )` is a hook to call once the window is open,
  since it parses every pattern. It answers `{ layouts, context, relatedTo }`; previews
  drawn inside a `BlockContextProvider` with `context` show the gallery's own items.
  `relatedTo`, `{ id, terms }`, is the post a gallery of related posts is previewed
  on; `Visual_Portfolio_Query::set_preview_post()` takes it on the server.
- `help` is a line on what choosing does, for a gallery that has a layout.
- `isNew` is true when the loop got its content just now, and false for a draft
  opened again, a copy or an undo. `isImporting` and `importProgress` tell how the
  upload goes. Only the layout step passes these three.

### The legacy block transform

`vpf.loopLegacyTransform` filters the Gallery Loop a Visual Portfolio or Saved
Layout block turns into. It is given the converted block (or blocks) and every
attribute of the legacy block with the defaults resolved, and what it returns
is inserted. An extension maps there the settings it added to the legacy
block. A legacy source the loop offers through `registerLoopSource()` is
offered the transform. The settings of a Saved Layout come from the
`visual-portfolio/v1/get_layout` REST route.

A setting the transform leaves behind also goes into `getLostSettings()` beside
it, which the editor reads out after the conversion.

### Item meta types

The item meta block prints one value of an item, with its mark. Its types are
comments, views and reading time, and `metaType` is a plain string, so a block
saved with a type the install lacks keeps it and renders nothing. A type is a
context key the item carries, registered on the server and in the editor:

```php
add_filter(
	'vpf_item_meta_types',
	function ( $types ) {
		$types['acme-likes'] = array(
			'context' => 'vp/itemLikesCount',
			'text'    => function ( $value, $attributes ) {
				return sprintf( '%d Likes', $value );
			},
			'icon'    => __DIR__ . '/likes.svg',
		);

		return $types;
	}
);
```

```js
addFilter( 'vpf.itemMetaTypes', 'acme/likes', ( types ) => ( {
	...types,
	'acme-likes': {
		icon: LikesIcon,
		contextKey: 'vp/itemLikesCount',
		sample: 12,
		getText: ( value ) => `${ value } Likes`,
	},
} ) );

registerBlockVariation( 'visual-portfolio/item-meta', {
	name: 'acme-likes',
	title: 'Gallery Item Likes',
	attributes: { metaType: 'acme-likes' },
	isActive: [ 'metaType' ],
	scope: [ 'inserter', 'block', 'transform' ],
} );
```

The value comes from `vpf_loop_item_context`. The server adds the context key
of every type to the block's `usesContext`, which is how the editor hands it to
the block, so the PHP filter has to be in place before the block registers,
on `init` at priority 11. `sample` is what the editor shows for an item
without the value.

### Carousel effects

The free plugin draws three: cover flow, slideshow and fade. An effect is a pair
of scroll driven animations over two boxes the item template already renders. A carousel that plays one wraps every item in them, so an
effect needs a stylesheet, a name on each side, and no markup of its own:

```html
<li class="…__item" style="--vp-slide-index:0">
    <div class="…__slide">
        <div class="…__card">…the blocks of the item…</div>
    </div>
</li>
```

The item stays the box the browser snaps to and the module measures slide
positions from, so an effect may turn a card, scale it or pin it in place
without moving the carousel underneath it. `--vp-slide-index` is the place of
the item in the list, which is what a stacking effect deals the pile in.

Register the name on the server and in the editor:

```php
add_filter(
    'vpf_carousel_effects',
    function ( $effects ) {
        $effects['acme-flip'] = array( 'columns' => false );

        return $effects;
    }
);
```

```js
addFilter( 'vpf.carouselEffects', 'acme/flip', ( options ) => [
    ...options,
    { label: 'Flip', value: 'acme-flip', columns: false },
] );
```

`columns` says whether the effect leaves the column count to the gallery. An
effect that spreads one slide over the width — a slideshow, a deck of cards —
owns that width, so the count is forced to one and the control is not offered
beside it. Cover flow is the other kind: the count is how many cards fit across
it, and it keeps the control.

`repeat` says whether the effect can be run round in a loop, and is `true`
unless the effect says otherwise. The loop is carried by moving the slides one
end has run out of to the other, so an effect that pins its slides in place —
a deck — has nothing to move: with `repeat: false` on both sides the _Repeat_
setting is left out of the page and the control is greyed with the reason. A
carousel whose slides all fit the frame is left out of the loop whatever the
effect. Reuse Carousel measures that again when the viewport or slide
dimensions change. Slides of their own width repeat too: the library measures
the loop from where each slide sits, so the slides need no common width. RTL
galleries keep bounded navigation. On an RTL site the server leaves Repeat out
and greys out the control. The view module also
leaves Repeat out when the block itself is RTL on an LTR page.

`peek` says whether the effect leaves an edge for a slide of the next one to
show at, and is `true` unless the effect says otherwise. An effect that lays
the slides out itself (cover flow turns them about the middle, fade and a deck
hold them over the frame) has none, so with `peek: false` a saved _Peek_ is
left out of the page and the control is greyed with the reason.

The list is given the classes `vp-carousel-effect` and `vp-carousel-acme-flip`,
and the stylesheet is the install's own to enqueue —
`render_block_visual-portfolio/item-template` is where Pro does it. Everything
geometric belongs inside
`@supports (animation-timeline: view())`, for an LTR list (`:dir(ltr)`) and
under `prefers-reduced-motion: no-preference`: without it the two boxes are
still rendered and the carousel is the plain carousel it would have been anyway,
which is also what a visitor who asked for less motion gets.
Firefox and Safari before 26 have no such timelines, and Chromium measures an
RTL list's timelines from the wrong end. The plugin keeps them by hand in both
cases, for every effect the install has, with a classic script that runs on the
`vp-carousel-start` and `vp-carousel-stop` events below. It writes on each slide
how far through `cover` and through `contain` a view timeline would have it, as
`--vp-carousel-cover` and `--vp-carousel-contain`, and marks the list
`vp-carousel-scripted`. An effect then states the same animations for that
marked list, paused and held at those times, the way `_carousel-effects.scss`
does for the free ones. Under RTL the next slide comes from the left, so an
RTL list carries `--vp-carousel-direction: -1`, and every horizontal move and
turn of an effect's keyframes is multiplied by it.

The frame around the list is an inline-size query container, so a width is
stated in `cqw` rather than in a percentage of the list — a carousel that
repeats is padded by half its width at each end, and a percentage of what that
leaves is nothing.

### Carousel marquee

Autoplay has two modes. Slide by slide holds each slide for the delay. A
marquee moves the carousel on without stopping, and is Pro's: the free editor
offers it as a disabled "Marquee (Pro)" option of the _Mode_ select, and the
free plugin has no code that runs one. Choosing it keeps `extensions.marquee`
on the item template, an object whose settings belong to the extension, turns
_Repeat_ on, and puts `vpf.itemTemplateMarqueeControls` (`null`, `{ attributes,
setAttributes }`) where the delay was. The page runs it through the autoplay
events below.

`vpf.carouselAutoplayModes` filters the options of the _Mode_ select, `step` and
`marquee`, each `{ label, value, disabled }`. An option set to `disabled` cannot
be chosen, and a carousel that already uses it keeps it.

### Sitemap

`vpf_parse_sitemap_images_from_blocks` filters the images a post contributes.
The free sitemap integration walks `visual-portfolio/loop` blocks at any nesting
depth and lists images from an **images** source when its item template
contains an `item-image` or `item-cover` block. Posts sources contribute their
featured images through the posts' own sitemap entries.

## Content sources

A source is registered on both sides. JavaScript owns the inspector panel and
the mapping used for the editor preview. PHP maps the options for the front end
and registers the mapped source as an option of the `content_source` control.
An unregistered source renders no items.

```js
// Load this script after visual-portfolio-gutenberg.
wp.data.dispatch( 'visual-portfolio/loop-sources' ).registerSource( {
	name: 'acme/instagram',
	title: 'Instagram',
	SettingsPanel,             // React component, edits `sourceQuery`
	mapToLegacy: ( sourceQuery ) => ( {
		content_source: 'acme-instagram',
		acme_account: sourceQuery.account,
	} ),
} );
```

```php
add_filter(
	'vpf_register_control',
	function ( $control, $name ) {
		if ( 'content_source' === $name ) {
			$control['options']['acme-instagram'] = array(
				'value' => 'acme-instagram',
				'title' => 'Instagram',
			);
		}

		return $control;
	},
	10,
	2
);

add_filter(
	'vpf_convert_loop_source_attributes',
	function ( $legacy, $query_type, $source_query ) {
		if ( 'acme/instagram' !== $query_type ) {
			return $legacy;
		}

		$legacy['content_source'] = 'acme-instagram';
		$legacy['acme_account']   = $source_query['account'] ?? '';

		return $legacy;
	},
	10,
	3
);
```

Register `acme_account` with `vpf_loop_only_options` for the front-end query
and with `vpf_rest_loop_items_source_configs` for the editor preview. If the
source uses the max-pages REST endpoint, add any options it requires to
`vpf_allowed_max_pages_params` as well. Supply the source's data through the
query and item hooks described above.

The sources a loop offers to switch to pass through the `vpf.loopSources`
JavaScript filter (the registered sources, and `{ value }` with the loop's
current one), so a post type that works with one source alone can offer only
it. A source left out stays registered, and a loop saved with it keeps it.

**Images from outside the Media Library.** Insert from URL, in the
menu beside Upload and Add media, adds one by its address and
stores it without an `id`: `{ imgUrl, imgThumbnailUrl, width, height }`, the size
read off the picture when it loads, plus the fields of any image. An address
the gallery already holds is not added twice. The page renders it from the
address through `Visual_Portfolio_Images::get_remote_image()`, in a loop and in
a classic gallery alike, and the lightbox opens it in its one size; a size of 0
is measured by Fancybox and PhotoSwipe. Upload to Media Library in its Image
Settings asks the server to fetch the file (`POST /wp/v2/media` with `url`) and
moves the entry to the new attachment, keeping everything typed into it. An
entry whose attachment was deleted keeps its `id` and stays a No Image item.

**Import sources.** The menu beside _Upload_ and _Add media_ lists the sources of
the `vpf.galleryImportSources` JavaScript filter after its own items. It is given an
empty array and `{ clientId }`, and returns `{ name, label, icon, render }`
entries. Once one is picked the menu mounts `render` as a component with
`{ clientId, importItems, onClose }`. `importItems( items )` hands files to the
gallery's queue, which skips, orders, uploads and reports them as it does a
folder. An item is `{ name, size, path }` plus one of `getFile()`, resolving to
the file's data the editor uploads, or `run()`, resolving to an attachment as
`/wp/v2/media` answers one, for a file the source puts in the library itself.
`POST /visual-portfolio/v1/gallery_file_matches` with `{ ids, files }` answers
the indexes of `files` (`{ name, size }`) the attachments `ids` were uploaded
from; the queue asks it before every import. A file sent with a `checksum` too,
the CRC-32 of its content in eight hex digits, matches only the same content.
The queue reads and compares the content of the files whose name and size match,
so two photos called `001.jpg` are both imported. `getFile()` is called again for
the upload and for each retry. An item with `run()` and no
`getFile()` gives it nothing to read, and is told apart by name and size alone.

**Organize images.** _Organize_ above the images of the Media source opens a
window for changes to many images at a time, once the gallery has two. It selects
with a click, Shift, a sweep over the check marks or the keyboard, and shows all
images, the selected ones, the ones with no category or one category. A selected
image stays on screen under any filter, so no action changes an image out of
sight. The selection gets and loses a category without touching the others an
image has, moves together in gallery order, by dragging or to a place chosen on
the grid, and leaves the gallery with the attachments kept. Every change writes
`imagesQuery.images` and `imagesQuery.categories` at once and is one step of the
editor's undo. Undo in the window has a history of its own, of this gallery since
the window opened, because the editor's covers the whole page. It waits for the
end of an import, which places the images in batches: an undo between two of them
would lose one. For the editor an undo in the window is one more change. The
images are read from the block at the moment of the change, so uploads that land
meanwhile stay.

Per-image fields in the gallery manager are added through the
`VP.LoopImageSettings` slot. The formats its Format list offers come from the
`vpf.loopImageFormats` filter (`{ label, value }`): the fields of a format are a
fill that renders while `image.format` is that format, and a saved format the
list lacks stays on the image. Settings of the Item Cover and Item Image blocks
are added through the `vpf.itemCoverSettingsItems` and `vpf.itemImageSettingsItems`
JavaScript filters. Each is given an empty array and
`{ attributes, setAttributes, clientId }`, and returns `{ name, Item }` entries.
`Item` is a `ToolsPanelItem`, rendered with the same props as an ordinary child
of the Settings panel of the block, so it registers with the panel the way the
built-in ones do.

The item template previews a screen through three JavaScript filters, each
given `{ attributes, deviceType }`: `vpf.itemTemplateTiles` with the desktop
pattern, `vpf.itemTemplateColumns` with the column settings, and
`vpf.itemTemplateEffectDriver` with what runs a carousel effect where the
browser has no timelines, the plugin's own driver by default.
`vpf.itemTemplatePatternEditor` is given `null` and `{ value, onChange }` and
returns what edits the tiles notation under the presets. Pro answers the tiles,
columns and pattern editor filters. The notation itself — `parseTiles`,
`serializeTiles`, `getTileStyles`, `formatTilesNumber` and `tilesLimits` — sits
in the `visual-portfolio/components` store beside `TilesPresetsSelect`, with
`getViewportBreakpoints()` for the breakpoints the editor previews a tablet and
a phone at.

## Abilities for AI agents

On WordPress 7.1 and newer the plugin registers eight abilities with the
Abilities API, in the category `visual-portfolio`. Each is `public`, so the
REST API, the WordPress MCP Adapter and the agents behind it (Claude, Cursor,
any MCP client) can call it, always as the logged-in user and only within
that user's capabilities.

| Ability                                | Permission                                | What it does                                                                                                        |
| -------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `visual-portfolio/get-gallery-options` | `edit_posts`                              | Lists the layouts (the patterns registered for `visual-portfolio/loop`), the sources and the settings.              |
| `visual-portfolio/list-galleries`      | `edit_posts`                              | Lists the loops in posts, pages and templates the user can edit.                                                    |
| `visual-portfolio/find-images`         | `upload_files`                            | Finds Media Library images by words and upload date, to use as a gallery's images.                                  |
| `visual-portfolio/find-posts`          | `edit_posts`                              | Finds published posts of a type by words and terms.                                                                 |
| `visual-portfolio/find-terms`          | `edit_posts`                              | Finds public terms by taxonomy and words.                                                                           |
| `visual-portfolio/get-gallery`         | `edit_post`                               | Reads one loop.                                                                                                     |
| `visual-portfolio/create-gallery`      | `edit_post`, or creating a page or a post | Adds a loop built from a layout to a post, or to a new draft: a page, or a post for a user who cannot create pages. |
| `visual-portfolio/update-gallery`      | `edit_post`                               | Changes the Saved Layout, layout, source, settings or images of a loop.                                             |

A gallery is addressed by `post_id` and `gallery_id`, the loop's `block_id`. A
loop saved without one, or with one an earlier loop of the post already holds,
is `loop-<n>`, its position in the post. Its first change gives it an id of its
own, and a gallery created at the start of the post moves the positions.

The abilities speak a vocabulary of their own rather than block attributes:
`layout` is a pattern slug, `source` is `{ type, ... }` (`images` with
attachment ids, `posts` with a post type, ids, terms, `related` and an order), `settings`
are `columns`, `per_page` and `lightbox`. A new loop starts the way the
editor's setup starts it (`gutenberg/blocks/loop/layout-defaults.js`), with a
fresh `block_id` and the lowest `queryId` free in the post. Writes go through
`wp_update_post()`, so revisions and the Custom Query guard apply.

When `update-gallery` changes the layout alone, the gallery keeps its block
name, items per page and pagination. Its clickable blocks keep the previous
click action, link target and `rel`. If the gallery had no clickable block,
the new layout takes its click action from the gallery's source.

Over REST, `update-gallery` is annotated destructive and idempotent, so its
`run` endpoint answers `DELETE` with the input in the query string, the method
`executeAbility()` of `@wordpress/abilities` picks for it.

**Saved Layouts.** `get-gallery-options` lists the block-based Saved Layouts
the user can sync a gallery with (`saved_layouts`, each `{ id, title }`), the
ones the editor's Saved Layout panel offers. `saved_layout` on
`create-gallery` or `update-gallery` syncs the gallery with one of them: the
loop takes the layout's item template and lightbox with no overrides, and
keeps its own source, items per page and images. A gallery inside a Saved
Layout syncs with none, and neither does one whose item template sits inside
another block, which the layout's merge does not reach.
`saved_layout: null` on `update-gallery` detaches it, and it keeps its current
look; a query string carries no `null`, so `0` does the same there. The rest of
the call applies after the sync or the detach.

A synced gallery is read and changed as the page renders it, through
`Visual_Portfolio_Saved_Layouts::apply_layout()`, and `get-gallery` reports
`saved_layout: { id, title }`, or `null`. A setting that changes what the
layout provides, `columns` and `lightbox` or a setting added through
`vpf_gallery_ability_apply`, is recorded the way the editor records an edit:
every attribute it changed under the item template, by its block's sync key,
and the loop's `lightbox` under `loop`, joins `savedLayout.overrides`, and the
loop is stored with the merged template. A source switch keeps the layout's
click action, as it does in the editor. A locked layout refuses such a change
with `vpf_saved_layout_locked`, and keeps the values of the overrides already
stored for when it is unlocked. `layout` on a synced gallery is refused with
`vpf_synced_layout` unless the same call passes `saved_layout: null`. An error
names a layout the user may not read by its id alone, and a gallery that follows
such a layout is read, changed and detached as it is stored in the page, as in
the editor.

### Extending the vocabulary

`vpf_gallery_ability_vocabulary` filters the sources and settings the
abilities accept. A source is `type => array( label, description, available,
requires_pro, schema, keys )`, where `schema` is a JSON schema whose
`properties` join the input schema of `source`, and `keys` lists the
`sourceQuery` keys `get-gallery` reports as the source's `settings`. A setting is `key => array( description,
schema )`.

```php
add_filter(
	'vpf_gallery_ability_vocabulary',
	function ( $vocabulary ) {
		$vocabulary['sources']['acme/instagram'] = array(
			'label'        => 'Instagram',
			'description'  => 'Photos of an Instagram account.',
			'available'    => true,
			'requires_pro' => false,
			'schema'       => array(
				'properties' => array(
					'account' => array( 'type' => 'string' ),
				),
			),
		);

		return $vocabulary;
	}
);
```

A source of another type reads and writes its fields as `source.settings`,
which the plugin merges into the loop's `sourceQuery`. `get-gallery` reports
them the same way, so an agent can send a gallery back unchanged.

`vpf_gallery_ability_apply` filters the parsed loop after the plugin applied
what it knows, with the ability input, the action, `create` or `update`, and the
loop before the change (on create, the layout's loop). A switch to another
source keeps the keys `sourceQuery` held, as the editor's source picker does,
so a source drops the keys of the source before it that it would misread.
Fields declared at the top level of the source, and settings added above, are
turned into attributes here.

```php
add_filter(
	'vpf_gallery_ability_apply',
	function ( $loop, $input, $action ) {
		if ( 'acme/instagram' === ( $input['source']['type'] ?? '' ) ) {
			// Merge: `sourceQuery` also holds fields of other features.
			$loop['attrs']['sourceQuery'] = array_merge(
				$loop['attrs']['sourceQuery'] ?? array(),
				array( 'account' => $input['source']['account'] ?? '' )
			);
		}

		return $loop;
	},
	10,
	3
);
```

`tests/phpunit/unit/test-class-abilities-coverage.php` fails when the loop gains
an attribute, a layout type, a source or a setup default the abilities have not
decided about, so the abilities change in the same diff as the blocks.

Without Pro, `get-gallery-options` lists the Pro sources, Taxonomies and
Social, with `requires_pro: true`, and asking for one returns the
`vpf_requires_pro` error with a link to Pro.

## Block Bindings

`visual-portfolio/item` binds core blocks to item data. It is a developer tool:
custom binding sources have no editor UI, so a binding is written in the code
editor or arrives inside a pattern. The user-facing path is always blocks.

```html
<!-- wp:paragraph {"metadata":{"bindings":{"content":{
    "source":"visual-portfolio/item",
    "args":{"key":"title"}
}}}} --><p>fallback</p><!-- /wp:paragraph -->
```

`args.key` is the item value without the prefix (`title`, `url`, `imgUrl`,
`author`, `commentsCount`…); the full context key (`vp/itemTitle`) is accepted
too. Non-scalar values and unknown keys resolve to `null`, which leaves whatever
the block saved. The source declares every key of
`Visual_Portfolio_Block_Item_Template::get_context_keys()`, reserved Pro keys
included, so a Pro value added through `vpf_loop_item_context` is bindable
without any change here.

## Interactivity stores

| Store                            | Module                                                 | What it does                                                                                                                                                                              |
| -------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visual-portfolio/loop`          | `build/gutenberg/blocks/loop/view.js`                  | Navigation of the whole family: `actions.navigate`, `actions.navigateTo`, `actions.loadMore`, `callbacks.observeInfinite`, `state.isLoading`, `state.ariaLiveMessage`, `state.isEnhanced` |
| `visual-portfolio/item-template` | `build/gutenberg/blocks/item-template/layouts-view.js` | Justified and masonry layouts                                                                                                                                                             |
| `visual-portfolio/item-template` | `build/gutenberg/blocks/item-template/view.js`         | Carousel layout and controls (`actions.carouselPrev`, `actions.carouselNext`, `actions.carouselGoTo`, `actions.carouselAutoplayToggle`)                                                   |
| `visual-portfolio/item-cover`    | `build/gutenberg/blocks/item-cover/view.js`            | The `fly` effect only                                                                                                                                                                     |

Compose onto a namespace with another `store()` call, and **add** actions rather
than replace the ones already there. Pro adds `actions.search` to
`visual-portfolio/loop`; free never defines it.

Filter, sort and pagination navigation use links or forms the server can
resolve. The loop module swaps regions when it can and falls back to browser
navigation otherwise. A filter or sort form hides its submit button when
`state.isEnhanced` is true. Carousel buttons use the item-template module.

They are directives and actions and nothing else. Each is between 0.7 and 12.2 KB
after gzip. `@wordpress/interactivity` from the WordPress bundle is the only
static dependency loaded apart from them; the item template module bundles
`@reuse-sh/gallery`, which lays out justified rows and masonry lanes. Everything larger is fetched at the moment it is used and never
bundled: `@wordpress/interactivity-router` on the first region swap and Reuse
Carousel from the address on the carousel markup. A plain grid downloads
neither. If the carousel module fails to load, the list remains a native
scroll container and its controls continue to work.

Justified rows and masonry lanes come from `@reuse-sh/gallery`: native Grid
Lanes where the browser has them, its script elsewhere, and its stylesheet, part
of the item template's, before any script runs. jQuery comes in with the
lightbox only.

### Lightbox

Gallery Loop uses Reuse Lightbox in Free and with a Pro version that declares
viewer support. The classic gallery, WordPress image integration and Gallery
Loop with an older Pro version use the vendor chosen in Settings.

An item carries the same `<template class="vp-portfolio__item-popup">` a classic
item does, built by `Visual_Portfolio_Get::get_item_popup_output()` and filtered
by `vpf_popup_output`. The filter receives the loop lightbox settings in
`loop_lightbox`. Triggers are anchors with `data-vp-popup` and the full size
image as `href`. The saved caption sources are `titleSource` and
`descriptionSource` in the `lightbox` attribute. They default to `item_title`
and `item_excerpt`. An item with no popup uses its own address.

A loop has a gallery instance with `$item`, `uid`, `options`, `isPreview()` and
`emitEvent()`. Its UID comes from the loop block ID. Reuse emits these bubbling DOM events
on the loop wrapper. Each event's `detail` array contains the arguments in
the order shown.

| DOM event                | jQuery event        | Arguments                                     |
| ------------------------ | ------------------- | --------------------------------------------- |
| `vp-before-init-popup`   | `beforeInitPopup`   | `[gallery, options, slides, start]`           |
| `vp-init-popup`          | `initPopup`         | `[gallery, options, slides, start, lightbox]` |
| `vp-before-change-popup` | `beforeChangePopup` | `[gallery, lightbox, change]`                 |
| `vp-after-change-popup`  | `afterChangePopup`  | `[gallery, lightbox, change]`                 |
| `vp-before-close-popup`  | `beforeClosePopup`  | `[gallery, lightbox, close]`                  |
| `vp-destroy-popup`       | `destroyPopup`      | `[gallery, lightbox, closed]`                 |

Gallery Loop with an older Pro version uses the events of the viewer selected
in Settings.

| DOM event                      | jQuery event             | Arguments                                      |
| ------------------------------ | ------------------------ | ---------------------------------------------- |
| `vp-before-init-fancybox`      | `beforeInitFancybox`     | `[gallery, options, items, start]`             |
| `vp-init-fancybox`             | `initFancybox`           | `[gallery, options, items, start, fancybox]`   |
| `vp-before-show-fancybox`      | `beforeShowFancybox`     | `[gallery, fancybox, slide]`                   |
| `vp-after-show-fancybox`       | `afterShowFancybox`      | `[gallery, fancybox, slide]`                   |
| `vp-before-close-fancybox`     | `beforeCloseFancybox`    | `[gallery, options, rawItems, fancybox]`       |
| `vp-before-init-photo-swipe`   | `beforeInitPhotoSwipe`   | `[gallery, options, items, start, photoSwipe]` |
| `vp-init-photo-swipe`          | `initPhotoSwipe`         | `[gallery, options, items, start, photoSwipe]` |
| `vp-before-change-photo-swipe` | `beforeChangePhotoSwipe` | `[gallery, slideContext, photoSwipe]`          |
| `vp-after-change-photo-swipe`  | `afterChangePhotoSwipe`  | `[gallery, slideContext, photoSwipe]`          |
| `vp-before-close-photo-swipe`  | `beforeClosePhotoSwipe`  | `[gallery, options, rawItems, photoSwipe]`     |

When jQuery is present, the loop triggers the corresponding `.vpf` and
`.vpf-uid-<uid>` events with the same arguments before dispatching the DOM event.

Before initialization, a listener may
change the viewer options or set `shareUrl(state)` to provide the active slide's
sharing address. Before a slide change, the event identifies the
upcoming index while the current slide is still active. Settings control
whether users may open the thumbnail strip. Its button starts closed.

The click actions of the item blocks are None, Open the item, Open in lightbox
and Open its link, else in lightbox (`url-or-popup`): a post opens itself, an
image with a link of its own follows it, and any other image opens the
lightbox. An extension adds its own to the editor through the
`vpf.itemClickActions` JavaScript filter (`{ label, value, icon, excludeSources }`)
and renders them through `vpf_loop_item_click_attributes`. `excludeSources`
lists the content sources whose items the action cannot open, as Quick View
leaves out social networks; a block already set to it keeps the choice listed. Without Pro the list ends with a
disabled "Quick View (Pro)". `VPPopupAPI.getLoopGallery( loop )`
gives the stand-in of a loop to a script that opens the lightbox itself, so its
events name the same gallery.

### Infinite scroll

An infinite trigger loads the next page once it comes within 300px of the
viewport. `data-vp-infinite-threshold` on the trigger, in whole pixels, sets
that distance instead; whoever renders the trigger writes it.

Before every load it starts by itself, the trigger dispatches
`vp-infinite-load`: bubbling, cancelable, with no detail. A script that calls
`preventDefault()` holds that one load, and the trigger stays a Load More
button. The event is sent again when the trigger comes back into view and
after a load a click started, so a script that keeps the load held cancels it
each time. A click on the trigger never sends it. A page that failed to load
is asked for again, so the same address can come up twice.

### Loop events

A loop wrapper (`.vp-block-loop` with `data-wp-router-region`) sends two
bubbling events around every address it loads, so that a script can serve the
pages or follow what the loop shows. Pro prefetches through them under Ajax
Caching.

`vp-loop-request` comes right before the loop loads an address. `detail.href`
is the absolute address, `detail.purpose` is `navigate` for a filter, sort,
pagination or search that swaps the loop, or `append` for a Load More or
infinite page added under it. A script that holds the page calls
`detail.respondWith( page )` synchronously in its listener, with the page HTML
or a promise of it. The first call wins. A null, a rejection or anything but a
string loads the address as if nobody had answered. An answer not settled after
10 seconds is dropped: an `append` fetches the page itself, a `navigate` loads
the address in full, as when the router's own fetch hangs. A newer navigation
of the same loop makes an older answer do nothing. A `navigate` answer goes to
the router, which keeps the first page it holds for an address for the rest of
the visit and shows it again on Back: answer with the page the server would
send, not an edited one.

`vp-loop-loaded` comes after the loop shows what it loaded, with the same
`detail.href` and `detail.purpose`. It is not sent for a load that failed or
that a newer one replaced, and no event of its own reports either: a
`vp-loop-request` that no `vp-loop-loaded` with the same `href` follows was
one of the two. A failed load the visitor started by a click loads the
address in full, so the page leaves. A failed `append` an infinite trigger
started on its own stops there, and the trigger stays a Load More button
that loads the page again when it is clicked or comes back into view.

A script working from the markup can rely on these: the loop wrapper has
`vp-is-loading` while it loads; a navigate link is
`a[data-wp-on--click="actions.navigate"]`; a Load More or infinite trigger is
`.vp-block-loop-pagination-trigger`, and its `href` is the next page.

A script leads a loop to an address of its own with
`actions.navigateTo( href, { replace, ref } )` on `visual-portfolio/loop`. It
swaps the loop the way a navigate link does, and sends the same two events.
`href` is absolute or relative to the page, `replace` replaces the current
history entry instead of adding one, and `ref` is an element inside the loop,
the current element when left out. It returns a promise of whether this swap
was the loop's latest and finished rendering, and leaves the focus alone. Call
it from an action or a callback of any store, or from a function wrapped in
`withScope()`, inside the loop it swaps: the loading state is written on the
context of the loop the call runs in, so `ref` belongs to that same loop.

### Carousel events

The carousel takes commands as DOM events on the list element of an item
template:

| Event                       | Payload                                                                                                                                                                                                                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vp-carousel-go-to`         | `detail.index` selects a zero-based slide index. Optional `detail.behavior: 'instant'` moves the carousel to that slide's resting position before `dispatchEvent()` returns and cancels any smooth move in progress. Omit `behavior` for the default smooth scroll, which respects reduced motion. |
| `vp-carousel-step`          | a control requested a move; restart the autoplay countdown                                                                                                                                                                                                                                         |
| `vp-carousel-autoplay`      | `detail.playing` — `false` holds autoplay, `true` releases it                                                                                                                                                                                                                                      |
| `vp-carousel-place`         | `detail.position` — a scroll position on a repeating carousel, applied at once; written back as the resulting scroll position                                                                                                                                                                      |
| `vp-carousel-autoplay-take` | the autoplay stops moving the carousel and hands each frame to the script that took it                                                                                                                                                                                                             |

And announces itself on the same element, bubbling, so that a script outside
the module can run beside a carousel for as long as it runs:

| Event                        | When                                                                                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vp-carousel-start`          | the module has started the carousel, once per start — a Load More starts it again                                                                                                                       |
| `vp-carousel-stop`           | the module is about to let go of it                                                                                                                                                                     |
| `vp-carousel-travel-start`   | a command is about to move a repeating carousel; the marquee yields control (not bubbling)                                                                                                              |
| `vp-carousel-travel-end`     | the move has settled and the marquee can resume (not bubbling)                                                                                                                                          |
| `vp-carousel-autoplay-frame` | a frame of a taken autoplay: `detail.elapsed` in milliseconds, `detail.held` (the visitor's stop, a script's hold, off the screen, the keyboard), `detail.pointer` and `detail.keyboard` (not bubbling) |

A script that takes the autoplay moves the carousel itself and keeps the rest:
the pauses, the play and pause button, and a visitor who asked for less
motion, for whom no frame ever comes. It takes it again on every
`vp-carousel-start`, since a Load More starts a new autoplay. The carousel
controller suspends snapping while the marquee places the track. User input
and control commands can take the track back.

Holding autoplay is not the same as stopping it: the pause a pointer or a focus
already applies keeps working underneath, and releasing the hold does not
override it.

Nor does it override the visitor. The _Carousel Play and Pause_ button writes
its own answer down separately and sends the same event with
`detail.source: 'visitor'`; a hold released by anything else leaves that answer
alone, so closing a lightbox never starts a carousel somebody had stopped.

## URL parameters and caching

State lives in the URL. A loop that carries a query id owns its own parameters,
so two galleries on one page never move each other:

| Role               | Legacy name       | Named after the loop  |
| ------------------ | ----------------- | --------------------- |
| Page               | `vp_page`         | `vp-{queryId}-page`   |
| Filter             | `vp_filter`       | `vp-{queryId}-filter` |
| Sort               | `vp_sort`         | `vp-{queryId}-sort`   |
| Search             | none, see below   | `vp-{queryId}-search` |
| Random seed        | `vpf_random_seed` | shared by the page    |
| An extension's own | none              | `vp-{queryId}-{name}` |

Defaults are never written: page one, an empty filter, the default sort and an
empty search are removed from the URL rather than spelled out. The canonical view of a page is
therefore the URL with no parameters at all. A filter or sort form submitted
without JavaScript is the exception. It names its parameter even for "All" or the
default order, and an empty value reads the same as none.

The search has no legacy name. `vp_search` belongs to the classic search element,
and every gallery on the page reads it, so a loop searches only under its own
query id. Pro's Gallery Search replaces the history entry of the search before
it rather than adding one per pause in the typing, so Back leaves the search in
one step.

**The portfolio archive.** A loop with the Current Query source on the page mapped
to the portfolio archive keeps its category and its page in the path, the way the
classic block does. Its filter links to /portfolio-category/{slug}/ and "All" to
the archive page, its pages are /page/N/ under the current address, and its
filter lists the categories of the whole archive with the one of the address
active. With plain permalinks the archive has no paths of its own, and the loop's
parameters address it the way they address any page. The page the plugin creates
for the archive uses Visual Portfolio (Legacy).

### What a page cache sees

Navigation is plain GET, which is exactly what a page cache understands. Each
distinct combination below is a separate cacheable URL:

| Variation                 | Cacheable         | Notes                                                                                                                                         |
| ------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| No parameters             | yes               | The canonical page. Follows the site's indexing settings                                                                                      |
| `vp-1-page=N`             | yes               | One entry per page. Valid pages after page one link to their available neighbors in the head                                                  |
| `vp-1-filter=…`           | yes               | One entry per term shown by the filter                                                                                                        |
| `vp-1-sort=…`             | yes               | One entry per sort option                                                                                                                     |
| `vp-1-search=…`           | unbounded         | One entry per term a visitor types                                                                                                            |
| `vp-1-{name}=…`           | yes, or unbounded | An extension's own parameter. Bounded for a set of choices, unbounded for a range a visitor types                                             |
| Combinations of the above | yes               | The product of them, which is what to keep an eye on: three galleries with four filters and four sort options each is already a large surface |
| `vpf_random_seed=…`       | unbounded         | See below                                                                                                                                     |

On pages outside the mapped portfolio archive, the WordPress `wp_robots`
filter receives `noindex` for filters, sorts, searches, random seeds, and page
numbers above one. It also receives `follow` unless `nofollow` is already
set. SEO integrations can adjust these directives through the same filter.
Rank Math and All in One SEO replace that filter with their own, so the same
`noindex` goes to `rank_math/frontend/robots` and `aioseo_robots_meta`.

Gallery Loop navigation uses ordinary GET URLs. A public page cache can serve
the same URLs to the browser and the Interactivity router. Follow the site's
cache rules for authenticated visitors, who can see layouts they can edit.

**Random order.** A gallery ordered randomly draws a new order on every request,
so its pagination links carry `vpf_random_seed` to hold one order still. That
seed is part of the URL, so caching every seed can create an unbounded number
of entries. Keep the seed in the cache key to preserve one order across pages,
or bypass the page cache for seeded URLs.

**Commercial cache plugins.** WP Rocket, LiteSpeed Cache and Cloudflare APO were
not exercised: they are not installed in this repository's environment and a run
against them has not been faked. The properties that matter to all three are the
ones above — GET navigation, no cookies, no `Vary`, state in the query string —
and the one setting worth checking on any of them is the treatment of query
strings: a cache configured to ignore unknown parameters entirely will serve
page one for every page of a gallery. Add `vp_page`, `vp_filter`, `vp_sort` and
`vp-*-page|filter|sort|search` and `vpf_random_seed` to the list of parameters that
form the cache key, or bypass the cache for seeded URLs as described above.

**Pro's ajax cache module** serves the legacy gallery. It is built around the
`vpf_ajax_call` POST of the legacy renderer, and this family keeps none of it: GET
navigation is cached by the page cache itself. What the module did for the
visitor, fetching the next state before the click, Pro does for this family
through the [loop events](#loop-events), under the same Ajax Caching setting.

## Images

Item images are rendered through `Visual_Portfolio_Images::get_attachment_image()`,
the one path that carries `srcset`, the `wp-image-{id}` class, the plugin's lazy
loading and the remote images of the Pro sources.

**Size.** `sizeSlug` defaults to the size the gallery wants, chosen when the
block is inserted from the columns of the layout around it: `vp_xl` up to two
columns, `vp_lg` at three to five, `vp_md` beyond. It is a default, not a rule —
the setting belongs to the user from then on.

**Priority.** The first item gets `fetchpriority="high"` if WordPress still has
a high-priority image available for the request. The first row loads eagerly,
as do the trailing slides shown up front by a repeating carousel. WordPress
decides loading attributes for the other images. The plugin skips its own lazy
loading on the high-priority image.

## Saved Layouts

On WordPress 7.1 and newer a new Saved Layout (`vp_lists`) holds a Gallery Loop
in its content. _Add New Saved Layout_ opens the block editor on it, and
`post-new.php?post_type=vp_lists&vp_layout=legacy` opens the legacy settings
editor. A layout is block-based when its content holds a
`visual-portfolio/loop`; every other layout, an empty one included, is legacy
and keeps its settings in `vp_*` meta. Legacy layouts are never converted.

**Inserting.** Visual Portfolio Saved Layout (Legacy) and
`[visual_portfolio id="…"]` render a block-based layout's content through
`Visual_Portfolio_Saved_Layouts::render()`.
A layout reached again while it renders, directly or through another layout,
renders nothing at that level. A draft renders only for users who can edit it.

**Syncing.** A loop syncs with a block-based layout through its `savedLayout`
attribute:

```json
{ "savedLayout": { "id": 128, "overrides": { "k3f2a9c10": [ "layoutColumnCount" ], "loop": [ "lightbox" ] } } }
```

The layout provides the item template, every block inside it and the loop's
`lightbox`. The loop keeps its source and query (`queryType`, `baseQuery`,
`postsQuery`, `imagesQuery`, `sourceQuery`), its ids, its own block supports
and the blocks around the item template. Blocks are matched by
`metadata.vpSyncKey`, which the layout editor gives every block of the item
template and `save_post` fills in where it is missing, derived from the block's
position. `overrides` lists, per sync key, the attributes the loop changed; their
values are the loop's own, or the block default when the loop's block no longer
carries one. `extensions`, the object several settings of the item blocks share,
is listed key by key as `extensions.<key>`: that key takes the loop's value, or
is dropped when the loop's block no longer carries it, and the other keys stay
the layout's. A bare `extensions`, as earlier versions of the plugin stored it,
still takes the loop's whole object. A block that saves markup of its own, such as a paragraph, a
heading or a group, keeps part of its settings in that markup, so once any of
its attributes is overridden the loop's block is used whole, every attribute
and its markup; the blocks inside it are still merged one by one. Item blocks
save no markup of their own and take only the attributes listed. The reserved
key `loop` holds the loop's own synced attributes.

The merge runs on `render_block_data`, so a change to the layout reaches every
page on its next render. In the editor the same merge is applied when the page
opens and whenever the overrides change, and the structure of a synced item
template is locked (`templateLock: 'all'`), and _Change layout_ leaves the
toolbar. The settings panels of the family import `ToolsPanel` and
`ToolsPanelItem` from `gutenberg/components/tools-panel`, which mark a changed
setting and reset it to the layout; a lint rule (`noRestrictedImports` in
`biome.json`) keeps core's out of `gutenberg/`. An extension gets the same two
components from `select( 'visual-portfolio/components' ).get()`. A panel built
on core's components directly gets no marker, and its reset is recorded as a
change. An item owns the attributes its `onDeselect` writes, or the
`attributeKeys` it is given, and of `extensions` the keys that handler changes.
A handler that drops a key the page does not set writes `extensions` as it is,
so that item owns every key cleared on the page: those items are marked and
reset together, unless each names its key in `attributeKeys`, such as
`[ 'extensions.tilt' ]`. Items that share any other attribute are marked and
reset together.

A layout with `vp_saved_layout_locked` set ignores the overrides on the page and
disables its item template in the editor. A trashed layout still syncs. Deleting
a layout for good writes the values each synced loop rendered with into that
loop and removes `savedLayout`, in background batches through
`wp_update_post()`, so a revision keeps the earlier content.

**Usage.** Saving a post records the layouts it syncs with and inserts in the
non-unique meta `_vpf_saved_layout_synced` and `_vpf_saved_layout_inserted`.
Shortcodes in `post_content`, including WPBakery elements, count as inserts.
On pages edited with Elementor the index also reads Visual Portfolio widgets
from `_elementor_data`, using `saved_id` or the legacy `id`. Each page counts
once per layout. WP-Cron and library requests index existing pages in batches
until `vpf_saved_layout_usage_indexed_v2` is set.

**Library.** `Saved Layouts` in the plugin menu (`admin.php?page=vpf-saved-layouts`)
is a React page, `assets/admin/pages/saved-layouts/`, in the plugin's admin
page frame (`assets/admin/pages/components/page.js`), built by the admin
pages compilation of `webpack.config.js`, which bundles DataViews and uses
WordPress's own components. It reads `wp/v2/vp_lists` in the edit context,
which includes the `vpf_layout` field with the kind, source, preview settings
and URL, usage, shortcode, and edit link. It also uses these routes of
`visual-portfolio/v1`:

| Route                               | Does                                                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `GET saved-layouts/<id>/usage`      | Posts that use the layout, with how and with how many changed settings                                                                    |
| `POST saved-layouts/<id>/duplicate` | Copies the content and the `vp_*` meta into "<title> (copy)"; a published or private layout keeps its status, others become drafts        |
| `GET saved-layouts/export?ids[]=`   | The export file, `{ "type": "visual-portfolio/saved-layouts", "version": 1, "layouts": [ … ], "attachments": { "<id>": "<file name>" } }` |
| `POST saved-layouts/import`         | Creates layouts from an export file, dropping images the site does not have, or has under another file name when the file lists names     |

An import that cannot create a layout goes on with the others. Its response lists
the new ids in `created`, the title and the reason of each layout it could not
create in `failed`, and counts the images left out of the created ones in
`droppedImages`.

The export file holds no gallery passwords. A layout with password protection
turned on is marked with `needsPassword` and raises the file to version 2, which
plugins up to 4.1.0 refuse, since they would publish the gallery open. The import
creates a marked layout as a draft and counts it in `withoutPassword`. A file from
4.1.0 or older still has its passwords, and its galleries are published locked.

A card's preview is the layout rendered on the front end at
`/?vp_layout_preview=<id>&_wpnonce=…` (nonce `vp-layout-preview`, for users who
can edit the layout), with the theme's styles and the gallery's scripts, at
1200px wide and scaled into the card. The page reports to the library whether
the layout has items and how tall it is; one without items, a row of the table
or the list, and a card still loading show a schematic drawn from the settings.

## Legacy hooks with no equivalent

The template actions of the legacy renderer — `vpf_before_each_item`,
`vpf_each_item_start`, `vpf_each_item_end`, `vpf_after_each_item`,
`vpf_each_item_tag_*`, `vpf_extend_portfolio_*class*`, `vpf_layout_elements` —
have no counterpart here, deliberately. In a block world the item template and
the composition of a loop are the user's, expressed in blocks. Add **data** with
`vpf_loop_item_context` and **markup** with a block of your own; the two together
do everything the template actions did, and the result is something the user can
see and move.

The same goes for skins, `layout_elements`, `stretch` and the typography and
dimension settings of the legacy gallery: they are block patterns, inner blocks,
`align: wide|full` and block supports now.
