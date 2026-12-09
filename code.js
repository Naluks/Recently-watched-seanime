function init() {
  $ui.register((ctx) => {
    const HISTORY_KEY = "rw_session_history"
    const ENABLED_KEY = "rw_home_option_enabled"

    const storedEnabled = $storage.get(ENABLED_KEY)
    const isEnabled = ctx.state(
      typeof storedEnabled === "boolean" ? storedEnabled : true
    )

    const storedHistory = $storage.get(HISTORY_KEY)
    const historyState = ctx.state(
      Array.isArray(storedHistory) ? storedHistory : []
    )

    function saveHistory(nextList) {
      const capped = nextList.slice(0, 16)
      historyState.set(capped)
      $storage.set(HISTORY_KEY, capped)
    }

    function recordAnimeEntry(id, title, cover) {
      if (!id) return
      const numericId = Number(id)
      if (!numericId) return

      const existing = historyState.get()
      const filtered = existing.filter((item) => item.id !== numericId)
      const next = [
        {
          id: numericId,
          title: title || "Anime #" + numericId,
          cover: cover || "",
          visitedAt: Date.now(),
        },
        ...filtered,
      ]
      saveHistory(next)
    }

    function isHomePath(pathname) {
      return pathname === "/" || pathname === "/home" || pathname === ""
    }

    function syncHomeLayoutOption() {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
      const homeModal = dialogs.find(
        (d) => d.textContent && d.textContent.indexOf("Home Layout") !== -1
      )
      if (!homeModal) return
      if (homeModal.querySelector("#rw-home-layout-option")) return

      const anchorRow = Array.from(homeModal.querySelectorAll("div")).find(
        (el) =>
          el.textContent &&
          el.textContent.indexOf("Continue Watching Header") !== -1 &&
          el.parentElement &&
          el.parentElement.children.length >= 2
      )
      const listParent = anchorRow ? anchorRow.parentElement : null
      if (!listParent) return

      const optionRow = document.createElement("div")
      optionRow.id = "rw-home-layout-option"
      optionRow.className =
        "flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3 mt-2"

      const textBox = document.createElement("div")
      const heading = document.createElement("div")
      heading.className = "text-sm font-medium text-white"
      heading.textContent = "Recently Watched"

      const subtext = document.createElement("div")
      subtext.className = "text-xs text-zinc-400"
      subtext.textContent =
        "Show anime recently opened/watched during this app session on Home"

      textBox.appendChild(heading)
      textBox.appendChild(subtext)

      const btn = document.createElement("button")
      btn.type = "button"

      function paintButton(enabled) {
        btn.textContent = enabled ? "Enabled" : "Disabled"
        btn.className = enabled
          ? "px-3 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white cursor-pointer"
          : "px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-800 text-zinc-300 border border-white/10 cursor-pointer"
      }

      paintButton(isEnabled.get())

      btn.addEventListener("click", (ev) => {
        ev.preventDefault()
        ev.stopPropagation()
        const nextVal = !isEnabled.get()
        isEnabled.set(nextVal)
        $storage.set(ENABLED_KEY, nextVal)
        paintButton(nextVal)
        renderRecentlyWatchedRow()
      })

      optionRow.appendChild(textBox)
      optionRow.appendChild(btn)
      listParent.appendChild(optionRow)
    }

    function renderRecentlyWatchedRow() {
      const oldSection = document.getElementById("rw-home-section")
      if (oldSection) oldSection.remove()

      if (!isEnabled.get()) return
      if (!isHomePath(window.location.pathname)) return

      const items = historyState.get()
      if (!items || items.length === 0) return

      const container =
        document.querySelector("main") || document.querySelector("#root")
      if (!container) return

      const section = document.createElement("section")
      section.id = "rw-home-section"
      section.className = "px-4 sm:px-6 pt-4 pb-2 space-y-3"

      const topBar = document.createElement("div")
      topBar.className = "flex items-center justify-between"

      const title = document.createElement("h2")
      title.className = "text-lg font-semibold text-white"
      title.textContent = "Recently watched " + items.length

      const clearBtn = document.createElement("button")
      clearBtn.type = "button"
      clearBtn.textContent = "Clear"
      clearBtn.className = "text-xs text-zinc-400 hover:text-white cursor-pointer"
      clearBtn.addEventListener("click", () => {
        saveHistory([])
        renderRecentlyWatchedRow()
      })

      topBar.appendChild(title)
      topBar.appendChild(clearBtn)

      const grid = document.createElement("div")
      grid.className =
        "grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3"

      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        const link = document.createElement("a")
        link.href = "/entry?id=" + item.id
        link.className = "group flex flex-col gap-1.5"

        const frame = document.createElement("div")
        frame.className =
          "relative aspect-[2/3] w-full overflow-hidden rounded-md bg-zinc-900 border border-white/10"

        if (item.cover) {
          const img = document.createElement("img")
          img.src = item.cover
          img.alt = item.title
          img.loading = "lazy"
          img.className =
            "h-full w-full object-cover group-hover:scale-105 transition-transform"
          frame.appendChild(img)
        }

        const label = document.createElement("div")
        label.className = "line-clamp-2 text-xs font-medium text-zinc-200"
        label.textContent = item.title

        link.appendChild(frame)
        link.appendChild(label)
        grid.appendChild(link)
      }

      section.appendChild(topBar)
      section.appendChild(grid)
      container.prepend(section)
    }

    function captureCurrentEntryIfPresent() {
      const params = new URLSearchParams(window.location.search)
      const idParam = params.get("id")
      if (window.location.pathname === "/entry" && idParam) {
        const heading = document.querySelector("h1")
        const coverImg = document.querySelector(
          'img[alt], main img'
        )
        recordAnimeEntry(
          idParam,
          heading && heading.textContent ? heading.textContent.trim() : "",
          coverImg && coverImg.getAttribute("src")
            ? coverImg.getAttribute("src")
            : ""
        )
      }
    }

    if (ctx.screen && ctx.screen.onNavigate) {
      ctx.screen.onNavigate((e) => {
        setTimeout(() => {
          if (e && e.pathname === "/entry" && e.searchParams && e.searchParams.id) {
            captureCurrentEntryIfPresent()
          }
          syncHomeLayoutOption()
          renderRecentlyWatchedRow()
        }, 250)
      })
    }

    if (ctx.screen && ctx.screen.loadCurrent) {
      ctx.screen.loadCurrent()
    }

    setInterval(() => {
      syncHomeLayoutOption()
      if (isHomePath(window.location.pathname) && !document.getElementById("rw-home-section")) {
        renderRecentlyWatchedRow()
      }
    }, 1000)

    setTimeout(() => {
      captureCurrentEntryIfPresent()
      syncHomeLayoutOption()
      renderRecentlyWatchedRow()
    }, 300)
  })
}