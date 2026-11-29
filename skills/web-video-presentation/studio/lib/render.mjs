import {
  THEMES,
  assertPresentation,
  escapeHtml as h,
  provenanceSummary,
} from "./model.mjs";

export const stageCss = `
.gs-stage{width:1280px;height:720px;box-sizing:border-box;background:var(--bg);color:var(--fg);padding:58px 64px;position:relative;overflow:hidden;font-family:Arial,Helvetica,sans-serif;text-align:left}
.gs-stage *{box-sizing:border-box}.gs-top{display:flex;justify-content:space-between;align-items:center;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:700}.gs-mark{display:inline-block;width:11px;height:11px;background:var(--fg);border-radius:50%;margin-right:10px}.gs-tag{border:1px solid var(--muted);padding:7px 12px;border-radius:20px;font-size:10px;letter-spacing:1px}
.gs-content{height:485px;padding-top:48px}.gs-content h1{font-family:Georgia,serif;font-weight:400;font-size:62px;line-height:1.08;letter-spacing:-2.5px;white-space:pre-line;margin:0 0 20px;overflow-wrap:anywhere}.gs-content p{font-size:22px;line-height:1.5;color:var(--muted);max-width:760px;margin:0}.gs-cover .gs-content{padding-top:60px;padding-right:245px}.gs-cover h1{font-size:74px}.gs-orbit{position:absolute;right:-76px;top:176px;width:365px;height:365px;border:1px solid var(--muted);border-radius:50%}.gs-orbit:before{content:'';position:absolute;inset:52px;border:1px solid var(--muted);border-radius:50%}.gs-orbit:after{content:'';position:absolute;inset:114px;background:var(--accent);border-radius:50%}
.gs-stage ul{list-style:none;padding:0;margin:26px 0;display:grid;gap:14px}.gs-stage li{font-size:21px;line-height:1.4;overflow-wrap:anywhere}.gs-stage li:before{content:'•';color:var(--fg);display:inline-block;width:35px}.gs-footer{position:absolute;bottom:34px;left:64px;right:64px;display:flex;justify-content:space-between;gap:20px;font-size:11px;color:var(--muted);border-top:1px solid color-mix(in srgb,var(--muted) 25%,transparent);padding-top:17px}.gs-refs{max-width:910px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gs-ref{margin-right:12px}.gs-ref b{font-weight:600}.gs-split .gs-content{padding-right:340px}.gs-side-note{position:absolute;right:64px;top:222px;width:255px;background:var(--paper);padding:26px;border-radius:8px;font-size:17px;line-height:1.55;color:var(--muted);border-top:4px solid var(--accent)}.gs-side-note strong{display:block;color:var(--fg);font-size:14px;margin-bottom:12px;text-transform:uppercase;letter-spacing:1px}
.gs-product .gs-content h1,.gs-steps .gs-content h1,.gs-evidence .gs-content h1{font-size:49px;max-width:1000px}.gs-product .gs-content p,.gs-steps .gs-content p,.gs-evidence .gs-content p{font-size:19px}.gs-product ul,.gs-steps ul,.gs-evidence ul{grid-template-columns:repeat(var(--card-count,3),minmax(0,1fr));gap:20px;margin-top:36px}.gs-product li,.gs-steps li,.gs-evidence li{background:var(--paper);padding:24px;font-size:19px;min-height:130px;border-radius:8px;border-top:3px solid var(--accent)}.gs-product li:before,.gs-steps li:before,.gs-evidence li:before{content:counter(step,decimal-leading-zero);counter-increment:step;display:block;font-size:12px;font-weight:700;letter-spacing:2px;margin-bottom:20px}.gs-stage ul{counter-reset:step}.gs-closing .gs-content{padding-top:55px;max-width:1000px}.gs-closing h1{font-size:70px}.gs-closing .gs-content:after{content:'→';display:block;font-size:70px;margin-top:22px}.gs-sample{display:inline-block;margin-left:10px;font-size:10px;text-transform:none;letter-spacing:0;color:var(--muted)}
.gs-content p{overflow-wrap:anywhere}.gs-visual .gs-content{padding-right:625px}.gs-visual .gs-content h1{font-size:48px;letter-spacing:-1.5px}.gs-visual .gs-content p{font-size:20px}.gs-visual ul{display:block;margin-top:20px}.gs-visual li{font-size:19px;margin:12px 0;background:none;padding:0;min-height:0;border:0}.gs-visual li:before{content:"•";display:inline-block;counter-increment:none;font-size:19px;letter-spacing:0;margin:0}.gs-screenshot{position:absolute;left:660px;right:64px;top:255px;height:335px;margin:0;display:flex;flex-direction:column;align-items:center;gap:12px}.gs-screenshot img{width:100%;height:300px;object-fit:contain}.gs-screenshot figcaption{font-size:12px;color:var(--muted);text-align:center}.gs-visual .gs-orbit,.gs-visual .gs-content:after{display:none}
`;
export function themeVars(theme) {
  const t = THEMES[theme] || THEMES.garden;
  return `--bg:${t.background};--fg:${t.foreground};--accent:${t.accent};--muted:${t.muted};--paper:${t.paper}`;
}
export function renderScene(spec, index = 0) {
  const s = spec.slides[index];
  const allRefs = new Set([
    ...s.evidenceIds,
    ...(s.claims || []).flatMap((c) => c.evidenceIds),
  ]);
  const refs = spec.evidence.filter((e) => allRefs.has(e.id));
  const asset = (spec.assets || []).find((a) => a.id === s.assetId);
  const footer = provenanceSummary(s, refs);
  return `<article class="gs-stage gs-${h(s.layout)} ${asset ? "gs-visual" : ""}" style="${themeVars(spec.theme)};--card-count:${Math.max(1, Math.min(3, s.bullets.length))}" aria-label="Scene ${index + 1}: ${h(s.title)}">
    <div class="gs-top"><div><span class="gs-mark"></span>${h(s.eyebrow || spec.title)}${spec.sample ? '<span class="gs-sample">Fictional sample</span>' : ""}</div><span class="gs-tag">${h(spec.workflow)}</span></div>
    <div class="gs-content"><h1>${h(s.title)}</h1>${s.body ? `<p>${h(s.body)}</p>` : ""}${s.bullets.length ? `<ul>${s.bullets.map((b) => `<li>${h(b)}</li>`).join("")}</ul>` : ""}</div>
    ${s.layout === "cover" ? '<div class="gs-orbit" aria-hidden="true"></div>' : ""}
    ${s.layout === "split" && !asset ? `<aside class="gs-side-note"><strong>For ${h(spec.audience)}</strong>${h(spec.objective)}</aside>` : ""}
    ${asset ? `<figure class="gs-screenshot"><img src="${h(asset.data)}" alt="${h(asset.alt)}"><figcaption>${h(asset.alt)}</figcaption></figure>` : ""}
    <div class="gs-footer"><div class="gs-refs">${h(footer)}</div><span>${String(index + 1).padStart(2, "0")} / ${String(spec.slides.length).padStart(2, "0")}</span></div>
  </article>`;
}
// Uses Garden's fixed stage + scaled fitter pattern, with the same content
// rendered in the editor and offline artifact. All imported text is escaped.
export function exportHtml(spec) {
  assertPresentation(spec);
  const data = JSON.stringify(spec)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="Garden PM Studio"><title>${h(spec.title)}</title><style>${stageCss}
  body{margin:0;background:#101C17;color:#edf4ee;font-family:Arial,sans-serif}.shell{height:calc(100dvh - 64px);display:flex;align-items:center;justify-content:center;overflow:hidden}.frame{transform-origin:top left}.fitter{flex-shrink:0}.scene[hidden]{display:none}nav{height:64px;display:flex;align-items:center;justify-content:center;gap:20px}button{font:inherit;color:inherit;background:#254538;border:1px solid #668174;border-radius:7px;padding:9px 18px;cursor:pointer}button:focus-visible{outline:3px solid #D3F26A}#notes{display:none;max-width:800px;margin:0 auto 30px;white-space:pre-wrap;line-height:1.6;padding:20px}body.show-notes .shell{height:70dvh}body.show-notes #notes{display:block}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}
  </style></head><body><main class="shell"><div class="fitter"><div class="frame">${spec.slides.map((s, i) => `<section class="scene" ${i ? "hidden" : ""}>${renderScene(spec, i)}</section>`).join("")}</div></div></main><nav aria-label="Presentation navigation"><button id="prev" aria-label="Previous scene">← Previous</button><span id="count" aria-live="polite"></span><button id="next" aria-label="Next scene">Next →</button><button id="toggle" aria-pressed="false">Speaker notes</button></nav><aside id="notes"></aside><script type="application/json" id="presentation-data">${data}</script><script>
  const spec=JSON.parse(document.getElementById('presentation-data').textContent);let index=0;const scenes=[...document.querySelectorAll('.scene')];
  function resize(){const shell=document.querySelector('.shell'),scale=Math.min((shell.clientWidth-24)/1280,(shell.clientHeight-24)/720);document.querySelector('.frame').style.transform='scale('+scale+')';Object.assign(document.querySelector('.fitter').style,{width:1280*scale+'px',height:720*scale+'px'});}
  function show(n){index=Math.max(0,Math.min(scenes.length-1,n));scenes.forEach((s,i)=>s.hidden=i!==index);document.getElementById('count').textContent=(index+1)+' / '+scenes.length;document.getElementById('prev').disabled=index===0;document.getElementById('next').disabled=index===scenes.length-1;const s=spec.slides[index];document.getElementById('notes').textContent=s.notes+'\\n\\nClaims (support unreviewed)\\n'+(s.claims||[]).map(c=>c.kind.toUpperCase()+': '+c.text+'\\nEvidence ids: '+c.evidenceIds.join(', ')).join('\\n\\n')+'\\n\\nEvidence\\n'+spec.evidence.filter(e=>[...s.evidenceIds,...(s.claims||[]).flatMap(c=>c.evidenceIds)].includes(e.id)).map(e=>e.kind.toUpperCase()+': '+e.label+'\\n'+e.text+'\\nSource: '+e.source).join('\\n\\n');}
  document.getElementById('prev').onclick=()=>show(index-1);document.getElementById('next').onclick=()=>show(index+1);document.getElementById('toggle').onclick=()=>{document.body.classList.toggle('show-notes');document.getElementById('toggle').setAttribute('aria-pressed',document.body.classList.contains('show-notes'));resize();};document.addEventListener('keydown',e=>{if(['ArrowRight',' '].includes(e.key)){e.preventDefault();show(index+1)}if(e.key==='ArrowLeft'){e.preventDefault();show(index-1)}if(e.key==='Home')show(0);if(e.key==='End')show(scenes.length-1)});window.addEventListener('resize',resize);show(0);resize();
  </script></body></html>`;
}
