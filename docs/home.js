const L = matchMedia("(prefers-reduced-motion: reduce)"), w = () => !L.matches && !document.hidden && !document.documentElement.hasAttribute("data-limited");
let f;
getComputedStyle(document.documentElement);
function A(t) {
  if (f == null || f.skipTransition(), !w() || !document.startViewTransition) {
    t();
    return;
  }
  const i = f = document.startViewTransition(t);
  i.ready.catch(() => {
  }), i.finished.finally(() => {
    i === f && (f = void 0);
  });
}
function x(t) {
  if (!w()) return;
  if (t.classList.add("refresh-in"), t.dataset.sweeping) {
    const s = t.getAnimations().find((d) => d instanceof CSSAnimation && d.animationName === "sweep");
    s && (s.currentTime = 0);
    return;
  }
  t.dataset.sweeping = "true";
  function i(s) {
    s.target !== t || !["sweep", "soft-in"].includes(s.animationName) || (t.classList.remove("refresh-in"), delete t.dataset.sweeping, t.removeEventListener("animationend", i), t.removeEventListener("animationcancel", i));
  }
  t.addEventListener("animationend", i), t.addEventListener("animationcancel", i);
}
function S() {
  A(() => {
    const t = document.documentElement;
    t.dataset.theme = t.dataset.theme === "light" ? "dark" : "light";
    try {
      localStorage.setItem("webui-theme", t.dataset.theme);
    } catch {
    }
    window.dispatchEvent(new Event("webui-theme"));
  });
}
function C() {
  const t = new AbortController(), { signal: i } = t, s = document.documentElement, d = () => s.toggleAttribute("data-paused", document.hidden);
  document.addEventListener("visibilitychange", d, { signal: i }), d();
  const m = () => {
    try {
      const n = localStorage.getItem("webui-theme");
      n && s.dataset.theme !== n && (s.dataset.theme = n, window.dispatchEvent(new Event("webui-theme")));
    } catch {
    }
  };
  window.addEventListener("pageshow", m, { signal: i }), window.addEventListener("storage", m, { signal: i }), document.addEventListener("click", (n) => {
    n.target.closest(".theme-toggle") && S();
  }, { signal: i });
  let c = 0;
  function u() {
    if (c || L.matches || document.hidden) return;
    let n = 0, a = 0, r = 0;
    function g(T) {
      c = 0, !document.hidden && (n && T - n > 34 && r++, n = T, ++a >= 12 || r >= 3 ? s.toggleAttribute("data-limited", r >= 3) : c = requestAnimationFrame(g));
    }
    c = requestAnimationFrame(g);
  }
  document.addEventListener("pointerdown", u, { signal: i, passive: !0 });
  let p = 0, l;
  function o() {
    if (p = 0, !l) return;
    const n = l.target, a = n.closest("[data-glow]");
    if (a && w()) {
      const g = a.getBoundingClientRect();
      a.style.setProperty("--gx", l.clientX - g.left + "px"), a.style.setProperty("--gy", l.clientY - g.top + "px");
    }
    const r = n.closest(".file-item");
    r && r.parentElement && M(r.parentElement, r), l = void 0;
  }
  document.addEventListener("pointermove", (n) => {
    n.pointerType !== "mouse" || document.hidden || n.buttons || n.target.closest("[data-glow],.file-item") && (l = n, p || (p = requestAnimationFrame(o)));
  }, { signal: i, passive: !0 });
  const e = document.createElement("div");
  e.className = "motion-tip", e.role = "tooltip";
  let h = 0, y = null;
  function E() {
    clearTimeout(h), e.classList.remove("visible"), y = null;
  }
  function b(n) {
    const a = n.target.closest("[data-tip]");
    n.type === "focusin" && !(a != null && a.matches(":focus-visible")) || a !== y && (E(), !(!(a != null && a.dataset.tip) || n instanceof PointerEvent && n.pointerType !== "mouse") && (y = a, h = window.setTimeout(() => {
      if (!a.isConnected || !a.dataset.tip) return;
      e.textContent = a.dataset.tip, (a.closest("dialog") || document.body).append(e);
      const r = a.getBoundingClientRect(), g = Math.min(innerWidth - e.offsetWidth - 8, r.left + (r.width - e.offsetWidth) / 2);
      e.style.left = Math.max(8, g) + "px", e.style.top = (r.bottom + e.offsetHeight + 12 < innerHeight ? r.bottom + 7 : r.top - e.offsetHeight - 7) + "px", e.classList.add("visible");
    }, 360)));
  }
  document.addEventListener("pointerover", b, { signal: i }), document.addEventListener("click", E, { signal: i, capture: !0 }), document.addEventListener("focusin", b, { signal: i }), document.addEventListener("pointerout", (n) => {
    n.relatedTarget || E();
  }, { signal: i });
  for (const n of ["pointerdown", "keydown", "focusout", "scroll", "visibilitychange"])
    document.addEventListener(n, E, { signal: i, capture: !0 });
  return () => {
    t.abort(), cancelAnimationFrame(p), cancelAnimationFrame(c), s.removeAttribute("data-limited"), E(), e.remove(), f == null || f.skipTransition();
  };
}
function M(t, i) {
  const { offsetLeft: s, offsetTop: d, offsetWidth: m, offsetHeight: c } = i, u = t.style;
  u.setProperty("--x", s + "px"), u.setProperty("--y", d + "px"), u.setProperty("--w", m + "px"), u.setProperty("--h", c + "px");
}
const v = [...document.querySelectorAll(".ambient svg")], P = document.querySelector("section");
function k() {
  const t = C(), i = new AbortController(), { signal: s } = i;
  let d = 0, m = 0, c = 0, u = 0;
  function p(o = !1) {
    if (!w()) return;
    const e = v[Math.floor(Math.random() * v.length)];
    e.style.setProperty("--direction", Math.random() > 0.5 ? "reverse" : "normal"), e.classList.toggle("flick", o), e.classList.add("awake");
  }
  function l() {
    clearTimeout(d), w() ? d = window.setTimeout(() => {
      p(), l();
    }, 12e3 + Math.random() * 24e3) : v.forEach((o) => o.classList.remove("awake"));
  }
  v.forEach((o) => o.addEventListener("animationend", (e) => {
    e.target === o && o.classList.remove("awake", "flick");
  }, { signal: s })), document.addEventListener("pointermove", (o) => {
    m || !w() || o.pointerType !== "mouse" || !v.some((e) => e.classList.contains("awake")) || (m = requestAnimationFrame(() => {
      m = 0;
      for (const e of v) {
        if (!e.classList.contains("awake")) continue;
        const h = e.getBoundingClientRect();
        e.classList.toggle("near", o.clientX > h.left - 26 && o.clientX < h.right + 26 && o.clientY > h.top - 26 && o.clientY < h.bottom + 26);
      }
    }));
  }, { signal: s, passive: !0 }), document.addEventListener("click", (o) => {
    var e;
    if (!o.target.matches("main,body,section,.heading,header,nav") || !((e = getSelection()) != null && e.isCollapsed) || !o.isTrusted || o.button !== 0) {
      c = 0;
      return;
    }
    c = o.timeStamp - u < 540 ? c + 1 : 1, u = o.timeStamp, c >= 3 && (c = 0, p(!0));
  }, { signal: s }), document.querySelector("input").addEventListener("input", () => x(P), { signal: s }), document.addEventListener("visibilitychange", l, { signal: s }), L.addEventListener("change", l, { signal: s }), l(), window.addEventListener("pagehide", () => {
    clearTimeout(d), cancelAnimationFrame(m), i.abort(), t();
  }, { once: !0 });
}
k();
window.addEventListener("pageshow", (t) => {
  t.persisted && k();
});
/*!
MIT License

Copyright (c) 2024 Maxwell Barvian

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Copyright 2022 Benjamin McCann

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
