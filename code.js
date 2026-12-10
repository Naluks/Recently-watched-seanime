/// <reference path="./plugin.d.ts" />
/// <reference path="./app.d.ts" />

function init() {
    $ui.register((ctx) => {
        // Runs inside Seanime's web page (injected as a script). Adds mouse drag-scrolling to the row
        // and drag-reordering to the Home settings entry. Must not use anything from the plugin scope.
        function rwClient() {
            if (window.__rwClient) return
            window.__rwClient = true

            var drag = null
            var moved = false
            var menuDrag = null

            function closest(el, selector) {
                return el && el.closest ? el.closest(selector) : null
            }

            function isHeader(row) {
                var kind = row.querySelector(".text-sm.text-gray-400")
                return !!kind && kind.textContent.trim() === "Header"
            }

            function rowsOf(list, me) {
                return Array.prototype.filter.call(list.children, function (c) {
                    return c !== me && String(c.className).indexOf("cursor-move") > -1
                })
            }

            // Puts the Home settings entry after the `data-slot` first non-header rows
            function place(me) {
                var list = me.parentElement
                if (!list || menuDrag) return
                var slot = parseInt(me.getAttribute("data-slot") || "0", 10)
                var rows = rowsOf(list, me)
                var count = 0
                var ref = null
                for (var i = 0; i < rows.length; i++) {
                    if (isHeader(rows[i])) continue
                    if (count === slot) {
                        ref = rows[i]
                        break
                    }
                    count++
                }
                if (ref) {
                    if (me.nextElementSibling !== ref) list.insertBefore(me, ref)
                } else if (list.lastElementChild !== me) {
                    list.appendChild(me)
                }
            }

            var scheduled = false
            new MutationObserver(function () {
                if (scheduled) return
                scheduled = true
                requestAnimationFrame(function () {
                    scheduled = false
                    var me = document.querySelector("[data-rw-menu]")
                    if (me) place(me)
                })
            }).observe(document.body, { childList: true, subtree: true })

            document.addEventListener("pointerdown", function (e) {
                if (e.button !== 0) return
                var btn = closest(e.target, "[data-rw-btn]")
                var track = closest(e.target, "[data-rw-track]")
                var menu = closest(e.target, "[data-rw-menu]")
                moved = false
                if (track && !btn && e.pointerType === "mouse") {
                    drag = { el: track, x: e.clientX, left: track.scrollLeft }
                } else if (menu && !btn) {
                    menuDrag = { el: menu, y: e.clientY }
                    menu.setPointerCapture(e.pointerId)
                }
            }, true)

            document.addEventListener("pointermove", function (e) {
                if (drag) {
                    var dx = e.clientX - drag.x
                    if (Math.abs(dx) > 5) {
                        moved = true
                        drag.el.style.cursor = "grabbing"
                    }
                    if (moved) drag.el.scrollLeft = drag.left - dx
                } else if (menuDrag) {
                    var dy = e.clientY - menuDrag.y
                    if (Math.abs(dy) > 4) {
                        moved = true
                        menuDrag.el.style.transform = "translateY(" + dy + "px)"
                        menuDrag.el.style.position = "relative"
                        menuDrag.el.style.zIndex = "50"
                        menuDrag.el.style.opacity = "0.85"
                    }
                }
            }, true)

            document.addEventListener("pointerup", function (e) {
                if (drag) {
                    drag.el.style.cursor = ""
                    drag = null
                }
                if (menuDrag) {
                    var me = menuDrag.el
                    menuDrag = null
                    me.style.transform = ""
                    me.style.position = ""
                    me.style.zIndex = ""
                    me.style.opacity = ""
                    if (moved) {
                        var slot = 0
                        var rows = rowsOf(me.parentElement, me)
                        for (var i = 0; i < rows.length; i++) {
                            var box = rows[i].getBoundingClientRect()
                            if (!isHeader(rows[i]) && box.top + box.height / 2 < e.clientY) slot++
                        }
                        me.setAttribute("data-slot", String(slot))
                        place(me)
                        var bridge = document.querySelector("[data-rw-bridge]")
                        if (bridge) {
                            bridge.setAttribute("data-slot", String(slot))
                            // The capture handler below swallows clicks while `moved` is set
                            moved = false
                            bridge.click()
                            moved = true
                        }
                    }
                }
            }, true)

            // A drag must not count as a click on the card underneath
            document.addEventListener("click", function (e) {
                if (moved) {
                    e.stopPropagation()
                    e.preventDefault()
                    moved = false
                }
            }, true)

            document.addEventListener("dragstart", function (e) {
                if (closest(e.target, "[data-rw-track]")) e.preventDefault()
            }, true)
        }

        const DEFAULTS = { title: "Recently watched", maxItems: 12, progressBar: true, episodeLine: true }
        const STATUSES = [
            { label: "Watching", value: "CURRENT" },
            { label: "Planning", value: "PLANNING" },
            { label: "Completed", value: "COMPLETED" },
            { label: "Rewatching", value: "REPEATING" },
            { label: "Paused", value: "PAUSED" },
            { label: "Dropped", value: "DROPPED" },
        ]

        // Elements are tagged with data attributes. Their ids must not be changed:
        // Seanime keeps tracking a created element by the id it generated.
        const ROW = "[data-rw-row]"
        const MENU = "[data-rw-menu]"
        const AVAILABLE = "[data-rw-available]"
        const BRIDGE = "[data-rw-bridge]"
        const END_DIVIDER = '[data-home-screen] [data-home-screen-item-divider="true"]'

        let enabled = $storage.get("enabled") === true
        let slot = Number($storage.get("slot")) || 0
        let config = Object.assign({}, DEFAULTS, $storage.get("config") || {})
        let removed = $storage.get("removed") || {} // mediaId -> time it was taken off the row

        const mediaCache = {}
        const entryCache = {}
        // Values just saved by the user, trusted for a few minutes until Seanime's own copy catches up
        const saved = {}
        function savedFor(id) {
            const value = saved[id]
            return value && Date.now() - value.at < 5 * 60 * 1000 ? value : null
        }
        let unlisten = []
        let currentRow = null

        // ------------------------------------------------------------------ data

        function saveConfig() {
            $storage.set("config", config)
        }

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
                season: media.season || "",
                year: media.seasonYear || (media.startDate && media.startDate.year) || "",
                episodes: media.episodes || 0,
                meanScore: media.meanScore || 0,
            }
        }

        function cacheCollection() {
            try {
                const collection = $anilist.getAnimeCollection(false)
                const lists = (collection && collection.MediaListCollection && collection.MediaListCollection.lists) || []
                Object.keys(entryCache).forEach((key) => delete entryCache[key])
                lists.forEach((list) => {
                    (list.entries || []).forEach((entry) => {
                        if (!entry.media) return
                        mediaCache[entry.media.id] = toCard(entry.media)
                        entryCache[entry.media.id] = entry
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
                .filter((item) => !(removed[item.mediaId] && removed[item.mediaId] >= item.watchedAt))
                .sort((a, b) => b.watchedAt - a.watchedAt)
                .slice(0, Number(config.maxItems) || DEFAULTS.maxItems)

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
                const card = mediaCache[id] || { title: "Anime " + id, cover: "", season: "", year: "", episodes: 0, meanScore: 0 }
                const entry = entryCache[id]
                items[i].card = card
                items[i].listed = !!entry
                items[i].score = entry && entry.score ? entry.score : 0
                items[i].progress = entry && entry.progress ? entry.progress : 0
                const fresh = savedFor(id)
                if (fresh) {
                    items[i].score = fresh.score
                    items[i].progress = fresh.progress
                }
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

        function capitalize(text) {
            text = String(text || "").toLowerCase()
            return text.charAt(0).toUpperCase() + text.slice(1)
        }

        const ICON = {
            edit: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
            trash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>',
            sliders: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg>',
            play: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
            history: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
        }

        // Same proportions as Seanime's own anime cards: 250px wide, 6:8 cover
        const CSS = "<style>"
            + "[data-rw-track]{display:flex;gap:1rem;overflow-x:auto;scrollbar-width:none;padding:0.5rem 0.5rem 0.75rem;user-select:none;-webkit-user-select:none}"
            + "[data-rw-track]::-webkit-scrollbar{display:none}"
            + "[data-rw-track] img{-webkit-user-drag:none;pointer-events:none}"
            + ".rw-card{flex:0 0 250px;position:relative}"
            + "@media (max-width:767px){.rw-card{flex-basis:200px}}"
            + ".rw-cover{position:relative;aspect-ratio:6/8;border-radius:var(--radius,0.5rem);overflow:hidden;background:#161616;cursor:pointer}"
            + ".rw-cover img{width:100%;height:100%;object-fit:cover;transition:transform .3s}"
            + ".rw-card:hover .rw-cover img{transform:scale(1.1)}"
            + ".rw-over{position:absolute;inset:0;opacity:0;transition:opacity .15s;pointer-events:none;"
            + "background:linear-gradient(to top,rgba(0,0,0,.92),rgba(0,0,0,.25) 55%,rgba(0,0,0,.45));display:flex;flex-direction:column;justify-content:flex-end}"
            + ".rw-card:hover .rw-over{opacity:1}"
            + ".rw-over *{pointer-events:auto}"
            + ".rw-play{align-self:center;margin-bottom:auto;margin-top:auto;display:flex;align-items:center;gap:.25rem;padding:.4rem .9rem;border-radius:.5rem;background:rgba(255,255,255,.14);font-weight:600;font-size:.875rem;color:#fff;pointer-events:none!important}"
            + ".rw-foot{display:flex;align-items:center;gap:.5rem;padding:.5rem}"
            + ".rw-btn{display:inline-flex;align-items:center;justify-content:center;width:2rem;height:2rem;border-radius:.5rem;background:rgba(255,255,255,.14);color:#fff;cursor:pointer}"
            + ".rw-btn:hover{background:rgba(255,255,255,.28)}"
            + ".rw-btn.rw-danger:hover{background:rgba(239,68,68,.55)}"
            + ".rw-mean{margin-left:auto;margin-right:auto;font-size:.8rem;font-weight:600;padding:.15rem .5rem;border-radius:9999px;background:rgba(0,0,0,.45);color:#6ee7b7}"
            + ".rw-badge{position:absolute;left:0;bottom:0;padding:.1rem .4rem;border-top-right-radius:.5rem;background:rgba(9,9,11,.6);font-weight:600;font-size:.85rem;color:#fff}"
            + ".rw-user{position:absolute;right:0;bottom:0;padding:.1rem .5rem;border-top-left-radius:.5rem;background:rgba(2,132,199,.85);font-weight:700;font-size:.85rem;color:#fff}"
            + ".rw-bar{position:absolute;left:0;right:0;top:0;height:4px;background:rgba(255,255,255,.2);z-index:2}"
            + ".rw-bar div{height:100%;background:rgb(var(--color-brand-400,129 140 248))}"
            + ".rw-card:hover .rw-badge,.rw-card:hover .rw-user{opacity:0}"
            + "</style>"

        function cardHTML(item) {
            const card = item.card
            const id = item.mediaId
            const image = card.cover ? '<img src="' + String(card.cover).replace(/"/g, "%22") + '" alt="" loading="lazy">' : ""
            const total = card.episodes ? "/" + card.episodes : ""
            const percent = card.episodes ? Math.min(100, Math.ceil((item.progress || 0) / card.episodes * 100)) : 0
            const bar = config.progressBar && card.episodes
                ? '<div class="rw-bar" id="rw-bar-' + id + '" style="' + (item.progress ? "" : "display:none") + '"><div id="rw-barin-' + id + '" style="width:' + percent + '%"></div></div>'
                : ""
            const season = (card.season || card.year) ? capitalize(card.season) + " " + card.year : ""
            const line = config.episodeLine ? "Episode " + item.episode + " · " + timeAgo(item.watchedAt) : season

            return '<div class="rw-card" title="' + esc(card.title) + '">'
                + '<div class="rw-cover">'
                + bar + image
                + '<div id="rw-open-' + id + '" style="position:absolute;inset:0;z-index:1"></div>'
                + '<div class="rw-badge" id="rw-badge-' + id + '">' + (item.progress || 0) + total + "</div>"
                + '<div class="rw-user" id="rw-user-' + id + '" style="' + (item.score ? "" : "display:none") + '">★ ' + (item.score ? item.score / 10 : 0) + "</div>"
                + '<div class="rw-over" style="z-index:3">'
                + '<div class="rw-play">' + ICON.play + (item.progress ? "Continue" : "Watch") + "</div>"
                + '<div class="rw-foot">'
                + '<div id="rw-edit-' + id + '" data-rw-btn class="rw-btn" title="Edit AniList entry">' + ICON.edit + "</div>"
                + (card.meanScore ? '<div class="rw-mean">♥ ' + card.meanScore / 10 + "</div>" : "")
                + '<div id="rw-del-' + id + '" data-rw-btn class="rw-btn rw-danger" style="margin-left:' + (card.meanScore ? "0" : "auto") + '" title="Remove from this row">' + ICON.trash + "</div>"
                + "</div></div>"
                + "</div>"
                + '<p class="text-pretty font-medium text-sm lg:text-[1rem] line-clamp-2" style="padding-top:0.5rem">' + esc(card.title) + "</p>"
                + '<p class="text-sm text-[--muted]">' + esc(line) + "</p>"
                + "</div>"
        }

        function rowHTML(items) {
            const heading = "<h2>" + esc(config.title || DEFAULTS.title) + '<span class="text-[--muted] font-medium ml-3">' + items.length + "</span></h2>"
            if (!items.length) {
                return CSS + heading + '<p class="text-[--muted]" style="margin-top:0.5rem">Nothing here yet. Turn on "Enable watch history" in Settings, then play an episode.</p>'
            }
            return CSS + heading + "<div data-rw-track>" + items.map(cardHTML).join("") + "</div>"
        }

        // ------------------------------------------------------------------ edit AniList entry

        const editing = ctx.state(null)
        const statusRef = ctx.fieldRef("CURRENT")
        const scoreRef = ctx.fieldRef("")
        const progressRef = ctx.fieldRef("")

        // Custom lists. Seanime's plugin API can read them but cannot change them, so they are changed
        // with a direct AniList request that uses the token Seanime already holds ("anilist-token" permission).
        const MAX_LISTS = 24
        const listRefs = []
        for (let i = 0; i < MAX_LISTS; i++) listRefs.push(ctx.fieldRef(false))
        const listNames = ctx.state([])
        const listSummary = ctx.state("None")
        const listLoading = ctx.state(false)
        let initialLists = []
        let loadId = 0

        function getToken() {
            try {
                return String($database.anilist.getToken() || "")
            }
            catch (e) {
                return ""
            }
        }

        function gql(query, variables) {
            const res = $anilist.customQuery({ query: query, variables: variables }, getToken())
            if (res && res.errors && res.errors.length) throw new Error(String(res.errors[0].message))
            return res && res.data ? res.data : res
        }

        function selectedLists() {
            return listNames.get().filter((n, i) => i < MAX_LISTS && !!listRefs[i].current)
        }

        function updateSummary() {
            const picked = selectedLists()
            listSummary.set(picked.length ? picked.join(", ") : "None")
        }

        ctx.registerEventHandler("rw-list-change", () => updateSummary())

        // Instant, from what Seanime already holds in memory: no request is made
        function readCached(mediaId) {
            const result = { found: false, status: "PLANNING", score: 0, progress: 0, lists: [], names: [] }
            const entry = entryCache[mediaId]
            if (entry) {
                result.found = true
                result.status = entry.status || "PLANNING"
                result.score = entry.score || 0
                result.progress = entry.progress || 0
            }
            const fresh = savedFor(mediaId)
            if (fresh) {
                result.found = true
                result.score = fresh.score
                result.progress = fresh.progress
            }
            try {
                const raw = $anilist.getRawAnimeCollection(false)
                const lists = (raw && raw.MediaListCollection && raw.MediaListCollection.lists) || []
                lists.forEach((list) => {
                    if (!list.isCustomList || !list.name) return
                    if (result.names.indexOf(list.name) < 0) result.names.push(list.name)
                    ;(list.entries || []).forEach((e) => {
                        if (e.media && Number(e.media.id) === Number(mediaId) && result.lists.indexOf(list.name) < 0) result.lists.push(list.name)
                    })
                })
            }
            catch (e) {
                console.warn("Could not read the custom lists", e)
            }
            return result
        }

        // Exact data straight from AniList, including empty custom lists
        function readRemote(mediaId) {
            const data = gql(
                "query($id:Int){Media(id:$id){mediaListEntry{status score(format:POINT_100) progress customLists(asArray:true)}} Viewer{mediaListOptions{animeList{customLists}}}}",
                { id: Number(mediaId) },
            )
            const entry = data.Media && data.Media.mediaListEntry
            const result = { found: !!entry, status: "PLANNING", score: 0, progress: 0, lists: [], names: [] }
            result.names = (((data.Viewer || {}).mediaListOptions || {}).animeList || {}).customLists || []
            if (entry) {
                result.status = entry.status || "PLANNING"
                result.score = entry.score || 0
                result.progress = entry.progress || 0
                const cl = entry.customLists || []
                result.lists = Array.isArray(cl)
                    ? cl.filter((c) => c && c.enabled).map((c) => c.name)
                    : Object.keys(cl).filter((k) => cl[k])
            }
            return result
        }

        // AniList can hand back empty or non-text names; a checkbox without a label crashes the window
        function cleanNames(list) {
            const out = []
            ;(list || []).forEach((n) => {
                const name = n === null || n === undefined ? "" : String(n).trim()
                if (name && out.indexOf(name) < 0) out.push(name)
            })
            return out
        }

        function applyInfo(info) {
            info.names = cleanNames(info.names)
            info.lists = cleanNames(info.lists)
            statusRef.setValue(info.status)
            scoreRef.setValue(info.score ? String(info.score / 10) : "")
            progressRef.setValue(String(info.progress || 0))
            initialLists = info.lists.slice()
            const names = info.names.slice(0, MAX_LISTS)
            listNames.set(names)
            for (let i = 0; i < MAX_LISTS; i++) listRefs[i].setValue(names[i] !== undefined && info.lists.indexOf(names[i]) > -1)
            listSummary.set(info.lists.length ? info.lists.join(", ") : "None")
        }

        // Seanime keeps one modal per plugin, so the edit form and the options share it
        const modal = ctx.newModal({ title: "Recently Watched" })
        const mode = ctx.state("edit")
        const editModal = modal
        const optionsModal = modal

        async function patchCard(id, progress, rawScore) {
            try {
                const media = mediaCache[id]
                const total = media && media.episodes ? media.episodes : 0
                const badge = await ctx.dom.queryOne("#rw-badge-" + id)
                if (badge) badge.setInnerHTML(progress + (total ? "/" + total : ""))
                const user = await ctx.dom.queryOne("#rw-user-" + id)
                if (user) {
                    user.setInnerHTML("★ " + (rawScore ? rawScore / 10 : 0))
                    user.setCssText(rawScore ? "" : "display:none")
                }
                const bar = await ctx.dom.queryOne("#rw-bar-" + id)
                const inner = await ctx.dom.queryOne("#rw-barin-" + id)
                if (bar && inner) {
                    bar.setCssText(progress ? "" : "display:none")
                    inner.setCssText("width:" + (total ? Math.min(100, Math.ceil(progress / total * 100)) : 0) + "%")
                }
            }
            catch (e) {
                console.warn("Could not update the card", e)
            }
        }

        ctx.registerEventHandler("rw-save", () => {
            const target = editing.get()
            if (!target) return
            const entry = entryCache[target.mediaId]
            const progress = Math.max(0, parseInt(progressRef.current, 10) || 0)
            const score = Math.max(0, Math.min(10, Number(String(scoreRef.current).replace(",", ".")) || 0))
            try {
                $anilist.updateEntry(
                    target.mediaId,
                    statusRef.current,
                    Math.round(score * 10),
                    progress,
                    entry && entry.startedAt && entry.startedAt.year ? entry.startedAt : undefined,
                    entry && entry.completedAt && entry.completedAt.year ? entry.completedAt : undefined,
                )
                let listError = ""
                if (listNames.get().length) {
                    const selected = selectedLists()
                    const changed = selected.length !== initialLists.length || selected.some((n) => initialLists.indexOf(n) < 0)
                    if (changed) {
                        try {
                            gql("mutation($mediaId:Int,$customLists:[String]){SaveMediaListEntry(mediaId:$mediaId,customLists:$customLists){id}}",
                                { mediaId: Number(target.mediaId), customLists: selected })
                        }
                        catch (e) {
                            listError = String(e)
                        }
                    }
                }
                if (listError) ctx.toast.error("Saved, but the custom lists failed: " + listError)
                else ctx.toast.success("AniList updated")
                editModal.close()

                // Update only the changed card in place, so the row never redraws or flashes
                const rawScore = Math.round(score * 10)
                saved[target.mediaId] = { progress: progress, score: rawScore, at: Date.now() }
                patchCard(target.mediaId, progress, rawScore)

                // Let Seanime refresh its own lists a moment later, without touching the row
                ctx.setTimeout(() => {
                    try {
                        $anilist.refreshAnimeCollection()
                    }
                    catch (e) {
                        console.warn("Could not refresh the collection", e)
                    }
                }, 200)
            }
            catch (e) {
                ctx.toast.error("Could not update AniList: " + e)
            }
        })

        modal.render(() => {
            if (mode.get() === "edit") {
                const target = editing.get()
                return modal.stack([
                    modal.text("Edit AniList entry"),
                    modal.text(String(target && target.title ? target.title : "Anime")),
                    modal.select("Status", { fieldRef: statusRef, options: STATUSES }),
                    modal.flex([
                        modal.input("Score (0-10)", { fieldRef: scoreRef }),
                        modal.input("Progress", { fieldRef: progressRef }),
                    ], { gap: 2 }),
                ].concat(
                    listNames.get().length ? [
                        modal.text("Add to custom lists", { style: { fontSize: "0.875rem", fontWeight: "500" } }),
                        modal.dropdownMenu({
                            trigger: modal.button(listSummary.get(), {
                                intent: "gray-outline",
                                style: { width: "min(28rem, 80vw)", justifyContent: "flex-start", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
                            }),
                            items: listNames.get().map((name, i) => modal.div([
                                modal.checkbox(name, { fieldRef: listRefs[i], onChange: "rw-list-change" }),
                            ], { style: { padding: "0.4rem 0.75rem" } })),
                        }),
                    ] : listLoading.get() ? [
                        modal.text("Add to custom lists", { style: { fontSize: "0.875rem", fontWeight: "500" } }),
                        modal.button("Loading your lists...", { intent: "gray-outline", disabled: true, style: { width: "min(28rem, 80vw)", justifyContent: "flex-start" } }),
                    ] : [],
                    [modal.button("Save", { onClick: "rw-save", intent: "primary" })],
                ))
            }
            return modal.stack([
                modal.text("Configure Recently Watched"),
                modal.input("Title", { fieldRef: titleRef }),
                modal.select("Number of anime", {
                    fieldRef: maxRef,
                    options: ["6", "8", "12", "16", "20", "30"].map((n) => ({ label: n, value: n })),
                }),
                modal.switch("Show progress bar", { fieldRef: barRef, side: "right" }),
                modal.switch("Show episode and time under the title", { fieldRef: lineRef, side: "right" }),
                modal.button("Reset removed anime", { onClick: "rw-reset", intent: "gray-subtle" }),
                modal.button("Save", { onClick: "rw-options-save", intent: "primary" }),
            ])
        })

        function openEdit(item) {
            mode.set("edit")
            editing.set({ mediaId: item.mediaId, title: item.card.title })
            const cached = readCached(item.mediaId)
            applyInfo(cached)
            const hasToken = !!getToken()
            // Keeps the place of the custom lists reserved, so nothing jumps when they arrive
            listLoading.set(hasToken && cached.names.length === 0)
            editModal.open()
            if (!hasToken) return

            // Then the exact data from AniList, a moment later so the window is never kept waiting
            const id = ++loadId
            ctx.setTimeout(() => {
                if (id !== loadId) return
                try {
                    const info = readRemote(item.mediaId)
                    if (id === loadId) applyInfo(info)
                }
                catch (e) {
                    console.warn("Could not read the entry from AniList", e)
                }
                if (id === loadId) {
                    listLoading.set(false)
                    modal.update()
                }
            }, 30)
        }

        // ------------------------------------------------------------------ options

        const titleRef = ctx.fieldRef(DEFAULTS.title)
        const maxRef = ctx.fieldRef("12")
        const barRef = ctx.fieldRef(true)
        const lineRef = ctx.fieldRef(true)
        
        ctx.registerEventHandler("rw-options-save", () => {
            config = {
                title: String(titleRef.current || "").trim() || DEFAULTS.title,
                maxItems: Number(maxRef.current) || DEFAULTS.maxItems,
                progressBar: !!barRef.current,
                episodeLine: !!lineRef.current,
            }
            saveConfig()
            optionsModal.close()
            ctx.toast.success("Home layout updated")
            renderRow()
        })

        ctx.registerEventHandler("rw-reset", () => {
            removed = {}
            $storage.set("removed", removed)
            ctx.toast.info("Removed anime are back")
            renderRow()
        })

        function openOptions() {
            mode.set("options")
            titleRef.setValue(config.title)
            maxRef.setValue(String(config.maxItems))
            barRef.setValue(!!config.progressBar)
            lineRef.setValue(!!config.episodeLine)
            optionsModal.open()
        }

        // ------------------------------------------------------------------ home row

        let rendering = false
        let renderAgain = false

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
            const sections = children.filter((child) => {
                const attributes = child.attributes || {}
                return attributes["data-home-screen-item-divider"] === undefined && attributes["data-rw-row"] === undefined
            })

            const element = await ctx.dom.createElement("div")
            element.setAttribute("data-rw-row", "")
            element.setCssText("position:relative;z-index:5;padding:0 1rem;margin:" + (slot === 0 ? "0 0 2rem" : "2rem 0 0"))
            element.setInnerHTML(rowHTML(items))
            if (slot < sections.length) sections[slot].before(element)
            else end.before(element)
            currentRow = element

            items.forEach((item) => {
                const open = ctx.dom.asElement("rw-open-" + item.mediaId)
                unlisten.push(open.addEventListener("click", () => {
                    ctx.screen.navigateTo("/entry", { id: String(item.mediaId) })
                }))
                unlisten.push(ctx.dom.asElement("rw-edit-" + item.mediaId).addEventListener("click", () => openEdit(item)))
                unlisten.push(ctx.dom.asElement("rw-del-" + item.mediaId).addEventListener("click", () => {
                    removed[item.mediaId] = Date.now()
                    $storage.set("removed", removed)
                    renderRow()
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

        // ------------------------------------------------------------------ Home settings

        const MENU_CLASS = "flex items-center gap-3 p-3 bg-gray-800/50 rounded-xl border border-gray-700 hover:border-gray-600 transition-colors cursor-move"
        const AVAILABLE_CLASS = "flex items-center gap-3 p-3 bg-gray-900/30 rounded-xl border border-gray-800 hover:border-gray-700 transition-colors group"
        const BUTTON_STYLE = "display:inline-flex;align-items:center;justify-content:center;width:2rem;height:2rem;border-radius:0.5rem;background:rgba(255,255,255,0.06);color:#d4d4d8;cursor:pointer"

        function menuHTML() {
            return '<div class="p-2 bg-gray-700/50 rounded-lg"><span class="text-gray-300" style="display:block;width:20px;height:20px">' + ICON.history + "</span></div>"
                + '<div class="flex-1">'
                + '<div class="font-medium text-white">Recently Watched</div>'
                + '<p class="text-xs text-[--muted] line-clamp-1">Display a carousel of the anime you played most recently.</p>'
                + '<div class="text-sm text-gray-400">Row</div>'
                + "</div>"
                + '<div class="flex items-center gap-1">'
                + '<div id="rw-gear" data-rw-btn style="' + BUTTON_STYLE + '" title="Options">' + ICON.sliders + "</div>"
                + '<div id="rw-trash" data-rw-btn style="' + BUTTON_STYLE + '" title="Remove">' + ICON.trash + "</div>"
                + "</div>"
        }

        function availableHTML() {
            return '<div class="p-2 bg-gray-800/50 rounded-lg group-hover:bg-gray-700/50 transition-colors"><span class="text-gray-400" style="display:block;width:20px;height:20px">' + ICON.history + "</span></div>"
                + '<div class="flex-1">'
                + '<div class="font-medium text-white">Recently Watched</div>'
                + '<p class="text-xs text-[--muted]">Display a carousel of the anime you played most recently.</p>'
                + '<div class="text-sm text-gray-400">Row</div>'
                + "</div>"
                + '<div id="rw-add" data-rw-btn style="display:inline-flex;align-items:center;gap:0.25rem;padding:0.35rem 0.75rem;border-radius:0.5rem;font-size:0.875rem;font-weight:500;background:rgba(97,82,223,0.2);color:#c7c2ff;cursor:pointer">+ Add</div>'
        }

        let menuUnlisten = []
        let syncing = false

        async function syncMenu() {
            if (syncing) return
            syncing = true
            try {
                const headings = await ctx.dom.query('[role="dialog"] h4')
                let layout = null
                let available = null
                for (let i = 0; i < headings.length; i++) {
                    const text = (await headings[i].getText()).trim()
                    if (text === "Home Layout") layout = headings[i]
                    if (text === "Available Items") available = headings[i]
                }
                if (!layout || !available) return

                menuUnlisten.forEach((stop) => stop())
                menuUnlisten = []
                const old = await ctx.dom.query(MENU + "," + AVAILABLE)
                old.forEach((element) => element.remove())

                if (enabled) {
                    const section = await (await layout.getParent()).getParent()
                    const list = await section.queryOne(".space-y-2")
                    if (!list) return
                    const element = await ctx.dom.createElement("div")
                    element.setAttribute("data-rw-menu", "")
                    element.setAttribute("data-slot", String(slot))
                    element.setAttribute("class", MENU_CLASS)
                    element.setInnerHTML(menuHTML())
                    list.append(element)
                    menuUnlisten.push(ctx.dom.asElement("rw-gear").addEventListener("click", openOptions))
                    menuUnlisten.push(ctx.dom.asElement("rw-trash").addEventListener("click", () => setEnabled(false)))
                } else {
                    const section = await (await available.getParent()).getParent()
                    const grid = (await section.queryOne(".grid")) || section
                    const element = await ctx.dom.createElement("div")
                    element.setAttribute("data-rw-available", "")
                    element.setAttribute("class", AVAILABLE_CLASS)
                    element.setInnerHTML(availableHTML())
                    grid.append(element)
                    menuUnlisten.push(ctx.dom.asElement("rw-add").addEventListener("click", () => setEnabled(true)))
                }
            }
            catch (e) {
                console.error("Could not update the Home settings", e)
            }
            syncing = false
        }

        async function setEnabled(value) {
            enabled = value
            $storage.set("enabled", enabled)
            await syncMenu()
            await renderRow()
        }

        // ------------------------------------------------------------------ wiring

        async function setup() {
            if (await ctx.dom.queryOne(BRIDGE)) return
            // The injected script reports a drag in the Home settings by clicking this element
            const bridge = await ctx.dom.createElement("div")
            bridge.setAttribute("data-rw-bridge", "")
            bridge.setCssText("display:none")
            ctx.dom.asElement(bridge.id).addEventListener("click", async () => {
                const value = await (await ctx.dom.queryOne(BRIDGE)).getDataAttribute("slot")
                slot = Math.max(0, parseInt(value, 10) || 0)
                $storage.set("slot", slot)
                renderRow()
            })

            const script = await ctx.dom.createElement("script")
            script.setProperty("text", "(" + String(rwClient) + ")()")
        }

        ctx.dom.onReady(async () => {
            await setup()

            // Fires every time the home screen is mounted
            ctx.dom.observe(END_DIVIDER, () => {
                renderRow()
            })
            ctx.dom.observe('[role="dialog"] h4', () => {
                syncMenu()
            })
        })

        // If the main tab changes mid-draw, the pending DOM requests never resolve
        ctx.dom.onMainTabReady(() => {
            rendering = false
            syncing = false
            setup()
        })

        // Refresh when returning to the home screen, e.g. after closing the player
        ctx.screen.onNavigate((e) => {
            if (e.pathname === "/") ctx.setTimeout(() => renderRow(), 500)
        })
    })
}
