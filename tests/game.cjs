// Replace the animation scheduler only in a disposable copy. Run the actual
// input, fixed-step, WebGL and persistence code with a controlled frame clock.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');

function harness() {
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  function tick(seconds = 1 / 60) {
    _clock.getDelta = () => seconds;
    frame();
  }
  function key(code, key = code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key }));
    tick();
    window.dispatchEvent(new KeyboardEvent('keyup', { code, key }));
  }
  const steps = n => { for (let i = 0; i < n && state === 'playing'; i++) update(STEP); };
  window.runChecks = stage => {
    check(state === 'title', 'expected title');
    if (stage === 'delayed') for (let i = 0; i < 3; i++) tick(0.1);
    key('Space', ' ');
    check(state === 'playing', 'start');
    if (stage === 'reload') {
      check(best >= 1234, 'saved best');
      return;
    }
    // The physical A key produces P on this simulated layout.
    key('KeyA', 'P');
    check(state === 'paused', 'layout-aware pause');
    const frozen = score;
    shake = 0.5;
    tick(1);
    check(reducedMotion.matches ? shake === 0 : shake > 0, 'motion preference');
    check(score === frozen, 'pause');
    key('Escape');
    check(state === 'playing', 'resume');
    const before = elapsed;
    tick(1);
    check(elapsed > before && elapsed - before <= 0.10001, 'slow frame clamp');
    key('ArrowUp');
    check(ring === 2, 'hop');
    key('Space', ' ');
    check(charges === 0 && phaseT > 0, 'phase');
    if (stage === 'natural') {
      let frames = 0;
      while (frames < 120 * 180 && state === 'playing') { update(STEP); frames++; }
      check(state === 'over', 'natural collision');
      return [frames, angle, score, document.querySelector('#over-detail').textContent];
    }
    if (FIXED_SEED) {
      const trace = [];
      for (let second = 1; second <= 65; second++) {
        phaseT = 2;
        steps(120);
        check(level === Math.floor(second / 15) + 1, 'difficulty curve');
        trace.push([angle, score, level, comets.filter(c => c.active).map(c => [c.ring, c.angle])]);
      }
      return trace;
    }
    score = 1234;
    die('collision');
    check(state === 'over' && document.querySelector('#over.show'), 'game over');
    key('Space', ' ');
    check(state === 'playing' && score === 0, 'restart');
    tick();
    const canvas = renderer.domElement;
    check(canvas.clientWidth === innerWidth && canvas.clientHeight === innerHeight, 'canvas fit');
    check(!renderer.getContext().isContextLost(), 'WebGL context');
    return { width: innerWidth, height: innerHeight, geometries: renderer.info.memory.geometries };
  };
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'vibes-'));
  let browser;
  try {
    const dir = path.join(tmp, 'game');
    fs.mkdirSync(dir);
    fs.copyFileSync(process.env.THREE_JS || path.join(root, '../three.min.js'), path.join(tmp, 'three.min.js'));
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const file = path.join(dir, 'index.html');
    fs.writeFileSync(file, html.replace('renderer.setAnimationLoop(frame);', () => '(' + harness + ')();'));
    browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
    const errors = [];
    for (const [width, height, light] of [[1260, 540, false], [420, 720, true]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.emulateMedia({ reducedMotion: light ? 'reduce' : 'no-preference' });
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      const palette = light ? { mode: 'light', background: '#eff1f5', foreground: '#4c4f69', accent: '#1e66f5' } : {};
      const url = pathToFileURL(file).href + '#palette=' + encodeURIComponent(JSON.stringify(palette));
      const run = stage => page.evaluate(stage => window.runChecks(stage), stage);
      await page.goto(url);
      console.log(await run('round'));
      await page.reload();
      await run('reload');
      await page.goto(url + '&seed=7');
      await page.reload();
      const trace = await run('seed');
      await page.reload();
      assert.deepEqual(await run('delayed'), trace);
      await page.reload();
      const ending = await run('natural');
      await page.reload();
      assert.deepEqual(await run('natural'), ending);
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
