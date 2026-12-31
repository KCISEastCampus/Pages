---
layout: legacy
has_services: true
language: en
title: Campus navigation (simple view)
translation_url: /old/
description: "Quick links, learning and support, campus printing, dining and login help."
---

# Campus navigation (simple view)

Connect to the school network for services marked “{{ site.data.lang[page.language].on_campus }}”. [Full homepage](/en/) · <a href="/old/" lang="zh-CN">中文简版</a>

{% include quick-links.html group="shortcuts" %}

<section class="group" aria-labelledby="featured-campus-resources">
  <h2 id="featured-campus-resources">Learning and support</h2>
  <ul>
    <li><a href="https://academic.kcisec.site/">A-level courses and study resources</a></li>
    <li><a id="paperpick-featured" href="https://paperpick.app/?utm_source=pages&amp;utm_medium=referral&amp;utm_content=featured">PaperPick past papers and mark schemes (Chinese interface)</a></li>
    <li><a href="/en/app/">Voice of Support</a></li>
  </ul>
</section>

{% include quick-links.html group="services" %}

<section class="group" aria-labelledby="login-help">
  <h2 id="login-help">{{ site.data.lang[page.language].login_title }}</h2>
  <p class="summary">{{ site.data.lang[page.language].login_help | escape }}</p>
</section>
