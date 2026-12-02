(function () {
  var SCENES = {
    morning: "/Website-intro's/FutureIntro.html",
    scroll: "/Website-intro's/ScrollIntro.html",
    lunch: "/Website-intro's/LunchIntro.html",
    loading: "/Website-intro's/LoadingIntro.html",
    studio: "/Website-intro's/NewIntro.html"
  };
  function minutes() {
    var parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
    var hour = 0, minute = 0;
    parts.forEach(function (part) {
      if (part.type === "hour") hour = Number(part.value) % 24;
      if (part.type === "minute") minute = Number(part.value);
    });
    return hour * 60 + minute;
  }
  function choose() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    var now = minutes();
    if (now >= 360 && now < 480) return SCENES.morning;
    if (now >= 480 && now < 690) return SCENES.scroll;
    if (now >= 690 && now < 780) return SCENES.lunch;
    if (now >= 780 && now < 960) return SCENES.loading;
    return SCENES.studio;
  }
  function cleanup() {
    var overlay = document.getElementById("mmc-intro-overlay");
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    document.body.style.overflow = "";
  }
  function play(src) {
    var builtIn = document.getElementById("intro");
    var loader = document.getElementById("loading-screen");
    if (builtIn) builtIn.style.display = "none";
    if (loader) loader.style.display = "none";
    var overlay = document.createElement("div");
    overlay.id = "mmc-intro-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:20000;background:#050505";
    var frame = document.createElement("iframe");
    frame.src = src;
    frame.title = "Multimedia Club intro";
    frame.style.cssText = "width:100%;height:100%;border:0;background:#050505";
    var skip = document.createElement("button");
    skip.type = "button";
    skip.textContent = "Skip intro";
    skip.style.cssText = "position:absolute;right:16px;top:16px;z-index:2;padding:10px 14px;border-radius:999px;border:1px solid #FFD700;background:#050505;color:#FFD700;font-weight:700;cursor:pointer";
    skip.addEventListener("click", cleanup);
    overlay.appendChild(frame);
    overlay.appendChild(skip);
    document.body.appendChild(overlay);
    document.body.style.overflow = "hidden";
    setTimeout(cleanup, 90000);
  }
  window.addEventListener("message", function (event) {
    if (event.data && event.data.type === "mmc-intro-done") cleanup();
  });
  var scene = choose();
  if (scene) play(scene);
})();
