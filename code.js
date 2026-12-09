/// <reference path="./plugin.d.ts" />
/// <reference path="./app.d.ts" />

function init() {
    $ui.register((ctx) => {
        const MAX_ITEMS = 20
        const ENABLED_KEY = "enabled"
        const SLOT_KEY = "slot"
        // Elements are tagged with data attributes. Their ids must not be changed:
        // Seanime keeps tracking a created element by the id it generated.
        const ROW = "[data-rw-row]"
        const OPTION = "[data-rw-option]"
        const END_DIVIDER = '[data-home-screen] [data-home-screen-item-divider="true"]'
        const DIVIDERS = "[data-home-screen] [data-home-screen-item-divider]"

        // slot 0 = top of the home rows, 1 = below the first section, and so on.
        // A number past the last section means "bottom".
        let enabled = $storage.get(ENABLED_KEY) === true
        let slot = Number($storage.get(SLOT_KEY)) || 0

        const mediaCache = {}
        let unlisten = []

        // ------------------------------------------------------------------ data

        function toMillis(time) {
            if (!time) return 0
            if (typeof time.unixMilli === "function") return time.unixMilli()
            return Date.parse(String(time)) || 0
        }

        function toCard(media) {
            const title = media.title || {}
            const cover = media.coverImage || {}
            return {
                title: title.userPreferred || title.romaji || title.english || "Anime " + media.id,
                cover: cover.extraLarge || cover.large || cover.medium || "",
            }
        }

        function cacheCollection() {
            try {
                const collection = $anilist.getAnimeCollection(false)
                const lists = (collection && collection.MediaListCollection && collection.MediaListCollection.lists) || []
                lists.forEach((list) => {
                    (list.entries || []).forEach((entry) => {
                        if (entry.media) mediaCache[entry.media.id] = toCard(entry.media)
                    })
                })
            }
            catch (e) {
                console.error("Could not read the anime collection", e)
            }
        }

        async function getRecentlyWatched() {
            const history = ctx.continuity.getWatchHistory() || {}
            const items = Object.keys(history)
                .map((key) => history[key])
                .filter((item) => item && item.mediaId)
                .map((item) => ({
                    mediaId: item.mediaId,
                    episode: item.episodeNumber,
                    percent: item.duration > 0 ? Math.min(100, Math.round(item.currentTime / item.duration * 100)) : 0,
                    watchedAt: toMillis(item.timeUpdated),
                }))
                .sort((a, b) => b.watchedAt - a.watchedAt)
                .slice(0, MAX_ITEMS)

            cacheCollection()

            for (let i = 0; i < items.length; i++) {
                const id = items[i].mediaId
                if (!mediaCache[id]) {
                    // Streamed without being on any list
                    try {
                        const entry = await ctx.anime.getAnimeEntry(id)
                        if (entry && entry.media) mediaCache[id] = toCard(entry.media)
                    }
                    catch (e) {
                        console.warn("No details for anime " + id)
                    }
                }
                const card = mediaCache[id] || { title: "Anime " + id, cover: "" }
                items[i].title = card.title
                items[i].cover = card.cover
            }

            return items
        }

        // ------------------------------------------------------------------ markup

        // "=" and ":" are escaped too, so a title can never trip Seanime's script filter
        function esc(value) {
            return String(value)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/=/g, "&#61;")
                .replace(/:/g, "&#58;")
        }

        function timeAgo(ms) {
            if (!ms) return ""
            const minutes = Math.floor((Date.now() - ms) / 60000)
            if (minutes < 1) return "just now"
            if (minutes < 60) return minutes + "m ago"
            if (minutes < 1440) return Math.floor(minutes / 60) + "h ago"
            return Math.floor(minutes / 1440) + "d ago"
        }

        function cardHTML(item) {
            const image = item.cover
                ? '<img src="' + String(item.cover).replace(/"/g, "%22") + '" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover">'
                : ""

            return '<div id="rw-card-' + item.mediaId + '" title="' + esc(item.title) + '" style="flex:0 0 12rem;cursor:pointer">'
                + '<div style="position:relative;height:17rem;border-radius:0.5rem;overflow:hidden;background:#161616">'
                + image
                + '<div style="position:absolute;left:0;right:0;bottom:0;height:4px;background:rgba(255,255,255,0.2)">'
                + '<div style="height:100%;width:' + item.percent + '%;background:rgb(var(--color-brand-500, 97 82 223))"></div>'
                + "</div>"
                + "</div>"
                + '<p style="margin-top:0.5rem;font-weight:600;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">' + esc(item.title) + "</p>"
                + '<p style="font-size:0.875rem;opacity:0.5">Episode ' + item.episode + " · " + timeAgo(item.watchedAt) + "</p>"
                + "</div>"
        }

        function rowHTML(items) {
            const heading = '<h2 style="margin-bottom:1rem">Recently watched <span style="opacity:0.4;margin-left:0.5rem">' + items.length + "</span></h2>"

            if (!items.length) {
                return heading + '<p style="opacity:0.5">Nothing here yet. Turn on "Enable watch history" in Settings, then play an episode.</p>'
            }

            return heading
                + '<div style="display:flex;gap:1rem;overflow-x:auto;padding-bottom:0.75rem">'
                + items.map(cardHTML).join("")
                + "</div>"
        }

        // ------------------------------------------------------------------ home row

        let rendering = false
        let renderAgain = false
        let currentRow = null

        async function drawRow() {
            unlisten.forEach((stop) => stop())
            unlisten = []

            // Seanime can answer a query before it applies earlier changes from the same
            // batch, so the last row is removed through its handle first
            if (currentRow) currentRow.remove()
            currentRow = null
            const strays = await ctx.dom.query(ROW)
            strays.forEach((element) => element.remove())
            if (!enabled) return

            const end = await ctx.dom.queryOne(END_DIVIDER)
            if (!end) return // not on the home screen

            const items = await getRecentlyWatched()

            const container = await end.getParent()
            if (!container) return
            const children = await container.getChildren()
            const dividers = await ctx.dom.query(DIVIDERS)
            const anchors = [children[0]].concat(dividers)
            const index = Math.min(slot, anchors.length - 1)

            const element = await ctx.dom.createElement("div")
            element.setAttribute("data-rw-row", "")
            element.setCssText("position:relative;z-index:5;padding:0 1rem;" + (index === 0 ? "margin-bottom:2rem" : "margin-top:2rem"))
            element.setInnerHTML(rowHTML(items))
            anchors[index].before(element)
            currentRow = element

            items.forEach((item) => {
                const card = ctx.dom.asElement("rw-card-" + item.mediaId)
                unlisten.push(card.addEventListener("click", () => {
                    ctx.screen.navigateTo("/entry", { id: String(item.mediaId) })
                }))
            })
        }

        // Only one draw at a time, otherwise two quick events would insert two rows
        async function renderRow() {
            if (rendering) {
                renderAgain = true
                return
            }
            rendering = true
            try {
                do {
                    renderAgain = false
                    await drawRow()
                } while (renderAgain)
            }
            catch (e) {
                console.error("Could not draw the Recently Watched row", e)
            }
            rendering = false
        }

        // ------------------------------------------------------------------ Home settings option

        let addingOption = false
        let optionUnlisten = []

        function buttonHTML(id, label, primary) {
            return '<button type="button" id="' + id + '" style="padding:0.35rem 0.75rem;border-radius:0.5rem;font-size:0.875rem;font-weight:600;cursor:pointer;'
                + (primary ? "background:rgba(97,82,223,0.25);color:#c7c2ff" : "background:rgba(255,255,255,0.08);color:#ddd")
                + '">' + label + "</button>"
        }

        async function optionHTML() {
            const dividers = await ctx.dom.query(DIVIDERS)
            const last = dividers.length // slot index of "bottom"
            const index = Math.min(slot, last)
            const position = index === 0 ? "Top" : index >= last ? "Bottom" : "Below section " + index

            const controls = enabled
                ? '<span style="font-size:0.875rem;opacity:0.7">' + position + "</span>"
                + buttonHTML("rw-up", "↑ Up")
                + buttonHTML("rw-down", "↓ Down")
                + buttonHTML("rw-toggle", "Remove")
                : buttonHTML("rw-toggle", "+ Add", true)

            return '<div class="flex-1">'
                + '<div class="font-medium text-white">Recently Watched</div>'
                + '<p class="text-xs text-[--muted]">Display a carousel of the anime you played most recently.</p>'
                + '<div class="text-sm text-gray-400">' + (enabled ? "Row · Added" : "Row") + " · Plugin</div>"
                + "</div>"
                + '<div style="display:flex;align-items:center;gap:0.5rem">' + controls + "</div>"
        }

        async function moveBy(step) {
            const dividers = await ctx.dom.query(DIVIDERS)
            slot = Math.max(0, Math.min(dividers.length, Math.min(slot, dividers.length) + step))
            $storage.set(SLOT_KEY, slot)
        }

        // Takes the element itself: querying for it straight after inserting it can come back empty
        async function drawOption(element) {
            optionUnlisten.forEach((stop) => stop())
            optionUnlisten = []

            element.setInnerHTML(await optionHTML())

            const listen = (id, handler) => {
                optionUnlisten.push(ctx.dom.asElement(id).addEventListener("click", async () => {
                    await handler()
                    await drawOption(element)
                    await renderRow()
                }))
            }

            listen("rw-toggle", () => {
                enabled = !enabled
                $storage.set(ENABLED_KEY, enabled)
            })
            if (enabled) {
                listen("rw-up", () => moveBy(-1))
                listen("rw-down", () => moveBy(1))
            }
        }

        // The option goes at the end of the "Available Items" section of the Home settings
        async function addOption(heading) {
            if (addingOption) return
            addingOption = true
            try {
                if ((await heading.getText()).trim() === "Available Items" && !(await ctx.dom.queryOne(OPTION))) {
                    const titleBar = await heading.getParent()
                    const section = titleBar && await titleBar.getParent()
                    if (section) {
                        const element = await ctx.dom.createElement("div")
                        element.setAttribute("data-rw-option", "")
                        element.setAttribute("class", "flex items-center gap-3 p-3 bg-gray-900/30 rounded-xl border border-gray-800 mt-3")
                        section.append(element)
                        await drawOption(element)
                    }
                }
            }
            catch (e) {
                console.error("Could not add the Home settings option", e)
            }
            addingOption = false
        }

        // ------------------------------------------------------------------ wiring

        ctx.dom.onReady(() => {
            // Fires every time the home screen is mounted
            ctx.dom.observe(END_DIVIDER, () => {
                renderRow()
            })

            ctx.dom.observe('[role="dialog"] h4', async (headings) => {
                for (let i = 0; i < headings.length; i++) {
                    await addOption(headings[i])
                }
            })
        })

        // If the main tab changes mid-draw, the pending DOM requests never resolve
        ctx.dom.onMainTabReady(() => {
            rendering = false
            addingOption = false
        })

        // Refresh when returning to the home screen, e.g. after closing the player
        ctx.screen.onNavigate((e) => {
            if (e.pathname === "/") ctx.setTimeout(() => renderRow(), 500)
        })
    })
}
