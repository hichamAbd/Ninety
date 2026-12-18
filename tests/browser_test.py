# Run from the repo folder: python3 tests/browser_test.py [outdir]
# Serves the app on localhost, opens it in headless Chromium at phone sizes, light and dark,
# at several times of day, and checks the first launch, sheets, settings, the Add to Home
# Screen button (shown in a tab, hidden from the home screen) and Check for updates.
# Needs: pip playwright, a Chromium (PLAYWRIGHT_BROWSERS_PATH or /usr/bin/google-chrome).
import http.server, json, os, socketserver, sys, threading
from functools import partial
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ninety-shots'
os.makedirs(OUT, exist_ok=True)
os.environ.setdefault('NO_PROXY', '127.0.0.1,localhost')

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = socketserver.TCPServer(('127.0.0.1', 0), partial(Quiet, directory=ROOT))
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{PORT}/'

VERSION = json.load(open(os.path.join(ROOT, 'version.json')))['version']
SETUP = json.dumps({'wakeWeekday': '07:00', 'wakeWeekend': '08:00', 'cycles': 5, 'setup': True})
problems = []
sp = lambda x: (x or '').replace('\u00a0', ' ')

def launch(p):
    try:
        return p.chromium.launch()
    except Exception:
        return p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

def page_for(browser, width=390, scheme='light', setup=True, standalone=False, reduced=True):
    ctx = browser.new_context(viewport={'width': width, 'height': 844}, device_scale_factor=2,
                              color_scheme=scheme, reduced_motion='reduce' if reduced else 'no-preference',
                              timezone_id='Europe/Paris', service_workers='block')
    init = ''
    if setup:
        init += f"if (!localStorage.getItem('ninety.settings')) localStorage.setItem('ninety.settings', {json.dumps(SETUP)});"
    if standalone:
        init += """const mm = window.matchMedia.bind(window);
        window.matchMedia = (q) => q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){} } : mm(q);"""
    if init:
        ctx.add_init_script(init)
    pg = ctx.new_page()
    pg.on('console', lambda m: problems.append(f'console {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    return ctx, pg

def check(cond, msg):
    if not cond:
        problems.append('FAIL ' + msg)
    print(('ok   ' if cond else 'FAIL ') + msg)

with sync_playwright() as p:
    b = launch(p)

    # Times of day, light and dark, at 390 px.
    for scheme in ('light', 'dark'):
        for label, when, kind in [('morning', '2026-12-10T07:40', 'morning'), ('day', '2026-12-10T11:05', 'coffee'),
                                  ('evening', '2026-12-10T21:20', 'dim'), ('winddown', '2026-12-10T22:50', 'winddown'),
                                  ('late', '2026-12-10T23:50', 'late'), ('night', '2026-12-11T03:10', 'night'),
                                  ('friday', '2026-12-11T19:30', 'meal')]:
            ctx, pg = page_for(b, scheme=scheme)
            pg.goto(BASE + f'?now={when}')
            pg.wait_for_selector('#dial svg')
            pg.wait_for_timeout(250)
            check(pg.get_attribute('#now', 'data-kind') == kind, f'{scheme} {label}: card is "{kind}"')
            if label in ('evening', 'friday', 'morning') or scheme == 'dark':
                pg.screenshot(path=f'{OUT}/{scheme}-{label}.png', full_page=True)
            if label == 'evening' and scheme == 'light':
                check(pg.text_content('#night-sub') == 'Thursday night, up Friday', 'night line names the right night')
                check(pg.locator('.d-big').text_content() == '23:15', 'ring shows 23:15')
                check(pg.locator('.step.next .step-label').text_content() == 'Lights and screens down', 'next step is lights down')
                check(pg.locator('#wake-note').is_hidden(), 'no wake-up warning within an hour')
                # No horizontal overflow
                check(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'no sideways scroll at 390')
            if label == 'friday' and scheme == 'light':
                check('weekend time' in pg.text_content('#night-sub'), 'Friday night uses weekend time')
                check(pg.locator('.d-big').text_content() == '00:15', 'Friday bedtime 00:15')
            ctx.close()

    # 320 px, both schemes, plus a picked cycle count.
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, width=320, scheme=scheme)
        pg.goto(BASE + '?now=2026-12-10T21:20')
        pg.wait_for_selector('#dial svg')
        check(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'no sideways scroll at 320 ({scheme})')
        pg.screenshot(path=f'{OUT}/{scheme}-320.png', full_page=True)
        ctx.close()

    ctx, pg = page_for(b)
    pg.goto(BASE + '?now=2026-12-10T21:20')
    check(pg.locator('.cycle-opt .n').all_text_contents() == ['3', '4', '5', '6', '7'], 'cycle buttons 3 to 7')
    pg.click('.cycle-opt:nth-child(4)')
    pg.wait_for_timeout(100)
    check(pg.locator('.d-big').text_content() == '21:45', '6 cycles → 21:45')
    check(json.loads(pg.evaluate("localStorage.getItem('ninety.settings')"))['cycles'] == 6, 'cycle choice is saved')
    pg.reload(); pg.wait_for_selector('#dial svg')
    check(pg.locator('.cycle-opt[aria-checked="true"] .n').text_content() == '6', 'cycle choice survives a reload')

    # Sheets
    for sel, name, expect in [('.now-why', 'why', None),
                              ('#guide .row:nth-child(3)', 'cantsleep', 'Can’t sleep?'),
                              ('#guide .row:nth-child(4)', 'alarm', 'Put these times on your iPhone'), ('#btn-settings', 'settings', 'Settings')]:
        pg.click(sel); pg.wait_for_selector('#sheet:not([hidden])')
        title = pg.text_content('#sheet-title')
        check(expect is None or title == expect, f'sheet opens: {title}')
        pg.screenshot(path=f'{OUT}/sheet-{name}.png')
        if name != 'settings':
            pg.click('#sheet-close'); pg.wait_for_selector('#sheet', state='hidden')

    # Settings: change weekend wake-up to 09:30 → warning; stepper changes cycle length.
    pg.fill('input[aria-label="Weekend wake-up"]', '09:30'); pg.dispatch_event('input[aria-label="Weekend wake-up"]', 'change')
    plus = pg.locator('.set-row', has_text='Cycle length').locator('button[aria-label="More"]')
    plus.click()
    check(pg.locator('.set-row', has_text='Cycle length').locator('output').text_content() == '95 min', 'cycle length stepper')
    pg.click('#sheet-close'); pg.wait_for_selector('#sheet', state='hidden')
    check(pg.locator('#wake-note').is_visible(), 'warning when weekend is over an hour later')
    pg.screenshot(path=f'{OUT}/light-warning.png', full_page=True)

    # Update check: newer, same, offline.
    pg.click('#btn-settings'); pg.wait_for_selector('#sheet:not([hidden])')
    btn = pg.locator('button', has_text='Check for updates')
    pg.route('**/version.json', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'version': VERSION + 1, 'notes': 'Test notes.'})))
    btn.click(); pg.wait_for_timeout(300)
    check(f'Version {VERSION + 1} is available.' in pg.text_content('#update-status'), 'update: newer version offered')
    pg.screenshot(path=f'{OUT}/update-newer.png')
    pg.unroute('**/version.json')
    pg.route('**/version.json', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'version': VERSION})))
    btn.click(); pg.wait_for_timeout(300)
    check(f'You have the latest version ({VERSION}).' in pg.text_content('#update-status'), 'update: latest')
    pg.unroute('**/version.json')
    pg.route('**/version.json', lambda r: r.abort())
    btn.click(); pg.wait_for_timeout(300)
    check('offline' in pg.text_content('#update-status'), 'update: offline')
    ctx.close()

    # Top choice: opens on Wake up at with the usual time; Go to bed at; tonight only; back to usual.
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, scheme=scheme, reduced=False)
        pg.goto(BASE + '?now=2026-12-10T22:52'); pg.wait_for_selector('#dial svg')
        check(pg.get_attribute('#mode-wake', 'aria-checked') == 'true', f'opens on Wake up at ({scheme})')
        check(pg.input_value('#pick') == '07:00', f'usual wake-up in the field ({scheme})')
        check(pg.locator('#btn-usual').is_hidden(), 'no Back to usual when nothing is picked')
        pg.click('#mode-bed'); pg.wait_for_timeout(900)
        check(pg.input_value('#pick') == '22:55', 'Go to bed at starts from now, rounded up')
        check(pg.locator('.d-big').text_content() == '06:40', 'ring centre shows the wake-up in bed mode')
        check(pg.locator('.cycle-opt .t').all_text_contents() == ['03:40', '05:10', '06:40', '08:10', '09:40'], 'cycle buttons show wake-up times')
        check('tonight only' in pg.text_content('#night-sub'), 'says tonight only')
        check(pg.locator('#btn-usual').is_visible(), 'Back to usual shown')
        pg.screenshot(path=f'{OUT}/{scheme}-bedmode.png', full_page=True)
        pg.reload(); pg.wait_for_selector('#dial svg')
        check(pg.get_attribute('#mode-bed', 'aria-checked') == 'true', 'picked bedtime kept after reopening tonight')
        pg.click('#mode-wake'); pg.wait_for_timeout(200)
        check(pg.input_value('#pick') == '07:00' and pg.evaluate("localStorage.getItem('ninety.tonight')") is None, 'Wake up at goes back to the usual time')
        pg.fill('#pick', '06:00'); pg.dispatch_event('#pick', 'change'); pg.wait_for_timeout(900)
        check(pg.locator('.d-big').text_content() == '22:15', 'picked wake-up 06:00 gives bed 22:15')
        check(pg.locator('.step', has_text='Lights and screens down').locator('.step-time').text_content() == '21:15', 'steps follow the picked time')
        pg.screenshot(path=f'{OUT}/{scheme}-wakepicked.png', full_page=True)
        pg.click('#btn-usual'); pg.wait_for_timeout(200)
        check(pg.input_value('#pick') == '07:00', 'Back to usual works')
        ctx.close()

    # Short night note with 3 cycles.
    ctx, pg = page_for(b)
    pg.goto(BASE + '?now=2026-12-10T21:20'); pg.wait_for_selector('#dial svg')
    pg.click('.cycle-opt:nth-child(1)'); pg.wait_for_timeout(150)
    check(pg.locator('.d-big').text_content() == '02:15', '3 cycles → 02:15')
    check('Under the 7 hours' in pg.text_content('#cycles-sum'), 'short-night note under 7 hours')
    pg.click('.cycle-opt:nth-child(5)'); pg.wait_for_timeout(900)
    check(pg.locator('.d-arc').count() == 7, '7 arcs for 7 cycles')
    pg.screenshot(path=f'{OUT}/light-7cycles.png')
    ctx.close()

    # Naps page at lunchtime.
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, scheme=scheme)
        pg.goto(BASE + '?now=2026-12-10T13:32'); pg.wait_for_selector('#dial svg')
        pg.click('#tab-naps'); pg.wait_for_selector('#page-naps:not([hidden]) .nap-timer')
        check(pg.text_content('.nap-top .pick-show') == '13:35', f'nap starts now, rounded ({scheme})')
        check(sp(pg.text_content('.nap-timer')) == '25 min' and 'Wake up at 14:00' in pg.text_content('.nap-sub'), '20 min nap: 25 min timer, up 14:00')
        titles = pg.locator('.adv strong').all_text_contents()
        check(titles == ['Good time for a nap', 'The classic power nap', 'Try a coffee nap', 'Should you nap at all?'], f'nap advice: {titles}')
        pg.screenshot(path=f'{OUT}/{scheme}-naps.png', full_page=False)
        pg.click('.seg-opt:nth-child(1)')
        check(sp(pg.text_content('.nap-timer')) == '15 min', '10 min nap: 15 min timer')
        pg.click('.seg-opt:nth-child(3)')
        check(sp(pg.text_content('.nap-timer')) == '1 h 35' and pg.locator('.adv strong').nth(1).text_content() == 'A full cycle', 'one cycle: 1 h 35 timer')
        check(pg.locator('.adv strong').nth(2).text_content() == 'Coffee nap', 'coffee nap only for short naps')
        pg.click('.seg-opt:nth-child(4)')
        check(pg.locator('.nap-other').is_visible() and pg.locator('.nap-other output').text_content() == '30 min', 'Other shows a 30 min stepper')
        pg.locator('.nap-other button[aria-label="More"]').click(); pg.locator('.nap-other button[aria-label="More"]').click()
        check(sp(pg.text_content('.nap-timer')) == '45 min' and pg.locator('.adv strong').nth(1).text_content() == 'You may wake up groggy', 'Other 40 min: groggy warning')
        pg.screenshot(path=f'{OUT}/{scheme}-naps-other.png', full_page=False)
        check(json.loads(pg.evaluate("localStorage.getItem('ninety.settings')"))['napMin'] == 40, 'nap length remembered')
        ctx.close()
    ctx, pg = page_for(b)
    pg.goto(BASE + '?now=2026-12-10T16:10'); pg.wait_for_selector('#dial svg')
    pg.click('#tab-naps'); pg.wait_for_selector('#page-naps:not([hidden]) .nap-timer')
    t = pg.locator('#page-naps .adv strong').all_text_contents()
    check(t[0] == 'Too close to bedtime' and t[2] == 'No coffee nap now', f'late nap warnings: {t}')
    ctx.close()

    # Now button on Tonight: go to bed now.
    ctx, pg = page_for(b)
    pg.goto(BASE + '?now=2026-12-10T22:52'); pg.wait_for_selector('#dial svg')
    pg.click('#btn-now'); pg.wait_for_timeout(300)
    check(pg.get_attribute('#mode-bed', 'aria-checked') == 'true' and pg.input_value('#pick') == '22:52', 'Now: go to bed at the current time')
    check(pg.locator('.d-big').text_content() == '06:37', 'Now: wake-up 06:37 for 5 cycles')
    # Now on the Naps page
    pg.click('#tab-naps'); pg.wait_for_selector('#page-naps:not([hidden]) .nap-timer')
    pg.fill('#page-naps input[type=time]', '14:00'); pg.dispatch_event('#page-naps input[type=time]', 'input')
    check(pg.text_content('#page-naps .pick-show') == '14:00', 'nap time can be changed')
    pg.click('#page-naps .now-btn')
    check(pg.text_content('#page-naps .pick-show') == '22:52', 'Now on the Naps page')
    ctx.close()

    # Today: add a wake-up, a coffee and a nap; advice; hint on Tonight; remove and undo.
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, scheme=scheme)
        pg.goto(BASE + '?now=2026-12-10T20:00'); pg.wait_for_selector('#dial svg')
        check(pg.locator('#today-hint').is_hidden(), 'no Today hint with an empty list')
        pg.click('#tab-today'); pg.wait_for_selector('#page-today:not([hidden]) .log')
        check(pg.locator('.log-empty').is_visible(), f'Today starts empty ({scheme})')
        if scheme == 'light': pg.screenshot(path=f'{OUT}/light-today-empty.png')
        pg.click('.add-btn:has-text("Woke up")'); pg.wait_for_selector('#sheet:not([hidden])')
        pg.fill('#sheet input[type=time]', '08:20'); pg.dispatch_event('#sheet input[type=time]', 'input')
        pg.click('#sheet button:has-text("Save")'); pg.wait_for_selector('#sheet', state='hidden')
        pg.click('.add-btn:has-text("Coffee")'); pg.wait_for_selector('#sheet:not([hidden])')
        pg.fill('#sheet input[type=time]', '17:00'); pg.dispatch_event('#sheet input[type=time]', 'input')
        pg.screenshot(path=f'{OUT}/{scheme}-add-coffee.png')
        pg.click('#sheet button:has-text("Add coffee")'); pg.wait_for_selector('#sheet', state='hidden')
        pg.click('.add-btn:has-text("Nap")'); pg.wait_for_selector('#sheet:not([hidden])')
        pg.fill('#sheet input[type=time]', '16:30'); pg.dispatch_event('#sheet input[type=time]', 'input')
        pg.click('#sheet .seg-opt:nth-child(3)')
        pg.click('#sheet button:has-text("Add nap")'); pg.wait_for_selector('#sheet', state='hidden')
        whats = [sp(x) for x in pg.locator('.log-what').all_inner_texts()]
        check(len(whats) == 3 and whats[0] == 'Woke up', f'list has 3 rows: {whats}')
        titles = pg.locator('#page-today .adv strong').all_text_contents()
        check(titles[0] == 'Tonight may take longer to fall asleep', f'summary: {titles[0] if titles else None}')
        check('00:45' in pg.text_content('.today-sum'), 'summary points to the next cycle start')
        check(any('slept in' in x for x in titles) and any(x.startswith('Nap at 16:30') for x in titles), 'notes for wake-up and nap')
        pg.screenshot(path=f'{OUT}/{scheme}-today.png', full_page=True)
        # Remove the coffee, then undo.
        coffee_row = pg.locator('.log-row', has_text='coffee')
        coffee_row.locator('.log-del').click()
        check(pg.locator('.log-row').count() == 2 and pg.locator('#toast-btn').is_visible(), 'removed, with Undo')
        pg.click('#toast-btn')
        check(pg.locator('.log-row').count() == 3, 'Undo brings it back')
        # Tonight shows the hint, which leads to Today.
        pg.click('#tab-tonight'); pg.wait_for_timeout(200)
        check(pg.locator('#today-hint').is_visible(), 'Tonight shows a hint when the list has a warning')
        if scheme == 'dark': pg.screenshot(path=f'{OUT}/dark-tonight-hint.png', full_page=True)
        pg.click('#today-hint'); pg.wait_for_timeout(100)
        check(pg.locator('#page-today').is_visible(), 'hint opens Today')
        ctx.close()

    # Target wake-up on Today: shared with Tonight's "Wake up at".
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, scheme=scheme)
        pg.goto(BASE + '?now=2026-12-10T20:00'); pg.wait_for_selector('#dial svg')
        pg.click('#tab-today'); pg.wait_for_selector('#page-today:not([hidden]) .today-target')
        check(pg.text_content('.today-target .pick-show') == '07:00' and 'Friday morning, your usual weekday time' in pg.text_content('.target-note'), f'target shows the usual wake-up ({scheme})')
        check(pg.locator('.today-target .now-btn').count() == 0, 'no Now button on the target')
        pg.fill('.today-target input[type=time]', '06:00'); pg.dispatch_event('.today-target input[type=time]', 'change'); pg.wait_for_timeout(150)
        check('tonight only' in pg.text_content('.target-note') and pg.locator('.today-target .text-btn').is_visible(), 'target 06:00: tonight only, with Back to usual')
        pg.screenshot(path=f'{OUT}/{scheme}-today-target.png')
        pg.click('#tab-tonight'); pg.wait_for_timeout(200)
        check(pg.input_value('#pick') == '06:00' and pg.locator('.d-big').text_content() == '22:15', 'Tonight follows the target (bed 22:15)')
        pg.click('#tab-today'); pg.wait_for_selector('#page-today:not([hidden]) .today-target')
        pg.click('.today-target .text-btn'); pg.wait_for_timeout(150)
        check(pg.text_content('.today-target .pick-show') == '07:00' and pg.evaluate("localStorage.getItem('ninety.tonight')") is None, 'Back to usual from Today')
        ctx.close()

    # Today: a big meal.
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, scheme=scheme)
        pg.goto(BASE + '?now=2026-12-10T21:40'); pg.wait_for_selector('#dial svg')
        pg.click('#tab-today'); pg.wait_for_selector('#page-today:not([hidden]) .log')
        check(pg.locator('.add-btn').all_text_contents() == ['+ Coffee', '+ Meal', '+ Nap', '+ Woke up'], 'four add buttons')
        pg.click('.add-btn:has-text("Meal")'); pg.wait_for_selector('#sheet:not([hidden])')
        check(pg.text_content('#sheet-title') == 'Add a big meal', 'meal form opens')
        pg.fill('#sheet input[type=time]', '21:00'); pg.dispatch_event('#sheet input[type=time]', 'input')
        pg.click('#sheet button:has-text("Add meal")'); pg.wait_for_selector('#sheet', state='hidden')
        check(sp(pg.locator('.log-what').first.inner_text()) == 'Big meal' and pg.text_content('.log-time') == '21:00', 'meal on the list')
        titles = pg.locator('#page-today .adv strong').all_text_contents()
        check(titles[:2] == ['A late meal may make your night more broken', 'Big meal at 21:00'], f'meal advice: {titles[:2]}')
        pg.screenshot(path=f'{OUT}/{scheme}-today-meal.png', full_page=True)
        pg.click('#tab-tonight'); pg.wait_for_timeout(200)
        check('late meal' in pg.text_content('#today-hint') and pg.locator('#today-hint').is_visible(), 'Tonight hint for a late meal')
        ctx.close()

    # The Naps page can add a nap to today's list.
    ctx, pg = page_for(b)
    pg.goto(BASE + '?now=2026-12-10T13:32'); pg.wait_for_selector('#dial svg')
    pg.click('#tab-naps'); pg.wait_for_selector('#page-naps:not([hidden]) .nap-timer')
    pg.click('#page-naps button:has-text("Add this nap")')
    log = pg.evaluate('window.NINETY.log()')
    check(len(log['items']) == 1 and log['items'][0]['type'] == 'nap' and log['items'][0]['min'] == 20, 'nap added from the Naps page')
    pg.click('#tab-today'); pg.wait_for_selector('#page-today:not([hidden]) .log')
    check(pg.locator('.log-row').count() == 1, 'it shows on Today')
    ctx.close()

    # Tab bar at 320 px.
    ctx, pg = page_for(b, width=320, scheme='dark')
    pg.goto(BASE + '?now=2026-12-10T13:32'); pg.wait_for_selector('#dial svg')
    pg.click('#tab-naps'); pg.wait_for_selector('#page-naps:not([hidden]) .nap-timer')
    check(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Naps page fits at 320')
    pg.screenshot(path=f'{OUT}/dark-naps-320.png')
    ctx.close()

    # Nights: the shortcut's text, as Health would give it (Thursday 17 Dec, Paris time).
    from datetime import datetime, timedelta
    plan = [('awake', 22), ('core', 25), ('deep', 45), ('core', 15), ('rem', 15), ('core', 30), ('deep', 30), ('core', 20), ('rem', 20),
            ('core', 40), ('deep', 15), ('core', 20), ('rem', 25), ('awake', 4), ('core', 46), ('deep', 5), ('core', 20), ('rem', 25),
            ('core', 30), ('rem', 20), ('awake', 6)]
    def sleep_text(names):
        at = datetime(2026, 12, 17, 23, 0); lines = []
        f = lambda d: d.strftime('%Y-%m-%dT%H:%M:%S') + '+01:00'
        for stage, m in plan:
            lines.append(f'{f(at)}|{f(at + timedelta(minutes=m))}|{names[stage]}'); at += timedelta(minutes=m)
        return '\n'.join(['NINETY-SLEEP 1', f'{f(datetime(2026, 12, 17, 23, 0))}|{f(at)}|{names["inbed"]}'] + lines)
    EN = sleep_text({'awake': 'Awake', 'core': 'Core', 'deep': 'Deep', 'rem': 'REM', 'inbed': 'In Bed'})
    FR = sleep_text({'awake': 'Éveillé', 'core': 'Sommeil principal', 'deep': 'Sommeil profond', 'rem': 'Sommeil paradoxal', 'inbed': 'Au lit'})
    total = sum(m for _, m in plan)
    asleep = total - 22 - 4 - 6
    want_big = f'{asleep // 60} h {asleep % 60:02d}'
    code = open(os.path.join(ROOT, 'js', 'shortcut.js')).read()

    for scheme, width in (('light', 390), ('dark', 390), ('light', 320)):
        ctx, pg = page_for(b, width=width, scheme=scheme)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE[:-1])
        pg.add_init_script("window.__ninetyOpen = (u) => { window.__opened = u; };")
        pg.goto(BASE + '?now=2026-12-18T07:30'); pg.wait_for_selector('#dial svg')
        check(pg.locator('.tab').count() == 4, f'four tabs ({scheme} {width})')
        pg.click('#tab-nights'); pg.wait_for_selector('#page-nights:not([hidden]) .nights-empty')
        if width == 390:
            pg.screenshot(path=f'{OUT}/{scheme}-nights-empty.png', full_page=True)
        if scheme == 'light' and width == 390:
            pg.click('#page-nights .row:has-text("Set up the shortcut")'); pg.wait_for_selector('#sheet:not([hidden])')
            check(pg.text_content('#sheet-title') == 'Set up the shortcut', 'setup sheet opens')
            pg.screenshot(path=f'{OUT}/sheet-shortcut.png')
            pg.click('#sheet-body button:has-text("Copy the shortcut code")'); pg.wait_for_timeout(150)
            clip = pg.evaluate('navigator.clipboard.readText()')
            lines = clip.split('\n')
            check(len(lines) == 15 and all(l.startswith('YnBsaXN0') and l in code for l in lines), 'Copy gives the 15 lines of shortcut code')
            pg.click('#sheet-close'); pg.wait_for_selector('#sheet', state='hidden')
        pg.click('#btn-get'); pg.wait_for_timeout(100)
        check(pg.evaluate('window.__opened') == 'shortcuts://run-shortcut?name=Ninety%20Sleep', 'Get from Health opens the shortcut by name')
        check(pg.locator('.nights-ready').is_visible(), 'back from the shortcut: Paste is offered')
        # The shortcut copied the sleep; Paste from Health reads it.
        pg.evaluate('(t) => navigator.clipboard.writeText(t)', EN)
        pg.click('.nights-ready #btn-paste'); pg.wait_for_selector('.nights-card')
        check(pg.evaluate("localStorage.getItem('ninety.pending')") is None, 'pending cleared after paste')
        check(sp(pg.text_content('.nc-big')) == want_big, f'asleep {want_big}')
        check(pg.text_content('.nc-kicker') == 'Thursday night, up Friday', 'names the night')
        rows = [sp(x) for x in pg.locator('.nc-rows .tr-time').all_text_contents()]
        check(rows[0] == '23:22' and rows[2] == '4 min', f'fell asleep 23:22, 4 min awake ({rows})')
        check(pg.locator('.hyp-lane').count() == 4 and pg.locator('.st-row').count() == 4, 'four stage lanes and totals')
        check(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Nights fits at {width} ({scheme})')
        pg.screenshot(path=f'{OUT}/{scheme}-nights-{width}.png', full_page=True)
        if scheme == 'light' and width == 390:
            # His numbers: tap to use.
            pg.click('.use-btn:has-text("Use 20 min")'); pg.wait_for_timeout(100)
            check(pg.evaluate('window.NINETY.settings().latencyMin') == 20, 'fall-asleep time used: 20 min')
            pg.click('.use-btn:has-text("Use 95 min")'); pg.wait_for_timeout(100)
            check(pg.evaluate('window.NINETY.settings().cycleMin') == 95, 'cycle length used: 95 min')
            check(pg.locator('.yours-same').count() == 2, 'both now say "Same as your setting"')
            pg.click('#toast-btn'); pg.wait_for_timeout(100)
            check(pg.evaluate('window.NINETY.settings().cycleMin') == 90, 'Undo puts the cycle back')
            pg.click('.use-btn:has-text("on Today")'); pg.wait_for_timeout(100)
            check(pg.evaluate('window.NINETY.log().woke') == rows[1], 'wake-up put on Today')
            pg.click('#page-nights .text-btn:has-text("How good")'); pg.wait_for_selector('#sheet:not([hidden])')
            check(pg.text_content('#sheet-title') == 'How good are the Watch’s stages?', 'stage accuracy sheet')
            pg.screenshot(path=f'{OUT}/sheet-watch.png')
            pg.click('#sheet-close'); pg.wait_for_selector('#sheet', state='hidden')
            # Survives a reload; a pending return opens on Nights.
            pg.evaluate("localStorage.setItem('ninety.pending', String(Date.now()))")
            pg.reload(); pg.wait_for_selector('#page-nights:not([hidden]) .nights-card')
            check(pg.locator('.nights-ready').is_visible(), 'reopened by the shortcut: Nights tab with Paste')
            # Errors.
            pg.evaluate("window.NINETY.usePasted('hello')")
            check('isn’t sleep from the shortcut' in pg.text_content('#toast-text'), 'not from the shortcut: a toast')
            pg.evaluate("window.NINETY.usePasted('NINETY-SLEEP 1\\n')"); pg.wait_for_selector('#sheet:not([hidden])')
            check(pg.text_content('#sheet-title') == 'No sleep found', 'nothing in Health: explained')
            pg.click('#sheet-close'); pg.wait_for_selector('#sheet', state='hidden')
            pg.evaluate("window.NINETY.usePasted('NINETY-SLEEP 1\\n2026-12-17T23:00:00+01:00|2026-12-18T07:00:00+01:00|Kitchen')"); pg.wait_for_selector('#sheet:not([hidden])')
            check('Kitchen' in pg.text_content('#sheet-body'), 'unknown stage names are shown')
            pg.click('#sheet-close'); pg.wait_for_selector('#sheet', state='hidden')
            check(pg.locator('.nights-card').count() == 1, 'a failed paste keeps the night')
            pg.click('#page-nights .row:has-text("Forget this night")'); pg.wait_for_timeout(100)
            check(pg.evaluate('window.NINETY.night()') is None and pg.locator('.nights-empty').count() == 1, 'Forget this night')
            pg.click('#toast-btn'); pg.wait_for_timeout(100)
            check(pg.evaluate('window.NINETY.night()') is not None, 'Undo brings it back')
        ctx.close()

    # No clipboard permission: the paste box, with French names.
    ctx, pg = page_for(b)
    pg.goto(BASE + '?now=2026-12-18T07:30'); pg.wait_for_selector('#dial svg')
    pg.click('#tab-nights'); pg.wait_for_selector('#page-nights:not([hidden]) .nights-empty')
    pg.click('#btn-paste'); pg.wait_for_selector('#sheet:not([hidden]) .paste-box')
    check(pg.text_content('#sheet-title') == 'Paste your sleep', 'clipboard refused: paste box')
    pg.fill('.paste-box', FR); pg.click('#sheet-body button:has-text("Read")'); pg.wait_for_selector('.nights-card')
    check(sp(pg.text_content('.nc-big')) == want_big, 'French stage names read the same night')
    ctx.close()

    # Install button: shown in a tab, hidden in home-screen mode.
    ctx, pg = page_for(b)
    pg.goto(BASE); pg.wait_for_selector('#dial svg')
    check(pg.locator('#btn-install').is_visible(), 'Add to Home Screen shown in a browser tab')
    pg.click('#btn-install'); pg.wait_for_selector('#sheet:not([hidden])')
    pg.screenshot(path=f'{OUT}/sheet-install.png')
    ctx.close()
    ctx, pg = page_for(b, standalone=True)
    pg.goto(BASE); pg.wait_for_selector('#dial svg')
    check(pg.locator('#btn-install').is_hidden(), 'Add to Home Screen hidden from the home screen')
    ctx.close()

    # First launch, with the drawing animation.
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, setup=False, scheme=scheme, reduced=False)
        pg.goto(BASE + '?now=2026-12-10T21:20'); pg.wait_for_selector('#welcome:not([hidden])')
        pg.screenshot(path=f'{OUT}/{scheme}-welcome.png')
        pg.fill('#w-weekday', '06:45'); pg.fill('#w-weekend', '07:30')
        pg.click('#w-start'); pg.wait_for_timeout(2200)
        check(pg.locator('#welcome').is_hidden(), f'first launch closes ({scheme})')
        check(pg.locator('.d-big').text_content() == '23:00', f'first launch uses the times typed ({scheme})')
        ctx.close()

    # Text cannot be selected by long press; time fields can.
    ctx, pg = page_for(b)
    pg.goto(BASE); pg.wait_for_selector('#dial svg')
    check(pg.evaluate("getComputedStyle(document.querySelector('.now-head')).userSelect") == 'none', 'no text selection on the page')
    pg.click('#btn-settings'); pg.wait_for_selector('#sheet:not([hidden])')
    check(pg.evaluate("getComputedStyle(document.querySelector('input[type=time]')).userSelect") in ('text', 'auto'), 'time fields stay selectable')
    ctx.close()
    b.close()

srv.shutdown()
bad = [x for x in problems if not x.startswith('console warning') and 'ERR_FAILED' not in x]  # ERR_FAILED: the offline update test
print('\n'.join(bad) if bad else 'no problems')
sys.exit(1 if bad else 0)
