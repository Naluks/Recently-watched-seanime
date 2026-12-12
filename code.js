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
        function rwMenuClient() {
            var VERSION = "4.0.0"
            if (window.__rwMenuClient === VERSION) return
            if (typeof window.__rwMenuDispose === "function") {
                try {
                    window.__rwMenuDispose()
                } catch (e) {
                    // nothing to stop
                }
            }
            Array.prototype.forEach.call(document.querySelectorAll("[data-rw-menu-style]"), function (el) { el.remove() })
            window.__rwMenuClient = VERSION

            var CSS =
                ".rwm-lists{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}" +
                ".rwm-lists-btn{height:2.25rem;padding:0 .8rem;border-radius:.5rem;border:1px solid rgba(255,255,255,.14);" +
                "background:rgba(255,255,255,.06);color:#e4e4e7;font-size:.8rem;cursor:pointer;white-space:nowrap}" +
                ".rwm-lists-btn:hover{background:rgba(255,255,255,.12)}" +
                ".rwm-lists-pop{position:absolute;bottom:calc(100% + .4rem);left:50%;transform:translateX(-50%);min-width:12rem;max-width:20rem;" +
                "max-height:13rem;overflow:auto;background:#0c0c0f;border:1px solid rgba(255,255,255,.14);border-radius:.6rem;padding:.3rem;" +
                "z-index:100;box-shadow:0 8px 24px rgba(0,0,0,.6)}" +
                ".rwm-lists-pop[hidden]{display:none}" +
                ".rwm-lists-row{display:flex;align-items:center;gap:.5rem;padding:.4rem .5rem;border-radius:.4rem;cursor:pointer;font-size:.85rem;color:#e4e4e7}" +
                ".rwm-lists-row:hover{background:rgba(255,255,255,.08)}" +
                ".rwm-m .rwm-lists-row input{width:1rem;height:1rem;padding:0;border:0;background:transparent;accent-color:#6152df;cursor:pointer;-webkit-appearance:checkbox;appearance:auto}" +
                ".rwm-m-back{position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:1rem}" +
                ".rwm-m{position:relative;width:min(44rem,100%);box-sizing:border-box;background:#0b0b0e;border:1px solid rgba(255,255,255,.1);border-radius:1rem;" +
                "padding:1.5rem;box-shadow:0 20px 60px rgba(0,0,0,.7);color:#e4e4e7;max-height:96vh;overflow:visible}" +
                ".rwm-m-title{font-size:1.25rem;font-weight:600;color:#d4d4d8;margin:0 2.5rem 1.1rem 0;line-height:1.3}" +
                ".rwm-m-x{position:absolute;top:1rem;right:1rem;width:2rem;height:2rem;border:0;border-radius:.5rem;background:transparent;color:#a1a1aa;cursor:pointer;font-size:1.3rem;line-height:1}" +
                ".rwm-m-x:hover{background:rgba(255,255,255,.08);color:#fff}" +
                ".rwm-m-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}" +
                "@media (max-width:560px){.rwm-m-grid{grid-template-columns:minmax(0,1fr)}}" +
                ".rwm-m-field label{display:block;font-weight:600;font-size:.85rem;margin-bottom:.35rem;color:#e4e4e7}" +
                ".rwm-m input,.rwm-m select{width:100%;height:2.6rem;box-sizing:border-box;background:#101013;color:#e4e4e7;" +
                "border:1px solid rgba(255,255,255,.14);border-radius:.55rem;padding:0 .75rem;font-size:.9rem;color-scheme:dark;outline:none}" +
                ".rwm-m input:focus,.rwm-m select:focus{border-color:#6152df}" +
                ".rwm-m-foot{position:relative;display:flex;justify-content:space-between;align-items:center;margin-top:1.25rem;min-height:2.5rem}" +
                ".rwm-m-del{width:2.4rem;height:2.4rem;border-radius:9999px;border:0;background:rgba(255,255,255,.08);color:#f87171;cursor:pointer;font-size:.8rem;font-weight:700;padding:0}" +
                ".rwm-m-del.rwm-sure{width:auto;padding:0 .9rem;background:#7f1d1d;color:#fff}" +
                ".rwm-m-save{height:2.4rem;padding:0 1.2rem;border-radius:.55rem;border:0;background:#4f3fb9;color:#fff;font-weight:600;cursor:pointer;font-size:.9rem}" +
                ".rwm-m-save:hover{background:#5b4ac9}" +
                ".rwm-m-save[disabled]{opacity:.55;cursor:default}" +
                ".rwm-m-err{color:#f87171;font-size:.8rem;margin-top:.6rem;min-height:1rem}"

            var style = document.createElement("style")
            style.setAttribute("data-rw-menu-style", "")
            style.textContent = CSS
            document.head.appendChild(style)

            var requestCounter = 0

            // Every message gets its own number, so the plugin can ignore a message it already handled
            function ask(act, id, payload, done) {
                var bridge = document.querySelector("[data-rw-menu-bridge]")
                if (!bridge) {
                    done(null)
                    return
                }
                var rid = Date.now() + "-" + (++requestCounter)
                bridge.setAttribute("data-act", act)
                bridge.setAttribute("data-mid", String(id))
                bridge.setAttribute("data-payload", JSON.stringify(payload || {}))
                bridge.setAttribute("data-rid", rid)
                bridge.setAttribute("data-seq", rid)
                bridge.click()
                var waited = 0
                var poll = setInterval(function () {
                    waited += 120
                    var b = document.querySelector("[data-rw-menu-bridge]")
                    if (b && b.getAttribute("data-rrid") === rid) {
                        clearInterval(poll)
                        var res = null
                        try {
                            res = JSON.parse(b.getAttribute("data-res") || "null")
                        } catch (e) {
                            res = null
                        }
                        done(res)
                    } else if (waited > 20000) {
                        clearInterval(poll)
                        done(null)
                    }
                }, 120)
            }

            // ---------------------------------------------------------------- the menu


            var STATUS_LIST = [
                ["CURRENT", "Watching"],
                ["PLANNING", "Planning"],
                ["PAUSED", "Paused"],
                ["COMPLETED", "Completed"],
                ["DROPPED", "Dropped"],
                ["REPEATING", "Repeating"],
            ]

            function closeMenu() {
                var open = document.querySelector(".rwm-m-back")
                if (open) open.remove()
                document.removeEventListener("keydown", onKey, true)
            }

            function onKey(e) {
                if (e.key === "Escape") {
                    e.stopPropagation()
                    closeMenu()
                }
            }

            function openMenu(info) {
                closeMenu()
                var id = info.id
                var list = info.status && info.status !== "NONE"
                    ? { status: info.status, score: info.score, progress: info.progress }
                    : null
                var title = info.title || "Anime"

                var back = document.createElement("div")
                back.className = "rwm-m-back"
                var statusOptions = STATUS_LIST.map(function (s) {
                    return '<option value="' + s[0] + '">' + s[1] + "</option>"
                }).join("")
                back.innerHTML =
                    '<div class="rwm-m" role="dialog" aria-label="AniList">' +
                    '<button type="button" class="rwm-m-x" title="Close">&times;</button>' +
                    '<div class="rwm-m-title"></div>' +
                    '<div class="rwm-m-grid">' +
                    '<div class="rwm-m-field"><label>Status</label><select data-f="status">' + statusOptions + "</select></div>" +
                    '<div class="rwm-m-field"><label>Score</label><input data-f="score" type="number" min="0" max="10" step="0.1"></div>' +
                    '<div class="rwm-m-field"><label>Progress</label><input data-f="progress" type="number" min="0" step="1"></div>' +
                    '<div class="rwm-m-field"><label>Start date</label><input data-f="started" type="date"></div>' +
                    '<div class="rwm-m-field"><label>Completion date</label><input data-f="completed" type="date"></div>' +
                    '<div class="rwm-m-field"><label>Total rewatches</label><input data-f="repeat" type="number" min="0" step="1"></div>' +
                    "</div>" +
                    '<div class="rwm-m-foot">' +
                    '<button type="button" class="rwm-m-del" title="Remove from my list" style="visibility:hidden">&#128465;</button>' +
                    '<div class="rwm-lists" style="display:none"><button type="button" class="rwm-lists-btn">Custom lists</button><div class="rwm-lists-pop" hidden></div></div>' +
                    '<button type="button" class="rwm-m-save" disabled>Save</button>' +
                    "</div>" +
                    '<div class="rwm-m-err"></div>' +
                    "</div>"
                document.body.appendChild(back)

                var panel = back.querySelector(".rwm-m")
                var field = function (name) { return panel.querySelector('[data-f="' + name + '"]') }
                panel.querySelector(".rwm-m-title").textContent = title
                field("status").value = list && list.status ? String(list.status) : "PLANNING"
                field("score").value = list && list.score > 0 ? String(Math.round(list.score) / 10) : ""
                field("progress").value = list && list.progress ? String(list.progress) : "0"
                field("repeat").value = "0"

                var saveBtn = panel.querySelector(".rwm-m-save")
                var delBtn = panel.querySelector(".rwm-m-del")
                var err = panel.querySelector(".rwm-m-err")
                var box = panel.querySelector(".rwm-lists")
                var listBtn = panel.querySelector(".rwm-lists-btn")
                var pop = panel.querySelector(".rwm-lists-pop")
                var names = []
                var selected = {}
                var entryId = 0
                var loaded = false

                function label() {
                    var n = names.filter(function (name) { return selected[name] }).length
                    listBtn.textContent = n ? "Custom lists (" + n + ")" : "Custom lists"
                }

                function fillLists() {
                    pop.innerHTML = ""
                    names.forEach(function (name) {
                        var row = document.createElement("label")
                        row.className = "rwm-lists-row"
                        var input = document.createElement("input")
                        input.type = "checkbox"
                        input.checked = !!selected[name]
                        input.addEventListener("change", function () {
                            selected[name] = input.checked
                            label()
                        })
                        var text = document.createElement("span")
                        text.textContent = name
                        row.appendChild(input)
                        row.appendChild(text)
                        pop.appendChild(row)
                    })
                    label()
                }

                listBtn.addEventListener("click", function (e) {
                    e.stopPropagation()
                    pop.hidden = !pop.hidden
                })
                panel.addEventListener("click", function (e) {
                    if (!box.contains(e.target)) pop.hidden = true
                })
                back.addEventListener("mousedown", function (e) {
                    if (e.target === back) closeMenu()
                })
                panel.querySelector(".rwm-m-x").addEventListener("click", closeMenu)
                panel.addEventListener("keydown", function (e) {
                    if (e.key !== "Escape") e.stopPropagation()
                })
                document.addEventListener("keydown", onKey, true)

                // The exact entry and the custom lists come from AniList, through the plugin
                ask("load", id, {}, function (res) {
                    if (!document.body.contains(back)) return
                    if (res && res.ok) {
                        loaded = true
                        entryId = res.entryId || 0
                        names = res.names || []
                        ;(res.lists || []).forEach(function (name) { selected[name] = true })
                        if (res.found) {
                            field("status").value = res.status || field("status").value
                            field("score").value = res.score ? String(res.score / 10) : ""
                            field("progress").value = String(res.progress || 0)
                            field("started").value = res.started || ""
                            field("completed").value = res.completed || ""
                            field("repeat").value = String(res.repeat || 0)
                        }
                        if (names.length) {
                            fillLists()
                            box.style.display = ""
                        }
                        if (res.found) delBtn.style.visibility = "visible"
                    }
                    saveBtn.disabled = false
                })
                // Do not wait forever when the plugin cannot answer
                setTimeout(function () { saveBtn.disabled = false }, 4000)

                function failed(message) {
                    err.textContent = message || "Something went wrong."
                    saveBtn.disabled = false
                    saveBtn.textContent = "Save"
                }

                saveBtn.addEventListener("click", function () {
                    err.textContent = ""
                    var score = Math.max(0, Math.min(10, Number(String(field("score").value).replace(",", ".")) || 0))
                    var progress = Math.max(0, parseInt(field("progress").value, 10) || 0)
                    var repeat = Math.max(0, parseInt(field("repeat").value, 10) || 0)
                    var payload = {
                        loaded: loaded,
                        status: field("status").value || "PLANNING",
                        score: Math.round(score * 10),
                        progress: progress,
                        repeat: repeat,
                        started: field("started").value || "",
                        completed: field("completed").value || "",
                        lists: names.filter(function (name) { return selected[name] }),
                        hasLists: names.length > 0,
                    }
                    saveBtn.disabled = true
                    saveBtn.textContent = "Saving..."
                    ask("save", id, payload, function (res) {
                        if (!res || !res.ok) {
                            failed(res && res.error ? res.error : "Could not save. Is the plugin running?")
                            return
                        }
                        closeMenu()
                    })
                })

                var sureTimer = null
                delBtn.addEventListener("click", function () {
                    if (!delBtn.classList.contains("rwm-sure")) {
                        delBtn.classList.add("rwm-sure")
                        delBtn.textContent = "Remove? Click again"
                        sureTimer = setTimeout(function () {
                            delBtn.classList.remove("rwm-sure")
                            delBtn.innerHTML = "&#128465;"
                        }, 3000)
                        return
                    }
                    clearTimeout(sureTimer)
                    delBtn.disabled = true
                    ask("delete", id, { entryId: entryId }, function (res) {
                        if (!res || !res.ok) {
                            delBtn.disabled = false
                            failed(res && res.error ? res.error : "Could not remove it.")
                            return
                        }
                        closeMenu()
                    })
                })
            }


            function onClick(e) {
                var target = e.target && e.target.closest ? e.target.closest("[data-rw-edit],[data-rw-link]") : null
                if (!target) return
                e.preventDefault()
                e.stopPropagation()
                if (target.hasAttribute("data-rw-link")) {
                    window.open("https://anilist.co/anime/" + target.getAttribute("data-id"), "_blank")
                    return
                }
                openMenu({
                    id: target.getAttribute("data-id"),
                    status: target.getAttribute("data-st") || "NONE",
                    progress: parseInt(target.getAttribute("data-pr"), 10) || 0,
                    score: parseInt(target.getAttribute("data-sc"), 10) || 0,
                    title: target.getAttribute("data-ti") || "",
                })
            }
            document.addEventListener("click", onClick, true)

            window.__rwMenuDispose = function () {
                document.removeEventListener("click", onClick, true)
                closeMenu()
                style.remove()
                window.__rwMenuClient = null
            }
        }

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
                meanScore: media.averageScore || media.meanScore || 0,
                romaji: String(title.romaji || ""),
                english: String(title.english || ""),
                format: String(media.format || ""),
                status: String(media.status || ""),
                next: media.nextAiringEpisode && media.nextAiringEpisode.airingAt
                    ? { episode: media.nextAiringEpisode.episode, airingAt: media.nextAiringEpisode.airingAt }
                    : null,
                start: media.startDate ? { year: media.startDate.year || 0, month: media.startDate.month || 0, day: media.startDate.day || 0 } : null,
            }
        }

        const lookupFailed = {} // mediaId -> when its details last failed to load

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
                // A failed lookup is not repeated for 10 minutes, so a rate limited AniList is not asked again at every redraw
                if (!mediaCache[id] && !(lookupFailed[id] && Date.now() - lookupFailed[id] < 10 * 60 * 1000)) {
                    // Streamed without being on any list
                    try {
                        const entry = await ctx.anime.getAnimeEntry(id)
                        if (entry && entry.media) mediaCache[id] = toCard(entry.media)
                        else lookupFailed[id] = Date.now()
                    }
                    catch (e) {
                        lookupFailed[id] = Date.now()
                        console.warn("No details for anime " + id)
                    }
                }
                const card = mediaCache[id] || { title: "Anime " + id, cover: "", season: "", year: "", episodes: 0, meanScore: 0 }
                const entry = entryCache[id]
                items[i].card = card
                items[i].listed = !!entry
                items[i].status = entry && entry.status ? String(entry.status) : ""
                items[i].score = entry && Number(entry.score) ? Number(entry.score) : 0
                items[i].progress = entry && Number(entry.progress) ? Number(entry.progress) : 0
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
            plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
            link: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
            star: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="m12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8Z"/></svg>',
            heart: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2 0 3.5 1 5.4 3 1.9-2 3.4-3 5.4-3 3.6 0 5.700 3.700 4.200 7.200C19.500 16.400 12 21 12 21Z"/></svg>',
            radio: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4"/><path d="M19.1 4.9a10 10 0 0 1 0 14.2"/><path d="M4.9 19.1a10 10 0 0 1 0-14.2"/></svg>',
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
            + ".rw-over{position:absolute;top:0;left:0;right:0;bottom:0;opacity:0;transition:opacity .15s;pointer-events:none;box-sizing:border-box;padding:.5rem;"
            + "background:linear-gradient(to top,rgba(0,0,0,.95),rgba(0,0,0,.6) 60%,rgba(0,0,0,.72));display:flex;flex-direction:column;justify-content:space-between}"
            + ".rw-card:hover .rw-over{opacity:1}"
            + ".rw-top{display:flex;justify-content:space-between;align-items:flex-start;gap:.4rem;min-height:1.5rem}"
            + ".rw-pill{display:inline-flex;align-items:center;gap:.25rem;font-size:.78rem;font-weight:700;line-height:1;padding:.3rem .5rem;border-radius:.5rem;"
            + "background:rgba(0,0,0,.6);color:#fff;border:1px solid rgba(255,255,255,.12)}"
            + ".rw-rate{color:#fcd34d}"
            + ".rw-status{position:absolute;left:50%;top:.5rem;transform:translateX(-50%);width:1.7rem;height:1.7rem;pointer-events:auto;cursor:default;border-radius:9999px;"
            + "display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.5)}"
            + ".rw-status::after{content:attr(data-tip);position:absolute;top:2.1rem;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:.72rem;font-weight:600;"
            + "padding:.25rem .5rem;border-radius:.4rem;background:rgba(9,9,11,.95);color:#fff;border:1px solid rgba(255,255,255,.12);opacity:0;pointer-events:none;transition:opacity .12s}"
            + ".rw-status:hover::after{opacity:1}"
            + ".rw-status.rw-rel{background:#6152df}.rw-status.rw-nyr{background:#52525b}"
            + ".rw-bottom{display:flex;flex-direction:column;gap:.2rem;min-width:0}"
            + ".rw-jp{font-size:1.05rem;font-weight:800;line-height:1.2;color:#fff;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;word-break:break-word}"
            + ".rw-en{font-size:.76rem;line-height:1.25;color:rgba(255,255,255,.75);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}"
            + ".rw-meta{font-size:.75rem;color:rgba(255,255,255,.62)}"
            + ".rw-next{font-size:.75rem;font-weight:600;color:#a5b4fc}"
            + ".rw-foot{display:flex;align-items:flex-end;gap:.5rem;margin-top:.3rem}"
            + ".rw-stack{display:flex;flex-direction:column;gap:.35rem;margin-left:auto}"
            + ".rw-btn{pointer-events:auto;display:inline-flex;align-items:center;justify-content:center;flex:none;width:2rem;height:2rem;border-radius:.5rem;background:rgba(255,255,255,.16);color:#fff;cursor:pointer}"
            + ".rw-btn:hover{background:rgba(255,255,255,.3)}"
            + ".rw-btn.rw-danger:hover{background:rgba(239,68,68,.55)}"
            + ".rw-mean{align-self:center;margin:0 auto;display:inline-flex;align-items:center;gap:.25rem;font-size:.8rem;font-weight:600;padding:.15rem .5rem;border-radius:9999px;background:rgba(0,0,0,.45);color:#6ee7b7}"
            + ".rw-badge{position:absolute;left:0;bottom:0;padding:.1rem .4rem;border-top-right-radius:.5rem;background:rgba(9,9,11,.6);font-weight:600;font-size:.85rem;color:#fff}"
            + ".rw-user{position:absolute;right:0;bottom:0;padding:.1rem .5rem;border-top-left-radius:.5rem;background:rgba(2,132,199,.85);font-weight:700;font-size:.85rem;color:#fff}"
            + ".rw-bar{position:absolute;left:0;right:0;top:0;height:4px;background:rgba(255,255,255,.2);z-index:2}"
            + ".rw-bar div{height:100%;background:rgb(var(--color-brand-400,129 140 248))}"
            + ".rw-card:hover .rw-badge,.rw-card:hover .rw-user{opacity:0}"
            + ".rw-hide{display:none!important}"
            + "</style>"

        const FORMATS = { TV: "TV Show", TV_SHORT: "TV Short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music" }
        const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

        // "Episode 11 in 3 days"
        function nextText(card) {
            const next = card.next
            if (next) {
                const seconds = next.airingAt - Date.now() / 1000
                let when
                if (seconds < 60) when = "soon"
                else if (seconds < 3600) when = "in " + Math.floor(seconds / 60) + " min"
                else if (seconds < 86400) {
                    const hours = Math.floor(seconds / 3600)
                    when = "in " + hours + (hours === 1 ? " hour" : " hours")
                }
                else {
                    const days = Math.floor(seconds / 86400)
                    when = "in " + days + (days === 1 ? " day" : " days")
                }
                return "Episode " + next.episode + " " + when
            }
            const start = card.start
            if (card.status === "NOT_YET_RELEASED" && start && start.year) {
                const parts = []
                if (start.month) parts.push(MONTHS[start.month - 1])
                if (start.month && start.day) parts.push(start.day + ",")
                parts.push(String(start.year))
                return "Starts " + parts.join(" ")
            }
            return ""
        }

        function cardHTML(item) {
            const card = item.card
            const id = item.mediaId
            const image = card.cover ? '<img src="' + String(card.cover).replace(/"/g, "%22") + '" alt="" loading="lazy">' : ""
            const total = card.episodes ? "/" + card.episodes : ""
            const percent = card.episodes ? Math.min(100, Math.ceil((item.progress || 0) / card.episodes * 100)) : 0
            const bar = config.progressBar && card.episodes
                ? '<div class="rw-bar' + (item.progress ? "" : " rw-hide") + '" id="rw-bar-' + id + '"><div id="rw-barin-' + id + '" style="width:' + percent + '%"></div></div>'
                : ""
            const season = (card.season || card.year) ? (capitalize(card.season) + " " + card.year).trim() : ""
            const line = config.episodeLine ? "Episode " + item.episode + " · " + timeAgo(item.watchedAt) : season

            const jp = card.romaji || card.title
            const en = card.english && card.english !== jp ? card.english : ""
            const meta = []
            if (season) meta.push(season)
            if (card.format) meta.push(FORMATS[card.format] || capitalize(card.format.replace(/_/g, " ")))
            const next = nextText(card)
            const status = card.status === "RELEASING" ? '<div class="rw-status rw-rel" data-tip="Releasing">' + ICON.radio + "</div>"
                : card.status === "NOT_YET_RELEASED" ? '<div class="rw-status rw-nyr" data-tip="Not yet released">' + ICON.radio + "</div>"
                : ""
            const editData = ' data-rw-btn data-rw-edit data-id="' + id + '" data-st="' + (item.listed && item.status ? item.status : "NONE") + '" data-pr="' + (item.progress || 0)
                + '" data-sc="' + (item.score || 0) + '" data-ti="' + esc(jp) + '"'

            return '<div class="rw-card" title="' + esc(card.title) + '">'
                + '<div class="rw-cover">'
                + bar + image
                + '<div id="rw-open-' + id + '" style="position:absolute;inset:0;z-index:1"></div>'
                + '<div class="rw-badge" id="rw-badge-' + id + '">' + (item.progress || 0) + total + "</div>"
                + '<div class="rw-user' + (item.score ? "" : " rw-hide") + '" id="rw-user-' + id + '">★ ' + (item.score ? item.score / 10 : 0) + "</div>"
                + '<div class="rw-over" style="z-index:3">'
                + '<div class="rw-top"><span class="rw-pill" id="rw-pp-' + id + '">' + (item.progress || 0) + total + "</span>"
                + '<span class="rw-pill rw-rate' + (item.score ? "" : " rw-hide") + '" id="rw-pr-' + id + '">' + ICON.star + (item.score ? item.score / 10 : 0) + "</span></div>"
                + status
                + '<div class="rw-bottom">'
                + '<div class="rw-jp">' + esc(jp) + "</div>"
                + (en ? '<div class="rw-en">' + esc(en) + "</div>" : "")
                + (meta.length ? '<div class="rw-meta">' + esc(meta.join(" | ")) + "</div>" : "")
                + (next ? '<div class="rw-next">' + esc(next) + "</div>" : "")
                + '<div class="rw-foot">'
                + '<div id="rw-edit-' + id + '"' + editData + ' class="rw-btn" title="' + (item.listed ? "Edit this anime on AniList" : "Add to my AniList") + '">' + (item.listed ? ICON.edit : ICON.plus) + "</div>"
                + (card.meanScore ? '<div class="rw-mean">' + ICON.heart + card.meanScore / 10 + "</div>" : '<div style="flex:1"></div>')
                + '<div class="rw-stack">'
                + '<div id="rw-del-' + id + '" data-rw-btn class="rw-btn rw-danger" title="Remove from this row">' + ICON.trash + "</div>"
                + '<div data-rw-btn data-rw-link data-id="' + id + '" class="rw-btn" title="Open on AniList">' + ICON.link + "</div>"
                + "</div>"
                + "</div></div>"
                + "</div>"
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

        // ------------------------------------------------------------------ AniList menu (page side)

        // Seanime's plugin API cannot change custom lists, dates or rewatches, so the menu talks to AniList
        // with the token Seanime already holds ("anilist-token" permission).
        const MENU_BRIDGE = "[data-rw-menu-bridge]"
        let handledSeq = ""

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

        // AniList can hand back empty or non-text names
        function cleanNames(list) {
            const out = []
            ;(list || []).forEach((n) => {
                const name = n === null || n === undefined ? "" : String(n).trim()
                if (name && out.indexOf(name) < 0) out.push(name)
            })
            return out
        }

        function pad(n) {
            return n < 10 ? "0" + n : String(n)
        }

        function dateText(d) {
            return d && d.year && d.month && d.day ? d.year + "-" + pad(d.month) + "-" + pad(d.day) : ""
        }

        function toFuzzy(text) {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ""))
            return m ? { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) } : { year: null, month: null, day: null }
        }

        function readRemote(mediaId) {
            const data = gql(
                "query($id:Int){Media(id:$id){mediaListEntry{id status score(format:POINT_100) progress repeat startedAt{year month day} completedAt{year month day} customLists(asArray:true)}} Viewer{mediaListOptions{animeList{customLists}}}}",
                { id: Number(mediaId) },
            )
            const entry = data.Media && data.Media.mediaListEntry
            const result = {
                ok: true,
                found: !!entry,
                entryId: 0,
                status: "",
                score: 0,
                progress: 0,
                repeat: 0,
                started: "",
                completed: "",
                lists: [],
                names: cleanNames((((data.Viewer || {}).mediaListOptions || {}).animeList || {}).customLists || []),
            }
            if (entry) {
                result.entryId = entry.id || 0
                result.status = entry.status || ""
                result.score = entry.score || 0
                result.progress = entry.progress || 0
                result.repeat = entry.repeat || 0
                result.started = dateText(entry.startedAt)
                result.completed = dateText(entry.completedAt)
                const cl = entry.customLists || []
                result.lists = cleanNames(Array.isArray(cl)
                    ? cl.filter((c) => c && c.enabled).map((c) => c.name)
                    : Object.keys(cl).filter((k) => cl[k]))
            }
            return result
        }

        function refreshLater() {
            ctx.setTimeout(() => {
                try {
                    $anilist.refreshAnimeCollection()
                }
                catch (e) {
                    console.warn("Could not refresh the collection", e)
                }
            }, 300)
        }

        const SAVE_MUTATION = "mutation($mediaId:Int,$status:MediaListStatus,$scoreRaw:Int,$progress:Int,$repeat:Int,$startedAt:FuzzyDateInput,$completedAt:FuzzyDateInput,$customLists:[String]){SaveMediaListEntry(mediaId:$mediaId,status:$status,scoreRaw:$scoreRaw,progress:$progress,repeat:$repeat,startedAt:$startedAt,completedAt:$completedAt,customLists:$customLists){id}}"

        function save(id, p) {
            const status = String(p.status || "PLANNING")
            const score = Math.max(0, Math.min(100, Math.round(Number(p.score) || 0)))
            const progress = Math.max(0, parseInt(p.progress, 10) || 0)
            // With the token, everything is saved in one request: dates, rewatches and custom lists too
            if (p.loaded && getToken()) {
                const variables = {
                    mediaId: id,
                    status: status,
                    scoreRaw: score,
                    progress: progress,
                    repeat: Math.max(0, parseInt(p.repeat, 10) || 0),
                    startedAt: toFuzzy(p.started),
                    completedAt: toFuzzy(p.completed),
                }
                if (p.hasLists) variables.customLists = cleanNames(p.lists)
                gql(SAVE_MUTATION, variables)
            }
            else {
                $anilist.updateEntry(id, status, score, progress, undefined, undefined)
            }
            refreshLater()
        }

        // Update only the changed card in place, so the row never redraws or flashes
        async function patchCard(id, status, progress, rawScore) {
            try {
                const media = mediaCache[id]
                const total = media && media.episodes ? media.episodes : 0
                const text = progress + (total ? "/" + total : "")
                const listed = status !== "NONE"
                // Visibility is a class: an inline display:none is stripped from the markup
                const set = async (selector, html, css, base, show) => {
                    const el = await ctx.dom.queryOne(selector)
                    if (!el) return
                    if (html !== null) el.setInnerHTML(html)
                    if (css !== null) el.setCssText(css)
                    if (base) el.setAttribute("class", base + (show ? "" : " rw-hide"))
                }
                await set("#rw-badge-" + id, text, null)
                await set("#rw-pp-" + id, text, null)
                await set("#rw-user-" + id, "★ " + (rawScore ? rawScore / 10 : 0), null, "rw-user", !!rawScore)
                await set("#rw-pr-" + id, ICON.star + (rawScore ? rawScore / 10 : 0), null, "rw-pill rw-rate", !!rawScore)
                await set("#rw-bar-" + id, null, null, "rw-bar", !!progress)
                await set("#rw-barin-" + id, null, "width:" + (total ? Math.min(100, Math.ceil(progress / total * 100)) : 0) + "%")
                const edit = await ctx.dom.queryOne("#rw-edit-" + id)
                if (edit) {
                    edit.setInnerHTML(listed ? ICON.edit : ICON.plus)
                    edit.setAttribute("data-st", status)
                    edit.setAttribute("data-pr", String(progress))
                    edit.setAttribute("data-sc", String(rawScore || 0))
                    edit.setAttribute("title", listed ? "Edit this anime on AniList" : "Add to my AniList")
                }
            }
            catch (e) {
                console.warn("Could not update the card", e)
            }
        }

        async function handle(el) {
            const read = async (name, fallback) => {
                try {
                    const value = await el.getDataAttribute(name)
                    return value === undefined || value === null || value === "" ? fallback : String(value)
                }
                catch (e) {
                    return fallback
                }
            }
            // Each page load adds another copy of this listener, so a message must only be handled once
            const seq = await read("seq", "")
            if (!seq || seq === handledSeq) return
            handledSeq = seq

            const act = await read("act", "")
            const id = Number(await read("mid", "0"))
            const rid = await read("rid", "")
            let payload = {}
            try {
                payload = JSON.parse(await read("payload", "{}"))
            }
            catch (e) {
                payload = {}
            }
            if (!id || !rid) return

            let res = { ok: false, error: "Unknown request" }
            try {
                if (act === "load") {
                    res = getToken() ? readRemote(id) : { ok: false, error: "No AniList token" }
                }
                else if (act === "save") {
                    save(id, payload)
                    ctx.toast.success("AniList updated")
                    res = { ok: true }
                    const status = String(payload.status || "PLANNING")
                    const progress = Math.max(0, parseInt(payload.progress, 10) || 0)
                    const rawScore = Math.max(0, Math.min(100, Math.round(Number(payload.score) || 0)))
                    saved[id] = { progress: progress, score: rawScore, at: Date.now() }
                    patchCard(id, status, progress, rawScore)
                }
                else if (act === "delete") {
                    const entryId = Number(payload.entryId) || 0
                    if (!entryId) throw new Error("The entry was not found")
                    gql("mutation($id:Int){DeleteMediaListEntry(id:$id){deleted}}", { id: entryId })
                    ctx.toast.success("Removed from your list")
                    refreshLater()
                    res = { ok: true }
                    delete saved[id]
                    delete entryCache[id]
                    patchCard(id, "NONE", 0, 0)
                }
            }
            catch (e) {
                res = { ok: false, error: String(e && e.message ? e.message : e) }
                if (act !== "load") ctx.toast.error("AniList: " + res.error)
            }
            el.setAttribute("data-res", JSON.stringify(res))
            el.setAttribute("data-rrid", rid)
        }

        // Seanime keeps one modal per plugin: it only holds the options window now
        const modal = ctx.newModal({ title: "Recently Watched" })
        const optionsModal = modal

        modal.render(() => {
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

        let setupRunning = false

        async function setup() {
            // Page ready and tab ready can both fire at once: only one set of bridges may be made
            if (setupRunning) return
            setupRunning = true
            try {
                await build()
            }
            finally {
                setupRunning = false
            }
        }

        async function build() {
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

            // The AniList menu reports its requests by clicking this element
            const menuBridge = await ctx.dom.createElement("div")
            menuBridge.setAttribute("data-rw-menu-bridge", "")
            menuBridge.setCssText("display:none")
            ctx.dom.asElement(menuBridge.id).addEventListener("click", async () => {
                try {
                    const el = await ctx.dom.queryOne(MENU_BRIDGE)
                    if (el) await handle(el)
                }
                catch (e) {
                    console.warn("Could not handle the request", e)
                }
            })

            const script = await ctx.dom.createElement("script")
            script.setProperty("text", "(" + String(rwClient) + ")()")
            const menuScript = await ctx.dom.createElement("script")
            menuScript.setProperty("text", "(" + String(rwMenuClient) + ")()")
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
