import baseConfig from '@mussi/vitepress-theme/config'
import { defineConfigWithTheme } from 'vitepress'
import type { Config } from '@mussi/vitepress-theme'

const isProd = process.env.NODE_ENV === 'production'
const siteBase = isProd ? '/iina-trim_video-plugin/' : '/'

const base = async () => {
  const config = await (baseConfig as () => Promise<any>)()
  config.head = (config.head || []).filter(
    ([tag, attrs]: [string, Record<string, string>]) =>
      !(tag === 'link' && attrs?.rel === 'icon')
  )
  return config
}

export default defineConfigWithTheme<Config>({
  extends: base,
  base: siteBase,
  title: 'IINA Trim Video Plugin',
  description: 'Trim the currently playing video in IINA and save it as a new file — without leaving the player.',
  lang: 'en-US',
  scrollOffset: 'header',
  srcDir: 'src',
  head: [['link', { rel: 'icon', type: 'image/png', href: `${siteBase}favicon.png` }]],

  themeConfig: {
    logo: `${siteBase}favicon.png`,
    nav: [
      { text: 'Guide', link: '/guide/' },
    ],

    sidebar: {
      '/': [
        {
          text: 'Guide',
          items: [
            { text: 'Installation', link: '/guide/' },
            { text: 'Documentation', link: '/guide/usage' },
          ],
        },
      ],
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/azevedomedia0/iina-trim_video-plugin' },
    ],

    footer: {
      license: {
        text: 'MIT License',
        link: 'https://opensource.org/licenses/MIT',
      },
      copyright: 'Copyright © 2026 Azevedo Media',
    },
  },

  vite: {
    optimizeDeps: {
      exclude: ['@mussi/vitepress-theme'],
    },
  },
})
