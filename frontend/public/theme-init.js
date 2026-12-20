// Apply the saved/OS theme before first paint so there is no light flash in dark mode.
try {
  var c = localStorage.getItem("psa-theme");
  if (c === "dark" || (c !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches))
    document.documentElement.classList.add("dark");
} catch (e) {}
