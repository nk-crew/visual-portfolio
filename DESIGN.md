# Settings screens

Settings is a framed page (see Plugin admin pages). Its tabs are the header's sections, each group of settings is a white card on the gray canvas, and the tab on screen puts its own Save Changes button where the header's action goes; below 783px it stays at the bottom of the screen. General, Images and Popup & Lightbox use WordPress Gutenberg controls with one label style; the tabs the Settings API draws itself, Pro's among them, keep their renderer inside a card.

Primary settings stay visible. Advanced or infrequently changed settings use collapsed groups. General groups custom taxonomies, performance and responsive breakpoints. Images groups independent layout and lightbox image sizes. Popup shows Behavior, Controls and Appearance before thumbnails, Albums, Quick View and Advanced.

Use the labels, descriptions, defaults and limits registered by the settings API. Keep Pro controls disabled in Free and show their existing upgrade links. Use the corrected group name Controls.

Hidden and collapsed controls preserve pending values and submit them through the existing form. Numeric controls allow intermediate typing and use native final validity. Dependency changes never reset values. Group disclosure uses native keyboard behavior.

Restore Focus is available when Vendor Script is set to Legacy Fancybox or Legacy PhotoSwipe. Switching to Visual Portfolio Lightbox hides the control and preserves its value for the legacy vendors.

Each setting is one row in its group's card, with a 1px divider between rows. The name and description sit on the left and the control on the right: a toggle at the right edge, any other control filling a 280px column. The control centers on the name and description together; a textarea or an image aligns to the top instead. Size fields (image sizes, breakpoints) stay a responsive grid with name, field and description stacked. Below 783px every row stacks in that same order.

Watermarks and the Social Feeds preview are outside this design change.

# Plugin admin pages

Screens the plugin draws itself are React pages in one frame (`assets/admin/pages/components/page.js`), modeled on the Site Editor's screens: a white header edge to edge over WordPress's gray canvas, the work in white cards on that canvas, and no plugin navigation bar, since the WordPress sidebar already lists every page. A page header holds the title, one line on what the page is for, the page's actions on the right, and its sections as underline tabs with counts where a count helps choose. Sections change the URL, so they can be bookmarked and the back button works. Content starts under the header at the same 32px gutter. Cards have a 1px #e0e0e0 border, an 8px radius and 24px of padding, measured to the first and last line of text, and 16px below 783px. The Welcome screen shown after activation sits in the frame at the same gutter on white, with no header, since its own hero names the plugin and it is read rather than worked in.

