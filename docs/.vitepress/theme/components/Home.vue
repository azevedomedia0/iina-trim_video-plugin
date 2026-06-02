<script setup lang="ts">
import { useData, withBase } from 'vitepress'
const { frontmatter } = useData()
</script>

<template>
  <div id="home" :style="{ backgroundImage: `url(${withBase('/background.png')})` }">
  <section id="hero">
    <img class="logo" src="/hero.png" height="160" alt="IINA Trim Video Plugin Logo" />
    <h1 class="tagline">IINA Trim Video Plugin</h1>
    <p class="description">
      Trim the currently playing video and save it as a new file — without leaving the player.
    </p>
    <p class="actions">
      <a class="get-started" :href="withBase('/guide/usage.html')">
        Documentation
        <svg class="icon" xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24">
          <path d="M13.025 1l-2.847 2.828 6.176 6.176h-16.354v3.992h16.354l-6.176 6.176 2.847 2.828 10.975-11z"/>
        </svg>
      </a>
      <a class="install" :href="withBase('/guide/index.html')">Install</a>
    </p>
  </section>

  <section id="highlights">
    <a class="highlight" v-for="feature in frontmatter.features" :key="feature.title" :href="withBase(feature.link)">
      <h2>{{ feature.title }}</h2>
      <p v-html="feature.details" />
    </a>
  </section>
  </div>
</template>

<style scoped>
h1, h2, p, a {
  transition: color 0.5s, background-color 0.5s;
}

#home {
  background-size: 100% 100%;
  background-position: center;
  background-repeat: no-repeat;
}

#hero {
  padding: 96px 32px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.logo {
  height: 160px;
  margin-bottom: 1.5rem;
}

.tagline {
  font-size: 42px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -1.5px;
  margin: 0 0 1rem;
  background: linear-gradient(135deg, #008BFA 0%, #00D4F9 100%);
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.description {
  font-size: 1.2rem;
  line-height: 1.5;
  color: var(--vt-c-text-2);
  margin: 0 auto 2.5rem;
  max-width: 600px;
}

.actions {
  display: flex;
  gap: 1rem;
  justify-content: center;
  flex-wrap: wrap;
}

.actions a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 8px;
  padding: 10px 24px;
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  transition: background 0.2s, color 0.2s;
}

.get-started {
  background: linear-gradient(135deg, #008BFA 0%, #00D4F9 100%);
  color: #fff;
}

.get-started:hover {
  background: linear-gradient(135deg, #0068d6 0%, #00b8d9 100%);
}

.install {
  background: var(--vt-c-bg-soft);
  color: var(--vt-c-text-1);
  border: 1px solid var(--vt-c-divider);
}

.install:hover {
  border-color: #008BFA;
  color: #008BFA;
}

.icon {
  fill: currentColor;
}

#highlights {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1.5rem;
  max-width: 900px;
  margin: 0 auto;
  padding: 0 32px 80px;
}

.highlight {
  background: var(--vt-c-bg-soft);
  border-radius: 12px;
  padding: 1.5rem;
  text-decoration: none;
  color: inherit;
  border: 1px solid transparent;
  transition: border-color 0.2s, background 0.2s;
  display: block;
}

.highlight:hover {
  border-color: #008BFA;
  background: linear-gradient(135deg, rgba(0,139,250,0.08) 0%, rgba(0,212,249,0.08) 100%);
}

.highlight h2 {
  font-size: 1.1rem;
  font-weight: 600;
  margin: 0 0 0.5rem;
  color: var(--vt-c-text-1);
}

.highlight p {
  margin: 0;
  font-size: 0.9rem;
  color: var(--vt-c-text-2);
  line-height: 1.6;
}
</style>
