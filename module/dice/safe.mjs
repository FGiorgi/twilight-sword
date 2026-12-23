/** Card data comes from whoever wrote the message: parse it inertly and drop anything that can run. */
export function safeNodes(html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  for (const el of t.content.querySelectorAll("*")) {
    if (el.matches("script, iframe, frame, object, embed, link, meta, base, style, form, animate, set")) { el.remove(); continue; }
    for (const { name, value } of [...el.attributes]) {
      if (name.startsWith("on") || name === "srcdoc" || /^(javascript|vbscript|data:text)/i.test(value.replace(/[\x00-\x20]/g, ""))) el.removeAttribute(name);
    }
  }
  return t.content;
}
