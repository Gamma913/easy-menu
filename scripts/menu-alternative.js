(() => {
  const search = document.querySelector("#dish-search");
  const buttons = [...document.querySelectorAll(".category-button")];
  const sections = [...document.querySelectorAll(".menu-section")];
  const clear = document.querySelector(".search-clear");
  const empty = document.querySelector(".empty-state");
  const status = document.querySelector(".search-status");
  let category = "all";
  const normalize = (text) =>
    text.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();

  function update() {
    const query = normalize(search.value);
    let found = 0;
    for (const section of sections) {
      let sectionCount = 0;
      for (const dish of section.querySelectorAll(".dish")) {
        const matches =
          (category === "all" || section.dataset.category === category) &&
          normalize(dish.dataset.name).includes(query);
        dish.hidden = !matches;
        if (matches) sectionCount++;
      }
      section.hidden = sectionCount === 0;
      found += sectionCount;
    }
    buttons.forEach((button) => {
      const active = button.dataset.category === category;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    clear.hidden = !search.value;
    empty.hidden = found !== 0;
    status.hidden = !query && category === "all";
    status.textContent = `Найдено блюд: ${found}`;
  }

  buttons.forEach((button) =>
    button.addEventListener("click", () => {
      category = button.dataset.category;
      update();
    }),
  );
  search.addEventListener("input", update);
  clear.addEventListener("click", () => {
    search.value = "";
    update();
    search.focus();
  });
  document.querySelector("[data-reset]").addEventListener("click", () => {
    category = "all";
    search.value = "";
    update();
    search.focus();
  });

  // An anchor to another category must work after a filter has hidden it.
  function revealAnchorCategory() {
    let anchor;
    try {
      anchor = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    if (!sections.some((section) => section.id === anchor)) return;
    category = "all";
    search.value = "";
    update();
    document.getElementById(anchor).scrollIntoView();
  }

  document.querySelectorAll("[data-search-controls]").forEach((element) => {
    element.hidden = false;
  });
  document.querySelectorAll(".dish-photo img").forEach((image) => {
    const container = image.parentElement;
    const placeholder = container.querySelector(".dish-placeholder");
    const retry = placeholder.querySelector(".photo-retry");
    const loaded = () => {
      container.classList.remove("is-loading");
      container.setAttribute("aria-busy", "false");
    };
    const fallback = () => {
      loaded();
      image.hidden = true;
      placeholder.hidden = false;
      placeholder.querySelector(".photo-message").textContent =
        "Фото не загрузилось";
      retry.hidden = false;
    };
    const loading = () => {
      image.hidden = false;
      placeholder.hidden = true;
      container.classList.add("is-loading");
      container.setAttribute("aria-busy", "true");
    };
    image.addEventListener("load", loaded);
    image.addEventListener("error", fallback);
    retry.addEventListener("click", () => {
      loading();
      const url = new URL(image.src);
      url.searchParams.set("retry", Date.now());
      image.src = url.href;
    });
    if (image.complete) {
      if (!image.naturalWidth) fallback();
      else loaded();
    } else loading();
  });
  update();
  revealAnchorCategory();
})();
