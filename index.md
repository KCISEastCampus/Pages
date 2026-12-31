---
layout: index
has_services: true
language: zh_CN
translation_url: /en/
title: 校园导航
description: "访问 ManageBac、PowerSchool、校园服务、A-level 学习资源与心辅之声平台。"
---

<div class="portal-grid">
  {% include quick-links.html group="shortcuts" %}
  <section class="group resources" aria-labelledby="校园精选资源">
    <h2 id="校园精选资源">学习与支持</h2>
    <div class="featured-resources">
      <a href="https://academic.kcisec.site/" class="featured-card featured-card--academic" target="_blank" rel="noopener noreferrer" aria-label="A-level 课程与学习资源（新标签页）">
        {% include icon.html name="library-big" %}
        <span class="feature-copy">
          <strong>A-level 课程</strong>
          <span>学科知识与学习资源</span>
        </span>
        {% include icon.html name="arrow-up-right" %}
      </a>
      <a id="paperpick-featured" class="featured-card featured-card--paperpick" href="https://paperpick.app/?utm_source=pages&amp;utm_medium=referral&amp;utm_content=featured" target="_blank" rel="noopener noreferrer" aria-label="PaperPick 真题组卷 · OxfordAQA 八科 · 试卷与评分标准（新标签页）">
        <span class="feature-copy">
          <strong class="paperpick-heading">
            <img class="pp-light" src="/assets/images/paperpick.svg" width="121" height="20" alt="PaperPick">
            <img class="pp-dark" src="/assets/images/paperpick-dark.svg" width="121" height="20" alt="PaperPick">
            真题组卷
          </strong>
          <span>OxfordAQA 八科 · 试卷与评分标准</span>
          <span id="paperpick-offer" hidden data-paperpick-offer="康桥学生首次用校邮注册赠 {days} 天 Plus"></span>
        </span>
        {% include icon.html name="arrow-up-right" %}
      </a>
      <a href="/app/" class="featured-card featured-card--support">
        {% include icon.html name="message-circle-heart" %}
        <span class="feature-copy">
          <strong>心辅之声</strong>
          <span>心理支持与校园点歌</span>
        </span>
        {% include icon.html name="arrow-right" %}
      </a>
    </div>
  </section>
  {% include quick-links.html group="services" %}
</div>
