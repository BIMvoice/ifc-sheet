/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The IfcSheet user guide. VitePress builds it into `.vitepress/dist`; the viewer's build copies that folder into its
 * own output as `docs/` (`scripts/copy-user-docs.mjs`), so the guide is served at /docs/ of the app's site.
 * Every page is `<section>/<page>/index.md`, so every page has a folder URL (`/docs/guide/annotate-the-set/`) that a
 * static host serves without a rewrite.
 */
import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'IfcSheet',
  description: 'The IfcSheet user guide: make a drawing set from an IFC model, annotate it and issue it as PDF.',
  lang: 'en',
  base: '/docs/',
  cleanUrls: false,
  lastUpdated: false,
  srcExclude: ['README.md', 'reference/shortcuts-table.md'],
  head: [
    ['link', { rel: 'icon', href: '/docs/favicon.ico' }],
    ['meta', { name: 'theme-color', content: '#0b6fb8' }],
  ],
  themeConfig: {
    logo: '/logo.png',
    siteTitle: 'IfcSheet',
    nav: [
      { text: 'Start here', link: '/start/' },
      { text: 'User guide', link: '/guide/sheets-and-views/' },
      { text: 'Reference', link: '/reference/drawing-check/' },
      { text: "What's new", link: '/whats-new/' },
      { text: 'Open the app', link: 'https://ifcsheet.bimvoice.com/', target: '_self', noIcon: true },
    ],
    sidebar: [
      { text: 'Start here', link: '/start/' },
      {
        text: 'Getting started',
        items: [
          { text: 'What is IfcSheet', link: '/getting-started/what-is-ifcsheet/' },
          { text: 'Open a model', link: '/getting-started/open-a-model/' },
          { text: 'Your first drawing set', link: '/getting-started/first-drawing-set/' },
          { text: 'Install and work offline', link: '/getting-started/offline/' },
        ],
      },
      {
        text: 'User guide',
        items: [
          { text: 'Sheets and views', link: '/guide/sheets-and-views/' },
          { text: 'Annotate the set', link: '/guide/annotate-the-set/' },
          { text: 'Dimensions and text', link: '/guide/dimensions-and-text/' },
          { text: 'Hatches', link: '/guide/hatches/' },
          { text: 'Revision clouds', link: '/guide/revision-clouds/' },
          { text: 'Details and callouts', link: '/guide/details-and-callouts/' },
          { text: 'Reload the IFC model', link: '/guide/reload-the-model/' },
          { text: 'My template', link: '/guide/my-template/' },
          { text: 'Export: PDF, DXF and handover', link: '/guide/export/' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'The drawing check', link: '/reference/drawing-check/' },
          { text: 'Keyboard shortcuts', link: '/reference/keyboard-shortcuts/' },
          { text: 'Command line', link: '/reference/command-line/' },
          { text: 'MCP', link: '/reference/mcp/' },
          { text: 'Glossary', link: '/reference/glossary/' },
        ],
      },
      { text: "What's new", link: '/whats-new/' },
    ],
    search: {
      provider: 'local',
      options: {
        /**
         * The search reads the words of the page. A page also lists the words people use for the same thing in its
         * `keywords` front matter ("measure", "cartus"); they are added to the text the search indexes, under the title.
         */
        _render(src, env, md) {
          const html = md.render(src, env);
          if (env.frontmatter?.search === false) return '';
          const words = env.frontmatter?.keywords;
          if (!words) return html;
          return html.replace('</h1>', `</h1><p>${String(words).replace(/[<>&]/g, '')}</p>`);
        },
        miniSearch: {
          searchOptions: { fuzzy: 0.2, prefix: true, boost: { title: 4, text: 2, titles: 1 } },
        },
      },
    },
    outline: { level: [2, 3], label: 'On this page' },
    docFooter: { prev: 'Previous page', next: 'Next page' },
    returnToTopLabel: 'Back to the top',
    sidebarMenuLabel: 'Contents',
    darkModeSwitchLabel: 'Light or dark',
    footer: { message: 'IfcSheet is open source under the MPL-2.0 licence.', copyright: 'BIMvoice' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/BIMvoice/ifcsheet' }],
    editLink: {
      pattern: 'https://github.com/BIMvoice/ifcsheet/edit/main/apps/docs/:path',
      text: 'Suggest a change to this page',
    },
  },
});
