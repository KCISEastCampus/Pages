---
layout: index
has_services: true
language: en
translation_url: /
title: Campus Resources
description: "Find ManageBac, PowerSchool, campus services, A-level learning resources and Voice of Support."
---

<div class="portal-grid">
  {% include quick-links.html group="shortcuts" %}
  <section class="group resources" aria-labelledby="featured-campus-resources">
    <h2 id="featured-campus-resources">Learning and support</h2>
    <div class="featured-resources">
      <a href="https://academic.kcisec.site/" class="featured-card featured-card--academic" target="_blank" rel="noopener noreferrer" aria-label="A-level courses and study resources (new tab)">
        {% include icon.html name="library-big" %}
        <span class="feature-copy">
          <strong>A-level courses</strong>
          <span>Subject guides and study resources</span>
        </span>
        {% include icon.html name="arrow-up-right" %}
      </a>
      <a id="paperpick-featured" class="featured-card featured-card--paperpick" href="https://paperpick.app/?utm_source=pages&amp;utm_medium=referral&amp;utm_content=featured" target="_blank" rel="noopener noreferrer" aria-label="PaperPick · Past papers and mark schemes for 8 OxfordAQA subjects. Chinese interface (opens in a new tab)">
        <span class="feature-copy">
          <strong class="paperpick-heading">
            <img class="pp-light" src="/assets/images/paperpick.svg" width="121" height="20" alt="PaperPick">
            <img class="pp-dark" src="/assets/images/paperpick-dark.svg" width="121" height="20" alt="PaperPick">
          </strong>
          <span>Past papers and mark schemes for 8 OxfordAQA subjects · Chinese interface</span>
          <span id="paperpick-offer" hidden data-paperpick-offer="KCIS students get {days} days of Plus on first sign-up with a school email"></span>
        </span>
        {% include icon.html name="arrow-up-right" %}
      </a>
      <a href="/en/app/" class="featured-card featured-card--support">
        {% include icon.html name="message-circle-heart" %}
        <span class="feature-copy">
          <strong>Voice of Support</strong>
          <span>Student support and song requests</span>
        </span>
        {% include icon.html name="arrow-right" %}
      </a>
    </div>
  </section>
  {% include quick-links.html group="services" %}
</div>
