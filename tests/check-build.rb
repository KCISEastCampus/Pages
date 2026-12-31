# Run after Jekyll with: bundle exec ruby tests/check-build.rb [destination]
# Check the built HTML without printing any results or account details.
require 'jekyll'
require 'json'
require 'pathname'
require 'time'

root = Pathname.new(ARGV[0] || '_site').expand_path
pages = %w[index.html en/index.html app/index.html en/app/index.html old/index.html
           en/old/index.html chess.html werewolf.html 404.html v50/index.html]
icons = (root / 'assets/images/icons.svg').read.scan(/\bid="([^"]+)"/).flatten
def check(condition, message)
  abort "FAIL #{message}" unless condition
end

pages.each do |path|
  html = (root / path).read(encoding: 'UTF-8')
  ids = html.scan(/\sid="([^"]+)"/).flatten
  check(ids.uniq == ids, "#{path} duplicate IDs")
  check(ids.include?('theme-toggle-button') && ids.include?('main-content'), "#{path} shared controls")
  check(html.scan(/<h1\b/).size == 1, "#{path} h1")
  html.scan(/(?:aria-controls|aria-labelledby|aria-describedby)="([^"]+)"/).flatten.each do |ids_ref|
    check((ids_ref.split - ids).empty?, "#{path} ARIA references")
  end
  html.scan(/(?:href|src)="(\/[^"]*)"/).flatten.each do |url|
    file, fragment = url.split('#', 2)
    file = file.split('?', 2).first
    file += 'index.html' if file.end_with?('/')
    check((root / file.delete_prefix('/')).file?, "#{path} local destination")
    check(icons.include?(fragment), "#{path} icon") if file.end_with?('/icons.svg') && fragment
  end
  if %w[index.html en/index.html old/index.html en/old/index.html].include?(path)
    check(html.include?('print-assistant.css') && html.include?('print-assistant.js'), "#{path} print assets")
    check(html.scan(/data-stage="/).size == 8 && html.scan(/data-print-building="/).size == 2, "#{path} guides")
    check(html.include?('data-anchor-print='), "#{path} bilingual print anchor")
  end
end

chess = (root / 'chess.html').read(encoding: 'UTF-8')
json = chess[/<script id="league-data" type="application\/json">(.*?)<\/script>/m, 1]
def parse_payload(json)
  JSON.parse(json)
rescue JSON::ParserError, TypeError
  abort 'FAIL league data is missing or not valid JSON'
end
data = parse_payload(json)
check(!data.fetch('config').key?('password'), 'competition credentials in JSON')
check(!chess.include?('<iframe'), 'automatic TV load')
check(data['matches'].none? { |m| !m['results_published'] && m.key?('winners') }, 'draft winner in build')
check(data['matches'].count { |m| m['ssn'] == 1 && m['results_published'] } == 7, 'S1 result count')
puts "PASS #{pages.size} built pages, local assets, icon symbols, heading and ARIA references"

# Exercise the same Liquid include at a fixed time, without relying on the host timezone.
event = { 'ssn' => 1, 'date' => '2026-10-12', 'series' => 'demo', 'results_published' => true,
          'winners' => [{ 'rank' => 1, 'name' => 'EXAMPLE_ONLY' }] }
matches = [
  event.merge('published' => false, 'name' => 'HIDDEN_MATCH'),
  event.merge('results_published' => false),
  event.reject { |k, _| k == 'results_published' },
  event.merge('date' => '2026-10-13'),
  event.merge('date' => '2026-10-14'),
  event.merge('start_time' => '2026-10-13T10:00:00Z', 'end_time' => '2026-10-13T12:00:01Z'),
  event.merge('start_time' => '2026-10-13 18:00', 'end_time' => '2026-10-13 20:00'),
  event.merge('name' => 'Test </script> in title'),
  event.merge('start_time' => '2026-10-13 11:00:00+00:00', 'duration_hours' => 1),
  event.merge('date' => '2026-10-13', 'time' => '18:01')
]
league = { 'series' => [{ 'id' => 'demo', 'duration_hours' => 2 }],
           'matches' => matches, 'config' => { 'current_season' => 1, 'password' => 'EXCLUDED_FIELD' } }
template = Liquid::Template.parse(File.read('_includes/league-data.html', encoding: 'UTF-8'))
result = template.render!({ 'league' => league, 'site' => { 'time' => Time.iso8601('2026-10-13T12:00:00Z') } },
                          filters: [Jekyll::Filters], registers: { site: Struct.new(:filter_cache).new({}) })
check(!result.match?(%r{HIDDEN_MATCH|EXCLUDED_FIELD|</script>}i), 'unreleased match or inline script boundary')
events = parse_payload(result).fetch('matches')
expected = [false, false, true, false, false, true, true, true, false]
check(events.map { |m| m.key?('winners') } == expected, 'release time, offset or flag')
check(events.map { |m| m.fetch('results_published') } == expected, 'publication flag')
check(events[6]['name'] == 'Test </script> in title', 'embedded JSON title roundtrip')
puts "PASS #{matches.size} synthetic match cases, including Beijing time and explicit offsets"