Core list screens (Projects, Categories, Tags, and Pro's Proofing list) keep WordPress's markup, since other plugins extend them. They get the frame's header above it, with Projects, Categories and Tags as its sections and the Add New link as its action, and WordPress's own title is hidden. Only their layout changes. A post list and its controls share one card in two rows above the table: the status links with search on the right, then bulk actions, filters and, with more than one page, pagination. The table is drawn the way DataViews draws its own: no frame, shadow or stripes, a 1px line between rows. A taxonomy's add form and its list are two cards side by side, stacked below 783px. Screen Options is a plain link in the header, beside the sections. Columns, filters, row actions and forms stay WordPress's, so what other plugins print there keeps its place.

A list screen gets this header through the `vpf_admin_list_screens` filter, whose docblock in `classes/class-admin.php` holds its shape; that is how Pro's list screens join the frame. Lists that belong together, such as a post type and its taxonomy, carry the same sections, so they read as one page with tabs. A tab shows only when the user can open its screen, and a single tab left gets no tab bar.

# Saved Layouts library

The Saved Layouts screen is a plugin admin page (see Plugin admin pages) with DataViews, the whole library in one card. It takes its type, spacing and colors from WordPress's components and adds no values of its own beyond the layout preview and the Legacy badge. Search, filters and, in the grid and list, Select all share one toolbar row; the grid has no select-all row of its own.

Grid is the default view and table the dense one. A card shows a preview, the title, one summary line (source · layout) and usage. A card's preview is the layout as a page renders it, scaled from a 1200px page and centred when it is shorter than the card. While it loads, in table and list rows, and for a layout with no items, the preview draws the arrangement from the settings in neutral placeholder tones. Legacy layouts carry a yellow Legacy badge; drafts carry their status. Rare actions live in the item menu; destructive ones open a dialog that names the pages a layout is used on.

New layouts are added from one split button whose menu holds the legacy editor. Below the medium breakpoint the button reads Add New and Import becomes an icon button.

Export and import of a gallery with its images are one medium dialog each, whose title and buttons change with the step: what goes along, the progress, and what came of it. The check before an import changes nothing. It leads with thumbnails and one sentence of facts, then the choice there is, then a note for each thing that arrives differently, a line and its consequence in gray. A running import closes only with Stop. Settings files import at once, and ask first only when their images are not on the site.

In the editor, a setting a synced gallery changed shows a dot, "Changed on this gallery" and a reset icon above its control, in the theme color. A gallery that is not synced shows nothing of Saved Layouts in its inspector: Sync with Saved Layout… and Save as Saved Layout… live in the block's menu, as core's Create pattern does, since few galleries are synced. A synced gallery shows one status line at the top of the inspector, with no card around it: the synced-pattern icon, the layout's name, how many settings the gallery changed with an inline Reset, and a menu with Edit, Sync with another and Detach.

# Gallery Loop lightbox

The caption sits at the bottom of the viewport, above bottom thumbnails and beside side thumbnails. Its rendered height determines how much space it takes from the photo. An empty caption takes no space. Long captions scroll, including from the keyboard. Tall photos remain pannable at their fitted width.

Closing an image uses the crop of the rendered photo. Closing returns focus to the last photo's visible link, or to the visible opener when that link is unavailable. A slideshow stops at the last photo when Loop is off.

Available toolbar buttons keep their order and spacing while zoomed. When Loop is off, the previous and next buttons stay in place at the ends and use the native disabled state with a dimmed appearance. Share opens a dark panel at least 11rem wide when space allows, with a visible focus outline on each link.

# Gallery Loop

The carousel viewport is a keyboard stop. Slide links and buttons keep their document order and stay visible when focused. An arrow button keeps focus when it reaches the end and is announced as disabled. Each dot row has one Tab stop. Left and Right move focus in the reading direction, Home and End reach the bounds, and Enter or Space selects the focused dot. The current marker follows the displayed slide.

The item layout sets the space between cards. Inside a card, use the theme's block gap when it defines one. Otherwise, the media has a small gap before the caption, and the caption's title and details sit closer together. Use the theme's font size and spacing presets for these defaults. Keep the theme's fonts and colors, and let block settings set the layout, spacing and typography for each gallery.

Gallery controls use the same defaults on the page and in the editor canvas. Every control, Pro's filters, Active Filters and Filters Panel included, takes the theme's small font size preset, so a row or a column of them reads at one size. Filter, sort and page links show the current choice visibly. The underline marks it; other links in a control show one only on hover, and a choice with its own mark, such as a checkbox or a chip, has none. Fields in a narrow column keep to its width. Search and select fields share the same field styling. Controls wrap when space runs out, show a visible keyboard focus ring, and keep loading feedback visible when reduced motion is enabled.

Pending Gallery Item Image and Gallery Item Cover pictures keep their frame and show a static light gray backdrop. High-priority pictures and eager carousel wraparound pictures paint as soon as the browser has pixels. Other native images that finish loading reveal with a short opacity fade. Already loaded images and failures settle immediately. Reduced motion keeps the loading backdrop and removes the fade.

Images are added to a Gallery Loop through one split button: its main part does what its label says, and the arrow opens the menu of the other ways. In the block it is filled and leads with Upload, with an outlined Media Library button right after it; in the inspector it is dashed, sits under the images and leads with Add media, which opens the Media Library. Other sources stays a separate quiet link in the block, since it replaces the images rather than adds them. A way the user's account cannot use is left out.

Changes to many images of a gallery live in one full-screen window, opened by the Organize link beside the image count; the sidebar keeps the changes to one image. The images are on the left, and what can be done to the selected ones is in a panel on the right, which folds under the images below 782px. A change applies at once, with no Apply button or confirmation, because Undo sits in the window's header. A category only some of the selected images have shows the mixed checkbox and how many have it.
