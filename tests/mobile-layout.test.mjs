import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("celular não baixa a arte do notebook e mantém a versão desktop", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<picture className="reference-art">/);
  assert.match(page, /<source media="\(min-width:721px\)" srcSet="\/hero-granize.png"/);
  assert.match(page, /src="data:image\/svg\+xml,/);
});

test("layout móvel usa fluxo natural, campos legíveis e respeita áreas seguras", async () => {
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  const mobile = styles.slice(styles.indexOf("/* Tela inicial compacta"));
  assert.match(mobile, /@media \(max-width:720px\)/);
  assert.match(mobile, /\.reference-art,\.reference-visual \{ display:none; \}/);
  assert.match(mobile, /\.reference-landing\s*\{\s*min-height:0;/);
  assert.match(mobile, /\.reference-copy \{ position:static;/);
  assert.match(mobile, /label input,label select,label textarea.*font-size:16px;/);
  assert.match(mobile, /body:has\(#nl-badge-frame\) \.sidebar \{ bottom:64px; \}/);
  assert.match(mobile, /body:has\(#nl-badge-frame\) \.modal \{ max-height:calc\(100dvh - 76px/);
  assert.match(layout, /viewportFit: "cover"/);
  assert.doesNotMatch(layout, /userScalable:\s*false|maximumScale:\s*1/);
});

test("celular mantém planos acessíveis no topo e gráficos com rolagem horizontal", async () => {
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const charts = await readFile(new URL("../app/components/FinancialOverview.tsx", import.meta.url), "utf8");
  assert.match(page, /className="plan-tabs" role="group" aria-label="Comparar planos"/);
  assert.match(styles, /\.plan-tabs \{[^}]*grid-template-columns:repeat\(4,[^}]*position:sticky/);
  assert.match(styles, /\.plans-grid \.plan-card\.selected \{ display:block/);
  assert.match(styles, /grid-auto-flow:column;[^}]*overflow-x:auto; scroll-snap-type:x mandatory/);
  assert.match(charts, /aria-label="Escolher gráfico"/);
  assert.match(charts, /prefers-reduced-motion: reduce/);
  assert.match(page, /aria-label="Atualizar valores"/);
  assert.match(page, /"Início"/); assert.match(page, /"Compras"/);
  assert.doesNotMatch(styles, /content:"\+ Novo"/);
});
