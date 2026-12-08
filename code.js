function init() {
  $ui.register((ctx) => {
    const STORAGE_KEY_HISTORY = "recentlyWatched.history.v1"
    const STORAGE_KEY_CONFIG = "recentlyWatched.config.v1"
    const MODAL_TOGGLE_ID = "rw-home-layout-toggle-row"
    const HOME_SECTION_ID = "rw-recently-watched-section"

    const getConfig = () => {
      const saved = $storage.get(STORAGE_KEY_CONFIG)
      return {
        enabled: saved && typeof saved.enabled === "boolean" ? saved.enabled : true,
        limit: saved && typeof saved.limit === "number" ? saved.limit : 12,
      }
    }

    const saveConfig = (config) => {
      $storage.set(STORAGE_KEY_CONFIG, config)
    }

    const getHistory = () => {
      const list = $storage.get(STORAGE_KEY_HISTORY)
      return Array.isArray(list) ? list : []
    }

    const recordWatchedAnime = (item) => {
      if (!item || !item.id || !item.title) return
      const current = getHistory().filter((entry) => entry.id !== item.id)
      const updated = [
        {
          id: Number(item.id),
          title: String(item.title),
          episode: item.episode ? Number(item.episode) : undefined,
          coverImage: item.coverImage || "",
          watchedAt: Date.now(),
        },
        ...current,
      ].slice(0, 20)
      $storage.set(STORAGE_KEY_HISTORY, updated)
    }

    const injectHomeLayoutOption = () => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
      const homeLayoutDialog = dialogs.find(
        (el) => el.textContent && el.textContent.indexOf("Home Layout") !== -1
      )
      if (!homeLayoutDialog) return
      if (homeLayoutDialog.querySelector("#" + MODAL_TOGGLE_ID)) return

      const sampleRow = Array.from(homeLayoutDialog.querySelectorAll("div")).find(
        (div) =>
          div.textContent &&
          div.textContent.indexOf("Continue Watching Header") !== -1 &&
          div.parentElement &&
          div.parentElement.children.length >= 3
      )
      const listContainer = sampleRow ? sampleRow.parentElement : null
      if (!listContainer) return

      const config = getConfig()

      const row = document.createElement("div")
      row.id = MODAL_TOGGLE_ID
      row.className =
        "flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3 mt-2"

      const left = document.createElement("div")
      left.className = "flex flex-col gap-0.5"

      const titleEl = document.createElement("div")
      titleEl.className = "text-sm font-medium text-white"
      titleEl.textContent = "Recently Watched (Plugin)"

      const descEl = document.createElement("div")
      descEl.className = "text-xs text-zinc-400"
      descEl.textContent =
        "Show a row of anime recently watched while using Seanime on the Home screen"

      left.appendChild(titleEl)
      left.appendChild(descEl)

      const toggleBtn = document.createElement("button")
      toggleBtn.type = "button"
      const updateBtnStyle = (enabled) => {
        toggleBtn.textContent = enabled ? "Enabled" : "Disabled"
        toggleBtn.className = enabled
          ? "px-3 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-500 transition cursor-pointer"
          : "px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-800 text-zinc-300 border border-white/10 hover:bg-zinc-700 transition cursor-pointer"
      }
      updateBtnStyle(config.enabled)

      toggleBtn.addEventListener("click", (e) => {
        e.preventDefault()
        e.stopPropagation()
        const next = !getConfig().enabled
        saveConfig(Object.assign({}, getConfig(), { enabled: next }))
        updateBtnStyle(next)
        renderHomeSection()
      })

      row.appendChild(left)
      row.appendChild(toggleBtn)
      listContainer.appendChild(row)
    }

    const renderHomeSection = () => {
      const existing = document.getElementById(HOME_SECTION_ID)
      const config = getConfig()
      const history = getHistory().slice(0, config.limit)

      const isHomeRoute =
        window.location.pathname === "/" ||
        window.location.pathname === "/home" ||
        window.location.hash === "#/"

      if (!isHomeRoute || !config.enabled || history.length === 0) {
        if (existing) existing.remove()
        return
      }

      const mainContainer =
        document.querySelector("main") || document.querySelector("#root")
      if (!mainContainer) return

      if (existing) existing.remove()

      const section = document.createElement("section")
      section.id = HOME_SECTION_ID
      section.className = "px-4 sm:px-6 py-4 space-y-3"

      const headerRow = document.createElement("div")
      headerRow.className = "flex items-center justify-between"

      const heading = document.createElement("h2")
      heading.className = "text-lg font-semibold tracking-tight text-white"
      heading.textContent = "Recently watched " + history.length

      const clearBtn = document.createElement("button")
      clearBtn.type = "button"
      clearBtn.textContent = "Clear"
      clearBtn.className =
        "text-xs text-zinc-400 hover:text-white transition cursor-pointer"
      clearBtn.addEventListener("click", () => {
        $storage.set(STORAGE_KEY_HISTORY, [])
        renderHomeSection()
      })

      headerRow.appendChild(heading)
      headerRow.appendChild(clearBtn)

      const grid = document.createElement("div")
      grid.className =
        "grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3"

      for (let i = 0; i < history.length; i++) {
        const item = history[i]
        const card = document.createElement("a")
        card.href = "/entry?id=" + item.id
        card.className =
          "group flex flex-col gap-1.5 rounded-md overflow-hidden focus:outline-none"

        const imgWrap = document.createElement("div")
        imgWrap.className =
          "relative aspect-[2/3] w-full overflow-hidden rounded-md bg-zinc-900 border border-white/10"

        if (item.coverImage) {
          const img = document.createElement("img")
          img.src = item.coverImage
          img.alt = item.title
          img.loading = "lazy"
          img.className =
            "h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
          imgWrap.appendChild(img)
        }

        if (item.episode) {
          const badge = document.createElement("span")
          badge.textContent = "Ep " + item.episode
          badge.className =
            "absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-white"
          imgWrap.appendChild(badge)
        }

        const title = document.createElement("div")
        title.className =
          "line-clamp-2 text-xs font-medium text-zinc-200 group-hover:text-white"
        title.textContent = item.title

        card.appendChild(imgWrap)
        card.appendChild(title)
        grid.appendChild(card)
      }

      section.appendChild(headerRow)
      section.appendChild(grid)
      mainContainer.prepend(section)
    }

    const syncUi = () => {
      try {
        injectHomeLayoutOption()
        renderHomeSection()
      } catch (err) {
        console.error("[RecentlyWatched] UI sync error:", err)
      }
    }

    if (ctx.screen && ctx.screen.onNavigate) {
      ctx.screen.onNavigate(() => {
        setTimeout(syncUi, 150)
        setTimeout(syncUi, 600)
      })
    }

    if (ctx.playback && ctx.playback.registerEventListener) {
      ctx.playback.registerEventListener((event) => {
        const media =
          (event && (event.media || event.anime)) ||
          (event && event.state && event.state.media)
        const mediaId = media && (media.id || media.ID)
        const title =
          media &&
          media.title &&
          (media.title.userPreferred ||
            media.title.romaji ||
            media.title.english)
        const episode =
          (event && event.episodeNumber) ||
          (event && event.episode && event.episode.episodeNumber) ||
          (event && event.state && event.state.episodeNumber)

        if (mediaId && title) {
          recordWatchedAnime({
            id: Number(mediaId),
            title: String(title),
            episode: episode ? Number(episode) : undefined,
            coverImage:
              (media.coverImage &&
                (media.coverImage.large || media.coverImage.medium)) ||
              "",
          })
          setTimeout(renderHomeSection, 250)
        }
      })
    }

    setInterval(syncUi, 1000)
    setTimeout(syncUi, 300)
  })
}
